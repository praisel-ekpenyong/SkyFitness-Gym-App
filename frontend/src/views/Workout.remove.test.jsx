// @vitest-environment happy-dom
import { act } from 'react'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { entry, resetViewTestState, renderWorkout, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { topSheet } from '../test/sheet-host.jsx'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

function inEditSheet(label, exact = false) {
  const find = () => [...document.querySelectorAll('button')].find(b => exact ? b.textContent.trim() === label : b.textContent.trim().includes(label))
  if (!find()) {
    const edit = [...document.querySelectorAll('button')].find(b => b.textContent.trim() === 'Edit workout')
    if (edit) act(() => { edit.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
  }
  return find()
}

function removeButton() {
  return inEditSheet('Remove exercise')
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

describe('removing an exercise from the screen', () => {
  it('disables removal for the whole duration of a timed hold', () => {
    view = renderWorkoutApp([entry('1001')])
    expect(removeButton()).toBeTruthy()
    expect(removeButton().disabled).toBe(false)

    act(() => useUI.getState().startWork(30, 'Hold', vi.fn(), () => true))

    expect(removeButton().disabled).toBe(true)
  })

  it('asks before removing, saying logged sets will be lost when there are some, then removes the exercise', () => {
    view = renderWorkoutApp([entry('1001', [{ weight: 0, r: 1, done: true }]), entry('1002')])
    const remove = removeButton()
    act(() => { remove.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog.textContent).toContain('Remove band single leg split squat?')
    expect(dialog.textContent).toContain('The sets you logged for this exercise in this session will be lost.')
    expect(useStore.getState().S.active.entries).toHaveLength(2)

    act(() => { [...dialog.querySelectorAll('button')].find(b => b.textContent.trim() === 'Remove').dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(useStore.getState().S.active.entries.map(e => e.id)).toEqual(['1002'])
  })

  it('asks with the plain message when nothing is logged yet', () => {
    view = renderWorkoutApp([entry('1001'), entry('1002')])
    const remove = removeButton()
    act(() => { remove.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(document.querySelector('[role="alertdialog"]').textContent).toContain('This removes the exercise from your current session.')
  })

  it('hides the remove control for an empty freestyle session', () => {
    view = renderWorkout([])
    expect(removeButton()).toBeUndefined()
  })

  it('asks which Entry to remove from a superset, then confirms with the performed-sets warning', () => {
    view = renderWorkoutApp([
      { ...entry('1001', [{ weight: 0, r: 1, done: true }]), group: 'g1' },
      { ...entry('1002'), group: 'g1' },
    ])

    const remove = removeButton()
    act(() => { remove.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

    const chooser = topSheet()
    expect(chooser.textContent).toContain('Remove exercise')
    expect(chooser.textContent).toContain('Which exercise in this superset do you want to remove?')
    expect(within(chooser).getByRole('button', { name: 'band single leg split squat' })).toBeTruthy()
    expect(within(chooser).getByRole('button', { name: 'band lying straight leg raise' })).toBeTruthy()

    act(() => { within(chooser).getByRole('button', { name: 'band single leg split squat' }).dispatchEvent(new MouseEvent('click', { bubbles: true })) })

    const dialog = document.querySelector('[role="alertdialog"]')
    expect(dialog.textContent).toContain('The sets you logged for this exercise in this session will be lost.')
    expect(useStore.getState().S.active.entries).toHaveLength(2)

    act(() => { [...dialog.querySelectorAll('button')].find(b => b.textContent.trim() === 'Remove').dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(useStore.getState().S.active.entries.map(e => e.id)).toEqual(['1002'])
  })
})

describe('removing a set from the ladder', () => {
  const warm = (w, r) => ({ weight: w, r, done: false, phase: 'warmup' })

  function weightInputs() {
    return /** @type {HTMLInputElement[]} */ (within(view.container).getAllByRole('textbox', { name: /Weight/ }))
  }

  function typeInto(input, text) {
    const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
    act(() => {
      setter.call(input, text)
      input.dispatchEvent(new Event('input', { bubbles: true }))
    })
  }

  it('deletes the middle set and leaves the other sets showing their own figures', () => {
    view = renderWorkoutApp([entry('0025', [warm(40, 5), warm(80, 5), warm(80, 3)])])
    const weights = weightInputs()
    expect(weights.map(el => el.value)).toEqual(['40', '80', '80'])

    typeInto(weights[1], '80.')
    expect(weights[1].value).toBe('80.')

    const removeMiddle = within(view.container).getAllByRole('button', { name: 'Remove set' })[1]
    act(() => { removeMiddle.dispatchEvent(new MouseEvent('click', { bubbles: true })) })

    expect(weightInputs().map(el => el.value)).toEqual(['40', '80'])
  })
})

describe('remove-exercise prompt strings', () => {
  const required = [
    'Remove {0}?',
    'The sets you logged for this exercise in this session will be lost.',
    'This removes the exercise from your current session.',
    'Remove',
    'Which exercise in this superset do you want to remove?'
  ]
  const strings = import.meta.glob('./Workout.jsx', { eager: true, query: '?raw', import: 'default' })

  it('keeps every remove-flow string in the source that renders it', () => {
    expect(Object.keys(strings)).toHaveLength(1)
    const src = Object.values(strings)[0]
    required.forEach(key => {
      const esc = key.replace(/[{}?]/g, '\\$&')
      expect(src).toMatch(new RegExp(`['"\`]${esc}['"\`]`))
    })
  })
})
