// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter } from 'react-router-dom'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Workout from './Workout.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'
import { DEF } from '../lib/profile/index.ts'
import { todayISO } from '../lib/dates.ts'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const push = { id: 'r-push', name: 'Push day', icon: 'pushup', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }, { id: '0047', sets: 3, reps: 8, weight: 20 }] }
const pull = { id: 'r-pull', name: 'Pull day', icon: 'pullup', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }

let container
let root
let navigated

const screen = () => within(container)
const todayWeekday = () => new Date(todayISO() + 'T12:00:00').getDay()

function seed(patch) {
  const S = JSON.parse(JSON.stringify(DEF))
  S.bodyweight = [{ date: todayISO(), weight: 80 }]
  Object.assign(S, patch)
  useStore.getState().replaceState(S)
}

function show() {
  act(() => root.render(<MemoryRouter><Workout /></MemoryRouter>))
}

const startedRoutine = () => useStore.getState().S.active?.routineId

beforeEach(() => {
  localStorage.clear()
  useUI.setState({ sheets: [] })
  navigated = []
  setNav(to => { navigated.push(to) })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(() => {
  act(() => root.unmount())
  container.remove()
  setNav(() => {})
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('Start workout chooser', () => {
  it('offers today\'s planned routine with a Start button that begins it', () => {
    seed({ routines: [push, pull], week: { [todayWeekday()]: push.id }, dayPlan: {} })
    show()

    expect(screen().getByText("Today's plan").textContent).toBe("Today's plan")
    expect(screen().getByText(/today is Push day/)).toBeTruthy()
    expect(screen().getByText('2 exercises')).toBeTruthy()
    fireEvent.click(screen().getByRole('button', { name: 'Start Push day' }))

    expect(startedRoutine()).toBe(push.id)
    expect(navigated).toEqual(['/workout'])
  })

  it('does not plan a routine again once it was done earlier in the week, also after another workout today', () => {
    const lift = { id: '0025', sets: [{ weight: 50, r: 8, done: true }] }
    const did = (date, routine) => ({ id: 'w' + date, date, start: 1, end: 2, bw: null, routineId: routine.id, name: routine.name, entries: [lift] })
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 6, 1, 12) })
    const early = did('2026-06-29', push)
    for (const workouts of [[early], [early, did('2026-07-01', pull)]]) {
      seed({ routines: [push, pull], week: { 3: push.id }, dayPlan: {}, workouts })
      show()
      expect(screen().queryByText("Today's plan")).toBeNull()
      expect(screen().getByRole('button', { name: /^Push day/ })).toBeTruthy()
    }
  })

  it('says a rescheduled routine was rescheduled, and a plain one was not', () => {
    seed({ routines: [push, pull], week: { [todayWeekday()]: pull.id }, dayPlan: { [todayISO()]: push.id } })
    show()
    expect(screen().getByText('Rescheduled')).toBeTruthy()
  })

  it('does not say rescheduled when today follows the weekly plan', () => {
    seed({ routines: [push, pull], week: { [todayWeekday()]: push.id }, dayPlan: {} })
    show()
    expect(screen().queryByText('Rescheduled')).toBeNull()
  })

  it('lists the other routines, not today\'s, and starts one by click', () => {
    seed({ routines: [push, pull], week: { [todayWeekday()]: push.id }, dayPlan: {} })
    show()

    expect(screen().getByText('Other routines')).toBeTruthy()
    expect(screen().getAllByText('Push day')).toHaveLength(1)
    fireEvent.click(screen().getByRole('button', { name: /^Pull day/ }))
    expect(startedRoutine()).toBe(pull.id)
  })

  it('makes every other routine a real button, so the keyboard starts it too', () => {
    seed({ routines: [push, pull], week: { [todayWeekday()]: push.id }, dayPlan: {} })
    show()
    const row = screen().getByRole('button', { name: /^Pull day/ })
    expect(row.tagName).toBe('BUTTON')
    expect(/** @type {HTMLButtonElement} */ (row).type).toBe('button')
  })

  it('says today\'s routine is done once it was trained, and lists it with the others', () => {
    const trained = { id: 'w1', date: todayISO(), start: 1, end: 2, name: 'Push day', routineId: push.id, bw: null, entries: [{ id: '0025', target: { sets: 1, reps: 8 }, sets: [{ weight: 50, r: 8, done: true }] }] }
    seed({ routines: [push, pull], week: { [todayWeekday()]: push.id }, dayPlan: {}, workouts: [trained] })
    show()

    expect(screen().getByText(/Push day is done/)).toBeTruthy()
    expect(screen().queryByRole('button', { name: 'Start Push day' })).toBeNull()
    fireEvent.click(screen().getByRole('button', { name: /^Push day/ }))
    expect(startedRoutine()).toBe(push.id)
  })

  it('on a rest day shows no today card and lists every routine', () => {
    seed({ routines: [push, pull], week: {}, dayPlan: {} })
    show()

    expect(screen().queryByText("Today's plan")).toBeNull()
    expect(screen().getByText(/rest day on your plan/)).toBeTruthy()
    expect(screen().getByText('Push day')).toBeTruthy()
    expect(screen().getByText('Pull day')).toBeTruthy()
  })

  it('with only today\'s routine planned, has no Other routines list', () => {
    seed({ routines: [push], week: { [todayWeekday()]: push.id }, dayPlan: {} })
    show()
    expect(screen().queryByText('Other routines')).toBeNull()
    expect(screen().queryByRole('button', { name: 'Build a plan first' })).toBeNull()
  })

  it('starts a freestyle workout with no routine', () => {
    seed({ routines: [push], week: {}, dayPlan: {} })
    show()
    fireEvent.click(screen().getByRole('button', { name: /Freestyle workout/ }))
    expect(useStore.getState().S.active).toBeTruthy()
    expect(startedRoutine()).toBeNull()
  })

  it('with no routines at all, points to the plan builder', () => {
    seed({ routines: [], week: {}, dayPlan: {} })
    show()

    expect(screen().getByText(/no plan yet/)).toBeTruthy()
    expect(screen().queryByText('Other routines')).toBeNull()
    fireEvent.click(screen().getByRole('button', { name: 'Build a plan first' }))
    expect(navigated).toEqual(['/plan/routines'])
  })
})
