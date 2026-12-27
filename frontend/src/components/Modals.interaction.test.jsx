// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, screen } from '@testing-library/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals, { createModalsHost } from './Modals.tsx'
import { styleSheets } from '../test/design-css.js'
import { useUI } from '../store/useUI.ts'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const h = React.createElement
let container
let root

/** @typedef {import('../store/useUI.ts').OpenSheet} OpenSheet */
/**
 * @param {string} id
 * @param {Partial<OpenSheet>} [options]
 * @returns {OpenSheet}
 */
const sheet = (id, { locked = false, kind = 'sheet', label = id, render = () => h('div') } = {}) =>
  ({ id, locked, kind, label, render })
const setSheets = sheets => act(async () => { useUI.setState({ sheets }) })
const ids = () => useUI.getState().sheets.map(s => s.id)
const buttons = (...names) => () => h('div', null, ...names.map(n => h('button', { key: n }, n)))

let clock = 0
const touch = (target, type, clientY, after = 1000, clientX = 0, others = []) => {
  clock += after
  const event = new window.Event(type, { bubbles: true, cancelable: true })
  Object.defineProperties(event, { touches: { value: [...(type === 'touchend' ? [] : [{ identifier: 1, clientX, clientY }]), ...others] }, timeStamp: { value: clock } })
  act(() => { target.dispatchEvent(event) })
  return event
}
const mouseMove = (target, clientY) => {
  const event = new window.Event('mousemove', { bubbles: true, cancelable: true })
  Object.defineProperties(event, { button: { value: 0 }, clientY: { value: clientY } })
  act(() => { target.dispatchEvent(event) })
  return event
}
const mouseDown = (target, clientY, button = 0) => {
  const event = new window.Event('mousedown', { bubbles: true, cancelable: true })
  Object.defineProperties(event, { button: { value: button }, clientY: { value: clientY } })
  act(() => { target.dispatchEvent(event) })
}
const dialog = () => screen.getByRole('dialog')
const topBackdropFades = () => {
  const style = document.createElement('style')
  style.textContent = styleSheets().map(css => css.css).join('\n')
  document.head.append(style)
  try {
    return getComputedStyle(screen.getAllByRole('presentation', { hidden: true }).at(-1)).animation.includes('fadein')
  } finally {
    style.remove()
  }
}
const tab = (el, shiftKey = false) => {
  const event = new window.KeyboardEvent('keydown', { key: 'Tab', shiftKey, bubbles: true, cancelable: true })
  act(() => { el.dispatchEvent(event) })
  return event
}

beforeEach(async () => {
  document.body.innerHTML = ''
  document.body.removeAttribute('style')
  useUI.setState({ sheets: [] })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(h(Modals, { host: { sheets: { subscribe: () => () => {}, getSheets: () => [], closeSheet() {}, dismissSheet() {} }, history: { href: () => '', push() {}, rewind() {}, onPop: () => () => {} }, back: { install: () => () => {} }, nav: { install: () => () => {} } } })) })
})

afterEach(async () => {
  vi.useRealTimers()
  vi.unstubAllEnvs()
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
  await act(async () => { root.unmount() })
  container.remove()
})

