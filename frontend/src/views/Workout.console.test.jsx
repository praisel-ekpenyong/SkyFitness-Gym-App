// @vitest-environment happy-dom
import { fireEvent, screen } from '@testing-library/react'
import { describe, it, expect, afterEach, beforeEach, vi } from 'vitest'
import { cleanupViewTest, entry, renderWorkoutApp, resetViewTestState } from '../test/view-harness.jsx'
import { useStore } from '../store/useStore.ts'
import { tapInSheet } from '../test/sheet-host.jsx'
import { logSet, openSets, pageButtonIfAny, setKey } from '../test/workout-page.jsx'

const BENCH = '0025'
const CURL = '0294'
const sets = (n, w = 60) => Array.from({ length: n }, () => ({ weight: w, r: 8, done: false }))

let view
beforeEach(() => {
  vi.useFakeTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  resetViewTestState()
})
afterEach(() => { cleanupViewTest(view); view = null })

const bar = () => screen.queryByRole('img', { name: /bar/ })

describe('the open set', () => {
  it('opens on the first set not yet logged, with one key to log it', () => {
    view = renderWorkoutApp([entry(BENCH, [{ weight: 60, r: 8, done: true }, ...sets(2)])])
    expect(setKey().textContent).toBe('Set 2 of 3')
    expect(screen.getAllByRole('button', { name: 'Log set' })).toHaveLength(1)
  })

  it('moves to the next set when this one is logged, and shows the rest in place of Log set', () => {
    view = renderWorkoutApp([entry(BENCH, sets(3))])
    logSet()
    expect(setKey().textContent).toBe('Set 2 of 3')
    expect(useStore.getState().S.active.entries[0].sets[0].done).toBe(true)
    expect(pageButtonIfAny('Log set')).toBeNull()
    expect(pageButtonIfAny('Skip rest')).toBeTruthy()
  })

  it('opens a logged set to fix it, and does not offer to log it again', () => {
    view = renderWorkoutApp([entry(BENCH, [{ weight: 60, r: 8, done: true }, ...sets(1)])])
    openSets()
    tapInSheet('Set 1 of 2')
    fireEvent.change(screen.getByRole('textbox', { name: 'Set 1 Weight (kg)' }), { target: { value: '62.5' } })
    expect(useStore.getState().S.active.entries[0].sets[0]).toMatchObject({ weight: 62.5, done: true })
    expect(pageButtonIfAny('Log set')).toBeNull()
    expect(pageButtonIfAny('Back to the workout')).toBeTruthy()
  })

  it('shows no set once they are all logged', () => {
    view = renderWorkoutApp([entry(BENCH, [{ weight: 60, r: 8, done: true }])])
    expect(setKey().textContent).toBe('Set done')
    expect(screen.queryByRole('textbox', { name: /Weight/ })).toBeNull()
  })

  it('keeps every other set typeable in the list, so no set is locked', () => {
    view = renderWorkoutApp([entry(BENCH, sets(2))])
    const list = openSets()
    fireEvent.change(list.getByRole('textbox', { name: 'Set 2 Weight (kg)' }), { target: { value: '65' } })
    expect(useStore.getState().S.active.entries[0].sets.map(s => s.weight)).toEqual([60, 65])
  })
})

describe('the barbell', () => {
  it('draws the open set of a barbell lift, with its reading in words', () => {
    view = renderWorkoutApp([entry(BENCH, sets(2, 100))])
    expect(bar().getAttribute('aria-label')).toBe('20 kg bar, 25 + 15 each side')
  })

  it('follows the load as it is stepped', () => {
    view = renderWorkoutApp([entry(BENCH, sets(1, 100))])
    fireEvent.click(screen.getByRole('button', { name: 'Increase Set 1 Weight (kg)' }))
    expect(bar().getAttribute('aria-label')).toBe('20 kg bar, 25 + 15 + 1.25 each side')
  })

  it('draws nothing for a load that does not go on a straight bar', () => {
    view = renderWorkoutApp([entry(CURL, sets(2, 14))])
    expect(bar()).toBeNull()
  })

  it('draws nothing before there is a load to draw', () => {
    view = renderWorkoutApp([entry(BENCH, sets(1, 0))])
    expect(bar()).toBeNull()
  })
})
