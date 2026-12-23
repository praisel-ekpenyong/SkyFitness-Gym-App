// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { replaceActiveExerciseFlow, exerciseNoteSheet } from '../sheets/session.jsx'
import { useStore } from '../store/useStore.js'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.js'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { openSheets, pickExercise, tapInSheet, typeInSheet } from '../test/sheet-host.jsx'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view
const ids = () => useStore.getState().S.active.entries.map(e => e.id)
const moveLayout = () => act(() => {
  seedProfile(s => {
    s.active.entries.reverse()
    s.active.layout = (s.active.layout || 0) + 1
  })
})
const openEditWorkout = () => fireEvent.click(screen.getByRole('button', { name: 'Edit workout' }))
const CHANGED = 'The workout changed. Try again.'

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = renderWorkoutApp([entry('1001'), entry('1002')])
})
afterEach(() => { cleanupViewTest(view); view = null })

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

  it('refuses a removal confirmed after the move, keeps the Entries and toasts', () => {
    openEditWorkout()
    tapInSheet('Remove exercise')
    moveLayout()
    tapInSheet('Remove')

    expect(ids()).toEqual(['1002', '1001'])
    expect(openSheets()).toEqual([])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('refuses a removal when the move came while the Edit workout sheet was open', () => {
    openEditWorkout()
    moveLayout()
    tapInSheet('Remove exercise')
    tapInSheet('Remove')

    expect(ids()).toEqual(['1002', '1001'])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('refuses a removal picked from a superset after the move', () => {
    act(() => { useStore.getState().act({ type: 'pair', first: 0, second: 1 }) })
    openEditWorkout()
    tapInSheet('Remove exercise')
    moveLayout()
    tapInSheet('band single leg split squat')
    tapInSheet('Remove')

    expect(ids()).toEqual(['1002', '1001'])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it.each([
    ['Make superset with next', 0],
    ['Make superset with previous', 1],
  ])('refuses %s, leaves the Entries unpaired and toasts', (label, cur) => {
    act(() => { useStore.getState().act({ type: 'goTo', entry: cur }) })
    openEditWorkout()
    moveLayout()
    tapInSheet(label)

    expect(ids()).toEqual(['1002', '1001'])
    expect(useStore.getState().S.active.entries.some(e => e.group)).toBe(false)
    expect(openSheets()).toEqual([])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('refuses a replacement at once when the move came while the Edit workout sheet was open', () => {
    openEditWorkout()
    moveLayout()
    tapInSheet('Replace exercise')

    expect(ids()).toEqual(['1002', '1001'])
    expect(openSheets()).toEqual([])
    expect(useUI.getState().toastMsg).toBe(CHANGED)
  })

  it('refuses a replacement picked from a superset after the move', () => {
    act(() => { useStore.getState().act({ type: 'pair', first: 0, second: 1 }) })
    openEditWorkout()
    tapInSheet('Replace exercise')
    moveLayout()
    tapInSheet('band single leg split squat')

    expect(ids()).toEqual(['1002', '1001'])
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
