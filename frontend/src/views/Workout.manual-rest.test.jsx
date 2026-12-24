// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { playTimerWarning } from '../platform/sound.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

function restControl() {
  return [...view.container.querySelectorAll('button')]
    .find(button => /^Rest \d+:\d{2}$/.test(button.getAttribute('aria-label') || ''))
}

function keyAfterReplace() {
  const names = [...view.container.querySelectorAll('button')].map(button => button.getAttribute('aria-label'))
  return names[names.indexOf('Replace exercise') + 1]
}

function buttonNamed(name) {
  return [...view.container.querySelectorAll('button')]
    .find(button => (button.getAttribute('aria-label') || button.textContent.trim()) === name)
}

function timerBarText() {
  const bar = view.container.querySelector('#timer')
  return bar ? bar.textContent.trim() : null
}

function click(button) {
  act(() => button.dispatchEvent(new MouseEvent('click', { bubbles: true })))
}

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = null
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
})

describe('manual rest control', () => {
  it('shows the Rest duration as a key beside the exercise tools', () => {
    view = renderWorkoutApp([entry('1001')])

    expect(view.container.textContent).not.toMatch(/Exercise \d+ \/ \d+/)
    expect(restControl()).toBeTruthy()
    expect(keyAfterReplace()).toBe('Rest 1:30')
    expect(restControl().disabled).toBe(false)
    expect(restControl().getAttribute('aria-label')).toBe('Rest 1:30')
    expect(restControl().textContent.trim()).toBe('1:30')
  })

  it('updates the label and the countdown length when the Rest duration changes', () => {
    view = renderWorkoutApp([entry('1001')])

    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 }) })

    expect(restControl().getAttribute('aria-label')).toBe('Rest 2:00')
    expect(restControl().textContent.trim()).toBe('2:00')
    click(restControl())
    expect(timerBarText()).toMatch(/^2:00/)
    act(() => vi.advanceTimersByTime(5000))
    expect(timerBarText()).toMatch(/^1:55/)
  })

  it('starts the Rest timer at the shown duration and counts down', () => {
    view = renderWorkoutApp([entry('1001')])

    click(restControl())

    expect(timerBarText()).toMatch(/^1:30/)
    act(() => vi.advanceTimersByTime(3000))
    expect(timerBarText()).toMatch(/^1:27/)
  })

  it('warns at the end of a manual rest only when sound is on', () => {
    view = renderWorkoutApp([entry('1001')])
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 5 }); useStore.getState().actProfile({ type: 'setField', field: 'sound', value: true }) })
    playTimerWarning.mockClear()
    click(restControl())
    act(() => vi.advanceTimersByTime(2000))
    expect(playTimerWarning).toHaveBeenCalledWith(true)
  })

  it('stays silent at the end of a manual rest when sound is off', () => {
    view = renderWorkoutApp([entry('1001')])
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 5 }); useStore.getState().actProfile({ type: 'setField', field: 'sound', value: false }) })
    playTimerWarning.mockClear()
    click(restControl())
    act(() => vi.advanceTimersByTime(2000))
    expect(playTimerWarning).toHaveBeenCalledWith(false)
  })

  it('sits once, with the first exercise’s tools, in a superset too', () => {
    view = renderWorkoutApp([
      { ...entry('1001'), group: 'g1' },
      { ...entry('1002'), group: 'g1' },
    ])

    expect(view.container.textContent).not.toMatch(/Superset \d+ \/ \d+/)
    expect(restControl()).toBeTruthy()
    expect(restControl().getAttribute('aria-label')).toBe('Rest 1:30')
    const rests = [...view.container.querySelectorAll('button')].filter(b => /^Rest \d+:\d{2}$/.test(b.getAttribute('aria-label') || ''))
    expect(rests.length).toBe(1)
    expect(keyAfterReplace()).toBe('Rest 1:30')
  })

  it('does not offer a rest in an empty freestyle workout', () => {
    view = renderWorkoutApp([])

    expect(view.container.textContent).toContain('Freestyle workout — add your first exercise.')
    expect(restControl()).toBeUndefined()
  })

  it('does not offer a rest when no Active workout exists', () => {
    view = renderWorkoutApp(null)

    expect(view.container.textContent).toContain('Start workout')
    expect(restControl()).toBeUndefined()
  })

  it('is disabled while a rest runs and is available again after Skip', () => {
    view = renderWorkoutApp([entry('1001')])

    click(restControl())
    expect(restControl().disabled).toBe(true)

    click(buttonNamed('Skip'))
    expect(timerBarText()).toBeNull()
    expect(restControl().disabled).toBe(false)
  })

  it('is disabled while a Hold timer runs and is available again when the hold ends', () => {
    view = renderWorkoutApp([entry('1001')])

    act(() => { useUI.getState().startWork(3, 'Hold', vi.fn(), () => true) })
    expect(timerBarText()).toMatch(/^0:03/)
    expect(restControl().disabled).toBe(true)

    act(() => vi.advanceTimersByTime(3000))
    expect(timerBarText()).toBeNull()
    expect(restControl().disabled).toBe(false)
  })

  it('still starts a rest automatically after a performed set', () => {
    view = renderWorkoutApp([entry('1001', [{ weight: 0, r: 1, done: false }, { weight: 0, r: 1, done: false }])])

    click(view.container.querySelector('[role="checkbox"]'))

    expect(timerBarText()).toMatch(/^1:30/)
    expect(restControl().disabled).toBe(true)
  })

  it('offers the same −15, +15 and Skip on a manual rest', () => {
    view = renderWorkoutApp([entry('1001')])
    click(restControl())

    const fifteens = ['\u221215s', '+15s'].map(label => [...view.container.querySelectorAll('#timer button')]
      .find(button => button.textContent.trim() === label))
    expect(fifteens.every(Boolean)).toBe(true)

    click(fifteens[0])
    expect(timerBarText()).toMatch(/^1:15/)
    click(fifteens[1])
    expect(timerBarText()).toMatch(/^1:30/)

    click(buttonNamed('Skip'))
    expect(timerBarText()).toBeNull()
    expect(restControl().disabled).toBe(false)
  })

  it('removes the bar when the workout is finished while resting', () => {
    view = renderWorkoutApp([entry('1001', [{ weight: 0, r: 1, done: true }])])
    click(restControl())
    expect(timerBarText()).toMatch(/^1:30/)

    click(buttonNamed('Finish'))

    expect(timerBarText()).toBeNull()
    expect(restControl()).toBeUndefined()
  })

  it('removes the bar when the workout is discarded while resting', () => {
    view = renderWorkoutApp([entry('1001')])
    click(restControl())
    expect(timerBarText()).toMatch(/^1:30/)

    click(buttonNamed('Discard workout'))
    const dialog = view.container.querySelector('[role="alertdialog"]')
    expect(dialog).toBeTruthy()
    click([...dialog.querySelectorAll('button')].find(button => button.textContent.trim() === 'Discard'))

    expect(timerBarText()).toBeNull()
    expect(restControl()).toBeUndefined()
  })
})