describe('Modals focus', () => {
  it('moves focus to the first control and gives it back when the sheet closes', async () => {
    const opener = document.createElement('button')
    document.body.appendChild(opener)
    opener.focus()
    await setSheets([sheet('a', { render: buttons('First', 'Second') })])
    expect(dialog().tabIndex).toBe(-1)
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
    await setSheets([])
    expect(document.activeElement).toBe(opener)
  })

  it('gives focus back to a muscle on the body map, which is not an HTML element', async () => {
    const muscle = document.createElementNS('http://www.w3.org/2000/svg', 'path')
    muscle.setAttribute('tabindex', '0')
    document.body.appendChild(muscle)
    muscle.focus()
    expect(document.activeElement).toBe(muscle)
    await setSheets([sheet('a', { render: buttons('First') })])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
    await setSheets([])
    expect(document.activeElement).toBe(muscle)
  })

  it('starts on the element the sheet names, so a number box does not open the keyboard', async () => {
    await setSheets([sheet('a', { render: () => h('div', null, h('h3', { tabIndex: -1, 'data-sheet-focus': '' }, 'Title'), h('input')) })])
    expect(document.activeElement?.textContent).toBe('Title')
  })

  it('leaves focus on a control the sheet already focused itself', async () => {
    await setSheets([sheet('a', { render: () => h('div', null, h('button', null, 'First'), h('input', { 'aria-label': 'Weight', autoFocus: true })) })])
    expect(document.activeElement).toBe(screen.getByLabelText('Weight'))
  })

  it('focuses the dialog itself when it has nothing to press', async () => {
    await setSheets([sheet('a', { kind: 'center', render: () => h('p', null, 'Saved') })])
    expect(document.activeElement).toBe(screen.getByRole('alertdialog'))
  })

  it('starts and wraps on the picked option of a choice strip, not on one Tab skips', async () => {
    const option = (name, tabIndex) => h('button', { key: name, tabIndex }, name)
    await setSheets([sheet('a', { render: () => h('div', null, option('Low', -1), option('Standard', 0), option('High', -1)) })])
    const picked = screen.getByRole('button', { name: 'Standard' })
    expect(document.activeElement).toBe(picked)
    expect(tab(picked, true).defaultPrevented).toBe(true)
    expect(tab(picked).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(picked)
  })

  it('skips hidden inputs when picking the first control', async () => {
    await setSheets([sheet('a', { render: () => h('div', null,
      h('input', { type: 'file', hidden: true, 'aria-label': 'File' }),
      h('button', null, 'First'),
      h('input', { type: 'hidden', 'aria-label': 'Token' })) })])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'First' }))
  })

  it('skips disabled controls when picking the first one', async () => {
    await setSheets([sheet('a', { render: () => h('div', null, h('button', { disabled: true }, 'Off'), h('button', null, 'On')) })])
    expect(document.activeElement).toBe(screen.getByRole('button', { name: 'On' }))
  })
})

