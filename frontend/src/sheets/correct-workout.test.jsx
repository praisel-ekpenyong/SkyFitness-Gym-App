// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { freshProfile } from '../lib/profile/index.ts'
import { workoutDetailSheet } from './history.tsx'

let container
let root
const screen = () => within(container)
const sheet = () => within(screen().getByRole('dialog', { name: 'Correct workout' }))
const logged = () => useStore.getState().S.workouts[0].entries[0].sets
const click = async el => { await act(async () => { fireEvent.click(el) }) }
const type = async (name, value) => { await act(async () => { fireEvent.change(sheet().getByRole('textbox', { name }), { target: { value } }) }) }

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.getState().replaceState({
    ...freshProfile(), unit: 'lb',
    workouts: [{
      id: 'w1', date: '2026-11-06', start: 1, end: 2, routineId: null, name: 'Push', bw: null, unit: 'kg',
      entries: [{ id: '0025', target: { id: '0025', sets: 2, reps: 5 }, sets: [
        { id: 'a', done: true, weight: 1000, r: 5, rir: 2 }, { id: 'b', done: false, weight: 100, r: 5 },
      ] }],
    }],
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(<Modals />) })
  await act(async () => { workoutDetailSheet(useStore.getState().S.workouts[0]) })
  await click(screen().getByRole('button', { name: 'Edit workout' }))
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  await act(async () => { root.unmount() })
  container.remove()
})

describe('correct workout sheet', () => {
  it('saves a corrected weight in the unit it was logged in, and the details follow', async () => {
    await type('Set 1 Weight (kg)', '100')
    expect(logged()[0].weight).toBe(1000)
    await click(sheet().getByRole('button', { name: 'Save corrections' }))
    expect(logged()[0]).toEqual({ id: 'a', done: true, weight: 100, r: 5, rir: 2 })
    expect(screen().queryByRole('dialog', { name: 'Correct workout' })).toBeNull()
    expect(screen().getByRole('dialog', { name: 'Push' }).textContent).toContain('220.5\u00a0lb × 5')
  })

  it('marks a forgotten set performed, and never lets the last performed set go', async () => {
    const box = name => sheet().getByRole('checkbox', { name })
    expect(box('Set 1 performed').matches(':disabled')).toBe(true)
    await click(box('Set 2 performed'))
    expect(box('Set 1 performed').matches(':disabled')).toBe(false)
    await click(sheet().getByRole('button', { name: 'Save corrections' }))
    expect(logged().map(s => s.done)).toEqual([true, true])
  })

  it('has nothing to save until a value differs, and Cancel keeps the log', async () => {
    const save = () => sheet().getByRole('button', { name: 'Save corrections' })
    expect(save().matches(':disabled')).toBe(true)
    await type('Set 1 Reps', '6')
    expect(save().matches(':disabled')).toBe(false)
    await type('Set 1 Reps', '5')
    expect(save().matches(':disabled')).toBe(true)
    await type('Set 1 Reps', '6')
    await click(sheet().getByRole('button', { name: 'Cancel' }))
    expect(logged()[0].r).toBe(5)
  })
})
