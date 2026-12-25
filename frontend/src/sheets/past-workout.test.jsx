// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { freshProfile } from '../lib/profile/index.ts'
import { dayOverrideSheet } from './schedule.tsx'

let container
let root
const screen = () => within(container)
const dialog = name => within(screen().getByRole('dialog', { name }))
const click = async el => { await act(async () => { fireEvent.click(el) }) }
const tap = async (name, sheet) => click((sheet ? dialog(sheet) : screen()).getByRole('button', { name }))
const names = () => within(screen().getByRole('dialog')).getAllByRole('button').map(b => b.textContent)
const S = () => useStore.getState().S
const open = async iso => { await act(async () => { dayOverrideSheet(iso) }) }
const escape = async () => { await act(async () => { fireEvent.keyDown(window, { key: 'Escape' }) }) }
const past = () => S().workouts.find(w => w.date === '2026-02-16')
const target = (id, weight) => ({ id, rowId: 'row-' + id, sets: 3, reps: 8, weight })

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 18, 12) })
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.getState().replaceState({
    ...freshProfile(), unit: 'kg', week: { 1: 'push', 3: 'pull' },
    routines: [{ id: 'push', name: 'Push Day', icon: 'dumbbell', ex: [target('0025', 60), target('0027', 40)] }, { id: 'pull', name: 'Pull Day', icon: 'dumbbell', ex: [target('0027', 40)] }],
    workouts: [{ id: 'w1', date: '2026-02-09', start: 1, end: 2, routineId: 'push', name: 'Push Day', bw: null, unit: 'kg',
      entries: ['0025', '0027'].map((id, i) => ({ id, target: target(id, i ? 40 : 60), sets: [1, 2, 3].map(n => ({ id: id + n, weight: i ? 40 : 60, r: 6, done: true })) })) }],
  })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(<Modals />) })
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  await act(async () => { root.unmount() })
  container.remove()
  vi.useRealTimers()
})

describe('where a forgotten workout starts', () => {
  it('a missed day can say it was done, or that something else was', async () => {
    await open('2026-02-16')
    expect(names()).toEqual(['I did it, log it', 'I did something else', 'Do it today', 'Skip it', 'See exercises'])
    await tap('I did something else')
    expect(names().map(n => n.replace(/\d.*/, ''))).toEqual(['Push Day', 'Pull Day', 'Freestyle workoutPick exercises as you go.'])
    await tap(/^Pull Day/)
    expect(dialog('Pull Day').getByText('Mon 16 Feb')).toBeTruthy()
  })

  it('a past day asks what was trained, and picking a Routine logs rather than plans', async () => {
    await open('2026-02-05')
    const day = dialog('Thu 5 Feb')
    expect(day.getByText('What did you train?')).toBeTruthy()
    expect(day.getByRole('button', { name: /^Rest \/ skip this day/, pressed: true })).toBeTruthy()
    await tap(/^Push Day/)
    expect(dialog('Push Day').getByText('Thu 5 Feb')).toBeTruthy()
    expect(S().dayPlan).toEqual({})
  })

  it('today can be logged without starting it, and is still open to planning', async () => {
    await open('2026-02-18')
    expect(names()[0]).toBe('I did it, log it')
    await tap(/^Push Day/)
    expect(S().dayPlan).toEqual({ '2026-02-18': 'push' })
  })

  it('a day to come only plans', async () => {
    await open('2026-02-19')
    expect(names().some(n => /log it|Freestyle|I did/.test(n))).toBe(false)
  })
})

describe('the checklist', () => {
  const start = async () => { await open('2026-02-16'); await tap('I did it, log it') }

  it('is filled in, saves to that day and says so', async () => {
    await start()
    expect(dialog('Push Day').getAllByRole('checkbox', { checked: true })).toHaveLength(2)
    await tap('Save workout')
    expect(past()).toMatchObject({ name: 'Push Day', end: null })
    expect(past().entries).toHaveLength(2)
    expect(useUI.getState().toastMsg).toBe('Push Day saved to Mon 16 Feb')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('leaves out an unticked exercise, and will not save an empty workout', async () => {
    await start()
    const box = name => dialog('Push Day').getByRole('checkbox', { name })
    await click(box('Barbell bench press done'))
    await click(box('Barbell bent over row done'))
    expect(dialog('Push Day').getByRole('button', { name: 'Save workout' }).matches(':disabled')).toBe(true)
    await click(box('Barbell bench press done'))
    await tap('Save workout')
    expect(past().entries.map(e => e.id)).toEqual(['0025'])
  })

  it('changes one set of an exercise', async () => {
    await start()
    await tap(/^Barbell bench press/)
    const sets = dialog('Barbell bench press')
    await act(async () => { fireEvent.change(sets.getByRole('textbox', { name: 'Set 3 Reps' }), { target: { value: '5' } }) })
    await click(sets.getByRole('checkbox', { name: 'Complete set 2' }))
    await escape()
    await tap('Save workout')
    expect(past().entries[0].sets.map(s => [s.r, s.done])).toEqual([[6, true], [6, false], [5, true]])
  })

  it('closes at once when nothing changed, and asks first when something did', async () => {
    await start()
    await escape()
    expect(useUI.getState().sheets).toHaveLength(0)
    await start()
    await click(dialog('Push Day').getAllByRole('checkbox')[0])
    await escape()
    const ask = () => within(screen().getByRole('alertdialog', { name: 'Discard this workout?' }))
    await click(ask().getByRole('button', { name: 'Cancel' }))
    expect(dialog('Push Day')).toBeTruthy()
    await escape()
    await click(ask().getByRole('button', { name: 'Discard' }))
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(past()).toBeUndefined()
  })

  it('asks for a weight nobody has given before it saves', async () => {
    await act(async () => { useStore.getState().replaceState({ ...S(), workouts: [], routines: [{ id: 'push', name: 'Push Day', icon: 'dumbbell', ex: [target('0025', 0)] }] }) })
    await open('2026-02-05')
    await tap(/^Push Day/)
    await tap('Save workout')
    expect(S().workouts).toHaveLength(0)
    const ask = dialog('How much weight?')
    await act(async () => { fireEvent.change(ask.getByRole('textbox'), { target: { value: '50' } }) })
    await click(ask.getByRole('button', { name: 'Log set' }))
    expect(S().workouts[0].entries[0].sets.map(s => s.weight)).toEqual([50, 50, 50])
  })

  it('leaves a running workout exactly as it was', async () => {
    await act(async () => { useStore.getState().act({ type: 'begin', routineId: 'pull', bw: 80 }) })
    const running = structuredClone(S().active)
    await start()
    await tap('Save workout')
    expect(past()).toBeTruthy()
    expect(S().active).toEqual(running)
  })
})