describe('Modals Tab trap', () => {
  beforeEach(async () => {
    await setSheets([sheet('a', { render: buttons('First', 'Middle', 'Last') })])
  })
  const btn = name => screen.getByRole('button', { name })

  it('wraps Tab from the last control to the first', () => {
    btn('Last').focus()
    expect(tab(btn('Last')).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('First'))
  })

  it('wraps Shift+Tab from the first control to the last', () => {
    btn('First').focus()
    expect(tab(btn('First'), true).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('Last'))
  })

  it('lets Tab move normally between the inner controls', () => {
    btn('Middle').focus()
    expect(tab(btn('Middle')).defaultPrevented).toBe(false)
    expect(tab(btn('Middle'), true).defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(btn('Middle'))
  })

  it('does not wrap Tab from the first control or Shift+Tab from the last', () => {
    btn('First').focus()
    expect(tab(btn('First')).defaultPrevented).toBe(false)
    btn('Last').focus()
    expect(tab(btn('Last'), true).defaultPrevented).toBe(false)
  })

  it('does not count hidden inputs as the first or last control', async () => {
    await setSheets([sheet('b', { render: () => h('div', null,
      h('input', { type: 'file', hidden: true, 'aria-label': 'File' }),
      h('button', null, 'First'),
      h('button', null, 'Last'),
      h('input', { type: 'hidden', 'aria-label': 'Token' })) })])
    btn('Last').focus()
    expect(tab(btn('Last')).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('First'))
    btn('First').focus()
    expect(tab(btn('First'), true).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('Last'))
  })

  it('pulls focus back in when it has escaped the dialog', () => {
    const outside = document.createElement('button')
    document.body.appendChild(outside)
    outside.focus()
    expect(tab(dialog()).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('First'))
    outside.focus()
    expect(tab(dialog(), true).defaultPrevented).toBe(true)
    expect(document.activeElement).toBe(btn('Last'))
  })

  it('ignores other keys', () => {
    btn('Last').focus()
    const event = new window.KeyboardEvent('keydown', { key: 'a', bubbles: true, cancelable: true })
    act(() => { btn('Last').dispatchEvent(event) })
    expect(event.defaultPrevented).toBe(false)
    expect(document.activeElement).toBe(btn('Last'))
  })

  it('leaves Tab alone when the dialog has nothing to focus', async () => {
    await setSheets([sheet('b', { kind: 'center', render: () => h('p', null, 'Saved') })])
    expect(tab(screen.getByRole('alertdialog')).defaultPrevented).toBe(false)
  })
})

describe('Modals held Enter', () => {
  const enter = (name, repeat = false) => {
    const event = new window.KeyboardEvent('keydown', { key: 'Enter', repeat, bubbles: true, cancelable: true })
    act(() => { screen.getByRole('button', { name }).dispatchEvent(event) })
    return event.defaultPrevented ? 'ignored' : 'pressed'
  }

  it('does not let the Enter that opened a sheet press its first control', async () => {
    await setSheets([sheet('a', { render: buttons('First', 'Second') })])
    expect(enter('First', true)).toBe('ignored')
    expect(enter('First')).toBe('pressed')
  })

  it('keeps pressing the control the hold started on', async () => {
    await setSheets([sheet('a', { render: buttons('More', 'Save') })])
    enter('More')
    expect(enter('More', true)).toBe('pressed')
    expect(enter('Save', true)).toBe('ignored')
  })

  it('does not press the sheet below when a hold closes the one above', async () => {
    await setSheets([sheet('a', { render: buttons('Open') })])
    enter('Open')
    await setSheets([sheet('a', { render: buttons('Open') }), sheet('b', { render: buttons('Cancel') })])
    enter('Cancel')
    await setSheets([sheet('a', { render: buttons('Open') })])
    expect(enter('Open', true)).toBe('ignored')
  })
})

describe('Modals dismiss', () => {
  /** @type {OpenSheet['kind'][]} */
  const withBackdrop = ['sheet', 'center']

  it.each(withBackdrop)('closes a %s when the backdrop is tapped', async kind => {
    await setSheets([sheet('a', { kind })])
    fireEvent.click(screen.getByRole('presentation', { hidden: true }))
    expect(ids()).toEqual([])
  })

  it.each(withBackdrop)('keeps a locked %s open when the backdrop is tapped', async kind => {
    await setSheets([sheet('a', { kind, locked: true })])
    fireEvent.click(screen.getByRole('presentation', { hidden: true }))
    expect(ids()).toEqual(['a'])
  })

  it('closes only the top sheet on Escape', async () => {
    await setSheets([sheet('under'), sheet('over')])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(ids()).toEqual(['under'])
  })

  it('keeps a locked sheet open on Escape, and ignores other keys', async () => {
    await setSheets([sheet('a', { locked: true })])
    fireEvent.keyDown(window, { key: 'Escape' })
    expect(ids()).toEqual(['a'])
    await setSheets([sheet('b')])
    fireEvent.keyDown(window, { key: 'Enter' })
    expect(ids()).toEqual(['b'])
  })
})

describe('Modals roles', () => {
  it('shows a full-screen sheet as a dialog and a centred one as an alert dialog', async () => {
    await setSheets([sheet('f', { kind: 'full', label: 'Full' }), sheet('c', { kind: 'center', label: 'Centre' })])
    expect(screen.getByRole('dialog', { name: 'Full', hidden: true }).getAttribute('aria-modal')).toBe('true')
    expect(screen.getByRole('dialog', { name: 'Full', hidden: true }).tabIndex).toBe(-1)
    expect(screen.getByRole('alertdialog', { name: 'Centre' }).getAttribute('aria-modal')).toBe('true')
    expect(screen.getByRole('alertdialog', { name: 'Centre' }).tabIndex).toBe(-1)
  })

  it('makes a full-screen sheet inert while another sheet is above it', async () => {
    await setSheets([sheet('f', { kind: 'full', label: 'Full' }), sheet('o', { label: 'Over' })])
    expect(screen.getByLabelText('Full', { selector: '[role=dialog]' }).hasAttribute('inert')).toBe(true)
    expect(screen.getByLabelText('Over').closest('[inert]')).toBeNull()
  })

  it('keeps a heading id the sheet already set as the dialog name', async () => {
    await setSheets([sheet('a', { label: null, render: () => h('h2', { id: 'mine' }, 'Mine') })])
    expect(screen.getByRole('dialog', { name: 'Mine' }).getAttribute('aria-labelledby')).toBe('mine')
  })

  it('drops the heading name when the heading goes away, and falls back to the label', async () => {
    let show = true
    const render = () => show ? h('h2', null, 'Title') : h('p', null, 'No heading')
    await setSheets([sheet('a', { label: 'Fallback', render })])
    expect(screen.getByRole('dialog', { name: 'Title' })).toBeTruthy()
    show = false
    await setSheets([sheet('a', { label: 'Fallback', render })])
    expect(screen.getByRole('dialog', { name: 'Fallback' })).toBeTruthy()
  })

  it('logs instead of throwing on an unnamed dialog outside development', async () => {
    vi.stubEnv('DEV', false)
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    await setSheets([sheet('bare', { label: null })])
    expect(error).toHaveBeenCalledWith(expect.stringMatching(/unnamed dialog/))
  })
})

describe('Modals leaving picture', () => {
  const pictures = () => [...document.body.children].filter(el => el !== container && el.getAttribute('aria-hidden') === 'true')
  let finish
  beforeEach(() => {
    const finished = new Promise(resolve => { finish = resolve })
    vi.spyOn(window.HTMLElement.prototype, 'getAnimations').mockImplementation(() => /** @type {any} */ ([{ finished }]))
  })
  afterEach(() => {
    vi.restoreAllMocks()
    pictures().forEach(el => el.remove())
  })

  it('closes at once and leaves a picture nobody can touch or hear until the motion ends', async () => {
    await setSheets([sheet('a', { render: () => h('input', { defaultValue: '60' }) })])
    const field = /** @type {HTMLInputElement} */ (screen.getByRole('textbox'))
    field.value = '62.5'
    await setSheets([])
    expect(screen.queryByRole('dialog')).toBeNull()
    expect(pictures()).toHaveLength(1)
    expect(pictures()[0].hasAttribute('inert')).toBe(true)
    expect(screen.queryByRole('textbox')).toBeNull()
    expect(screen.getByDisplayValue('62.5')).toBeTruthy()
    await act(async () => { finish() })
    expect(pictures()).toHaveLength(0)
  })

  it('leaves no picture when another sheet takes its place', async () => {
    await setSheets([sheet('a')])
    await setSheets([sheet('b')])
    expect(pictures()).toHaveLength(0)
  })

  it('keeps the backdrop up when a sheet is swapped, and fades it in again after the last has closed', async () => {
    await setSheets([sheet('a')])
    expect(topBackdropFades()).toBe(true)
    await setSheets([sheet('b')])
    expect(topBackdropFades()).toBe(false)
    await setSheets([])
    await setSheets([sheet('c')])
    expect(topBackdropFades()).toBe(true)
  })

  it('fades the backdrop in for a sheet opened on top of one that was swapped in', async () => {
    await setSheets([sheet('a')])
    await setSheets([sheet('b')])
    await setSheets([sheet('b'), sheet('c')])
    expect(topBackdropFades()).toBe(true)
  })

  it('sits over the sheet that stays open, and under one opened after the last has closed', async () => {
    await setSheets([sheet('a'), sheet('b', { kind: 'center' })])
    await setSheets([sheet('a')])
    expect(document.body.lastElementChild).toBe(pictures()[0])
    await setSheets([])
    expect(document.body.firstElementChild).toBe(pictures()[0])
  })

  it('leaves no picture of a full screen, which would blur into the page behind it', async () => {
    await setSheets([sheet('a', { kind: 'full' })])
    await setSheets([])
    expect(pictures()).toHaveLength(0)
  })

  it('leaves no picture where nothing can animate', async () => {
    vi.mocked(window.HTMLElement.prototype.getAnimations).mockImplementation(() => [])
    await setSheets([sheet('a')])
    await setSheets([])
    expect(pictures()).toHaveLength(0)
  })
})

describe('Modals swipe to close', () => {
  const open = async (opts = {}) => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a', opts)])
    const el = screen.getByRole('dialog')
    el.scrollTop = 0
    return el
  }
  const swipe = (el, from, to) => {
    touch(el, 'touchstart', from)
    return touch(el, 'touchmove', to)
  }
  const release = async el => {
    touch(el, 'touchend', 0)
    await act(async () => { vi.advanceTimersByTime(200) })
  }

  it('follows the finger and closes the sheet after a swipe past 90px', async () => {
    const el = await open()
    const move = swipe(el, 10, 120)
    expect(move.defaultPrevented).toBe(true)
    expect(el.style.translate).toBe('0 110px')
    expect(el.style.transition).toBe('none')
    touch(el, 'touchend', 0)
    expect(ids()).toEqual([])
  })

  const pullThenReturn = async held => {
    const el = await open()
    touch(el, 'touchstart', 10)
    touch(el, 'touchmove', 250, 200)
    touch(el, 'touchmove', 190, 16)
    touch(el, 'touchmove', 130, 16)
    touch(el, 'touchend', 0, held)
    await act(async () => { vi.advanceTimersByTime(200) })
    return el
  }

  it('stays open when the finger was heading back up, however far down it lets go', async () => {
    const el = await pullThenReturn(10)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('goes by the distance once the finger has stopped', async () => {
    await pullThenReturn(400)
    expect(ids()).toEqual([])
  })

  it('lightens the page behind as the sheet goes down, and darkens it again on the way back', async () => {
    const el = await open()
    Object.defineProperty(el, 'offsetHeight', { value: 400 })
    const dim = screen.getByRole('presentation', { hidden: true })
    swipe(el, 10, 90)
    expect(dim.style.opacity).toBe('0.8')
    await release(el)
    expect(dim.style.opacity).toBe('')
  })

  it('snaps back at exactly 90px', async () => {
    const el = await open()
    swipe(el, 10, 100)
    await release(el)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('snaps a locked sheet back', async () => {
    const el = await open({ locked: true })
    swipe(el, 10, 200)
    await release(el)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  const flick = async (el, held = 10) => {
    touch(el, 'touchstart', 10)
    touch(el, 'touchmove', 25, 16)
    touch(el, 'touchmove', 50, 16)
    touch(el, 'touchend', 0, held)
    await act(async () => { vi.advanceTimersByTime(200) })
  }

  it('closes on a quick flick shorter than 90px', async () => {
    await flick(await open())
    expect(ids()).toEqual([])
  })

  it('snaps back when the finger stops before letting go', async () => {
    const el = await open()
    await flick(el, 400)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('asks before closing a locked sheet that is flicked', async () => {
    const onBlocked = vi.fn()
    const el = await open()
    await act(async () => { useUI.setState(s => ({ sheets: s.sheets.map(x => ({ ...x, locked: true, onBlocked })) })) })
    await flick(el)
    expect(onBlocked).toHaveBeenCalledTimes(1)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('puts the sheet back when the phone cancels the touch, however far it went', async () => {
    const el = await open()
    swipe(el, 10, 200)
    expect(el.style.translate).toBe('0 190px')
    touch(el, 'touchcancel', 0)
    await act(async () => { vi.advanceTimersByTime(200) })
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
    expect(touch(el, 'touchmove', 200).defaultPrevented).toBe(false)
  })

  it('does not drag upward', async () => {
    const el = await open()
    const move = swipe(el, 100, 50)
    expect(move.defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
  })

  it('does not hijack a touch that has not moved down', async () => {
    const el = await open()
    const move = swipe(el, 100, 100)
    expect(move.defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
  })

  it('does not drag a sheet that is scrolled down', async () => {
    const el = await open()
    el.scrollTop = 40
    const move = swipe(el, 10, 200)
    expect(move.defaultPrevented).toBe(false)
    await release(el)
    expect(ids()).toEqual(['a'])
  })

  it('does not drag from a slider or a no-drag area', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a', { render: () => h('div', null, h('input', { type: 'range', 'aria-label': 'Slide' }), h('div', { 'data-nodrag': '', 'aria-label': 'Pad' })) })])
    const el = screen.getByRole('dialog')
    el.scrollTop = 0
    for (const name of ['Slide', 'Pad']) {
      const target = screen.getByLabelText(name)
      touch(target, 'touchstart', 10)
      expect(touch(el, 'touchmove', 200).defaultPrevented).toBe(false)
      await release(el)
    }
    expect(ids()).toEqual(['a'])
  })

  it('lets a long note scroll back up before the sheet moves', async () => {
    const el = await open({ render: () => h('textarea', { 'aria-label': 'Notes' }) })
    const notes = screen.getByLabelText('Notes')
    notes.scrollTop = 150
    touch(notes, 'touchstart', 10)
    expect(touch(notes, 'touchmove', 120).defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
    await release(el)
    notes.scrollTop = 0
    touch(notes, 'touchstart', 10)
    expect(touch(notes, 'touchmove', 60).defaultPrevented).toBe(true)
    expect(el.style.translate).toBe('0 50px')
  })

  it('puts the sheet straight back when the lifter asks for less motion', async () => {
    vi.spyOn(window, 'matchMedia').mockImplementation(query => /** @type {any} */ ({ matches: query.includes('reduce') }))
    const el = await open()
    swipe(el, 10, 60)
    touch(el, 'touchend', 0)
    expect(el.style.translate).toBe('')
    expect(el.style.transition).toBe('none')
  })

  it('holds a locked sheet back, and keeps the page behind it dark', async () => {
    const el = await open()
    Object.defineProperty(el, 'offsetHeight', { value: 400 })
    await act(async () => { useUI.setState(s => ({ sheets: s.sheets.map(x => ({ ...x, locked: true })) })) })
    swipe(el, 10, 100)
    expect(parseFloat(el.style.translate.split(' ')[1])).toBeCloseTo(27.1, 1)
    expect(screen.getByRole('presentation', { hidden: true }).style.opacity).toBe('')
    touch(el, 'touchmove', 2000, 16)
    expect(parseFloat(el.style.translate.split(' ')[1])).toBeLessThan(60)
  })

  it('takes over from the opening where it is, and judges the pull by the finger alone', async () => {
    const el = await open()
    let playing = true
    const cancel = vi.fn(() => { playing = false })
    vi.stubGlobal('DOMMatrix', class { m42 = playing ? 200 : 0 })
    vi.spyOn(el, 'getAnimations').mockImplementation(() => /** @type {any} */ (playing ? [{ cancel }] : []))
    touch(el, 'touchstart', 10)
    expect(cancel).not.toHaveBeenCalled()
    touch(el, 'touchmove', 30)
    expect(cancel).toHaveBeenCalledTimes(1)
    expect(el.style.translate).toBe('0 220px')
    touch(el, 'touchmove', 50)
    expect(el.style.translate).toBe('0 240px')
    await release(el)
    expect(el.style.translate).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('does not drag a centred dialog', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a', { kind: 'center' })])
    const el = screen.getByRole('alertdialog')
    el.scrollTop = 0
    const move = swipe(el, 10, 200)
    expect(move.defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
    await release(el)
    expect(ids()).toEqual(['a'])
  })

  it('leaves a sideways swipe to the list under the finger, however it drifts after that', async () => {
    const el = await open()
    touch(el, 'touchstart', 10, 1000, 300)
    expect(touch(el, 'touchmove', 12, 16, 288).defaultPrevented).toBe(false)
    expect(touch(el, 'touchmove', 140, 16, 200).defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
    await release(el)
    expect(ids()).toEqual(['a'])
  })

  it('follows the finger back up past where it started, and down again', async () => {
    const el = await open()
    swipe(el, 100, 172)
    touch(el, 'touchmove', 80, 16)
    expect(el.style.translate).toBe('')
    touch(el, 'touchmove', 130, 16)
    expect(el.style.translate).toBe('0 30px')
    await release(el)
    expect(ids()).toEqual(['a'])
  })

  it('keeps to the first finger when a second one lands and lifts', async () => {
    const el = await open()
    const thumb = { identifier: 2, clientX: 300, clientY: 400 }
    swipe(el, 10, 60)
    touch(el, 'touchstart', 60, 16, 0, [thumb])
    touch(el, 'touchmove', 64, 16, 0, [thumb])
    expect(el.style.translate).toBe('0 54px')
    touch(el, 'touchend', 0, 1000, 0, [{ identifier: 1, clientX: 0, clientY: 64 }])
    expect(el.style.translate).toBe('0 54px')
    await release(el)
    expect(el.style.translate).toBe('')
  })

  it('picks a settling sheet up from where it is', async () => {
    const el = await open()
    el.style.translate = '0 40px'
    swipe(el, 200, 205)
    expect(el.style.translate).toBe('0 45px')
  })

  it('ignores a touch end that follows no drag', async () => {
    const el = await open()
    touch(el, 'touchend', 0)
    expect(el.style.transition).toBe('')
    expect(ids()).toEqual(['a'])
  })

  it('stops following the finger after a release', async () => {
    const el = await open()
    swipe(el, 10, 50)
    await release(el)
    expect(touch(el, 'touchmove', 200).defaultPrevented).toBe(false)
  })
})

describe('Modals listeners', () => {
  it('stops a swipe once the sheet is gone', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a')])
    const el = screen.getByRole('dialog')
    el.scrollTop = 0
    touch(el, 'touchstart', 10)
    await setSheets([])
    expect(touch(el, 'touchmove', 200).defaultPrevented).toBe(false)
  })
})

describe('Modals mouse drag to close', () => {
  const open = async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a')])
    const el = screen.getByRole('dialog')
    el.scrollTop = 0
    return el
  }

  it('closes the sheet after a drag past 90px', async () => {
    const el = await open()
    mouseDown(el, 10)
    expect(mouseMove(el, 120).defaultPrevented).toBe(true)
    expect(el.style.translate).toBe('0 110px')
    act(() => { window.dispatchEvent(new window.Event('mouseup')) })
    expect(ids()).toEqual([])
  })

  it('leaves transform to the stylesheet, which centres a wide-screen sheet with it', async () => {
    const el = await open()
    mouseDown(el, 10)
    mouseMove(el, 50)
    expect(el.style.translate).toBe('0 40px')
    expect(el.style.transform).toBe('')
  })

  it('ignores a drag started with another mouse button', async () => {
    const el = await open()
    mouseDown(el, 10, 2)
    expect(mouseMove(el, 120).defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
  })

  it('does not drag a sheet that is scrolled down', async () => {
    const el = await open()
    el.scrollTop = 40
    mouseDown(el, 10)
    expect(mouseMove(el, 120).defaultPrevented).toBe(false)
  })

  it('does not drag upward', async () => {
    const el = await open()
    mouseDown(el, 100)
    expect(mouseMove(el, 50).defaultPrevented).toBe(false)
  })

  it('does not hijack a mouse drag that has not moved down', async () => {
    const el = await open()
    mouseDown(el, 100)
    expect(mouseMove(el, 100).defaultPrevented).toBe(false)
    expect(el.style.translate).toBe('')
  })

  it('leaves a drag that starts in a text field to the text', async () => {
    vi.useFakeTimers({ toFake: ['setTimeout'] })
    await setSheets([sheet('a', { render: () => h('div', null, h('input', { 'aria-label': 'Name' }), h('textarea', { 'aria-label': 'Notes' })) })])
    const el = dialog()
    el.scrollTop = 0
    for (const name of ['Name', 'Notes']) {
      mouseDown(screen.getByLabelText(name), 10)
      expect(mouseMove(el, 120).defaultPrevented).toBe(false)
      expect(el.style.translate).toBe('')
      act(() => { window.dispatchEvent(new window.Event('mouseup')) })
    }
    expect(ids()).toEqual(['a'])
  })

  it('releases the drag when the pointer leaves the sheet', async () => {
    const el = await open()
    mouseDown(el, 10)
    mouseMove(el, 50)
    expect(el.style.translate).toBe('0 40px')
    act(() => { fireEvent.mouseOut(el) })
    expect(el.style.translate).toBe('')
  })
})

describe('Modals page scroll lock', () => {
  it('pins the page where it was and restores the scroll on close', async () => {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(120)
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await setSheets([sheet('a')])
    const b = document.body.style
    expect([b.position, b.top, b.left, b.right, b.width]).toEqual(['fixed', '-120px', '0px', '0px', '100%'])
    await setSheets([sheet('a'), sheet('b')])
    expect(scrollTo).not.toHaveBeenCalled()
    await setSheets([])
    expect([b.position, b.top, b.left, b.right, b.width]).toEqual(['', '', '', '', ''])
    expect(scrollTo).toHaveBeenCalledWith(0, 120)
  })

  it('pins a page at the top with no offset', async () => {
    vi.spyOn(window, 'scrollY', 'get').mockReturnValue(0)
    await setSheets([sheet('a')])
    expect(document.body.style.position).toBe('fixed')
    expect(document.body.style.top).toBe('0px')
  })
})

describe('Modals page inert watcher', () => {
  it('leaves a text node or a nested descendant added behind an open dialog alone', async () => {
    await act(async () => { root.render(h(React.Fragment, null, h('main', { id: 'page' }, h('div', { id: 'inner' })), h(Modals))) })
    await setSheets([sheet('a')])
    const inner = document.getElementById('inner')
    await act(async () => {
      inner.appendChild(document.createTextNode('x'))
      inner.appendChild(document.createElement('span'))
    })
    expect(inner.hasAttribute('inert')).toBe(false)
    expect(inner.querySelector('span').hasAttribute('inert')).toBe(false)
  })

  it('keeps a page element that was already inert inert after the dialog closes', async () => {
    const already = document.createElement('aside')
    already.setAttribute('inert', '')
    document.body.appendChild(already)
    await setSheets([sheet('a')])
    await setSheets([])
    expect(already.hasAttribute('inert')).toBe(true)
  })

  it('stops watching the page once the dialog closes', async () => {
    await setSheets([sheet('a')])
    await setSheets([])
    const late = document.createElement('aside')
    await act(async () => { document.body.appendChild(late) })
    expect(late.hasAttribute('inert')).toBe(false)
  })

  it('shuts a page element added behind an open dialog and frees it on close', async () => {
    await act(async () => { root.render(h(React.Fragment, null, h('main', { id: 'page' }), h(Modals))) })
    await setSheets([sheet('a')])
    const late = document.createElement('aside')
    await act(async () => { document.body.appendChild(late) })
    expect(late.hasAttribute('inert')).toBe(true)
    await setSheets([])
    expect(late.hasAttribute('inert')).toBe(false)
  })
})

describe('createModalsHost', () => {
  beforeEach(() => { useUI.setState({ sheets: [] }) })

  it('tells subscribers about sheet changes only', async () => {
    const host = createModalsHost()
    const seen = []
    const off = host.sheets.subscribe(s => seen.push(s.map(x => x.id)))
    await act(async () => { useUI.setState({ sheets: [sheet('a')] }) })
    expect(seen).toEqual([['a']])
    await act(async () => { useUI.setState({ toastMsg: 'Saved' }) })
    expect(seen).toEqual([['a']])
    off()
    await act(async () => { useUI.setState({ sheets: [] }) })
    expect(seen).toEqual([['a']])
  })

  it('reads and closes sheets through the store', async () => {
    const host = createModalsHost()
    useUI.setState({ sheets: [sheet('a'), sheet('b')] })
    expect(host.sheets.getSheets().map(s => s.id)).toEqual(['a', 'b'])
    host.sheets.closeSheet('b')
    expect(ids()).toEqual(['a'])
  })
})
