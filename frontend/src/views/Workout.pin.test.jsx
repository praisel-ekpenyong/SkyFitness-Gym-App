// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceActiveExerciseFlow, exerciseNoteSheet } from '../sheets/session.jsx'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { openSheets, pickExercise, tapInSheet, typeInSheet } from '../test/sheet-host.jsx'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view
const ids = () => useStore.getState().S.active.entries.map(e => e.id)
/** Another tab swaps the Entries while a sheet waits on the lifter. */
const moveLayout = () => act(() => {
  useStore.getState().update(s => {
    s.active.entries.reverse()
    s.active.layout = (s.active.layout || 0) + 1
  })
})
const CHANGED = 'The workout changed. Try again.'

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = renderWorkoutApp([entry('1001'), entry('1002')])
})
afterEach(() => { cleanupViewTest(view); view = null })

// Rule: a command sent after a sheet waits on the user carries a pin.
describe('sheet-launched commands after the layout moves', () => {
  it('refuses a replacement, keeps the Entries, closes the sheets and toasts', () => {
    act(() => { replaceActiveExerciseFlow(0, command => useStore.getState().act(command)) })
    pickExercise('band lying straight leg raise')
    moveLayout()
    tapInSheet('Replace')

    expect(ids()).toEqual(['1002', '1001'])
    expect(openSheets()).toEqual([])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('refuses an Exercise note, keeps the Entries, closes the sheet and toasts', () => {
    act(() => { exerciseNoteSheet(0) })
    typeInSheet('Exercise note', 'seat 5')
    moveLayout()
    tapInSheet('Save note')

    expect(useStore.getState().S.active.entries.some(e => e.notes)).toBe(false)
    expect(openSheets()).toEqual([])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('applies both when the layout holds', () => {
    act(() => { exerciseNoteSheet(0) })
    typeInSheet('Exercise note', 'seat 5')
    tapInSheet('Save note')
    expect(useStore.getState().S.active.entries[0].notes).toBe('seat 5')
    expect(useUI.getState().toastMsg).toBe('')
  })
})
