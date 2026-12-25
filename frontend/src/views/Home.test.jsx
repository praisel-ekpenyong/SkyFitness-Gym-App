// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, screen, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import Home from './Home.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import Modals from '../components/Modals.tsx'
import { todayISO, isoOf, fmtDate } from '../lib/dates.ts'
import { openSheets, topSheet } from '../test/sheet-host.jsx'

const navigate = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate }))

let container
let root
let visibilityStateDescriptor

function routineWithEx(count, extra = {}) {
  const ex = Array.from({ length: count }, (_, i) => ({
    id: `ex-${i}`,
    mode: 'reps',
    reps: 10,
    weight: 50,
    sets: 3,
    ...extra,
  }))
  return { id: 'r1', name: 'Push', icon: 'pushup', ex }
}

function weekdayFromISO(iso) {
  return new Date(iso + 'T12:00:00').getDay()
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  visibilityStateDescriptor = Object.getOwnPropertyDescriptor(document, 'visibilityState')
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '' })
  navigate.mockClear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  if (visibilityStateDescriptor) Object.defineProperty(document, 'visibilityState', visibilityStateDescriptor)
  else delete document.visibilityState
  root = null
  container = null
  visibilityStateDescriptor = null
  vi.restoreAllMocks()
})

const WED = new Date(2026, 6, 1, 12)
const BENCH = '0025'
const lift = (date, extra = {}) => ({ id: 'w-' + date, date, name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }], ...extra })

async function renderHome() {
  await act(async () => { root.render(<><Home /><Modals /></>) })
}

function seed(fn) {
  seedProfile(s => {
    s.routines = []
    s.week = {}
    s.dayPlan = {}
    s.workouts = []
    s.active = null
    s.bodyweight = []
    fn(s)
  })
}

const patch = fn => act(() => { seedProfile(fn) })

function scheduleToday(routine, fn = () => {}) {
  seed(s => {
    s.routines = [routine]
    s.week = { [weekdayFromISO(todayISO())]: routine.id }
    fn(s)
  })
}

const click = el => act(async () => { fireEvent.click(el) })
const named = name => screen.getByRole('button', { name })
const activeNow = (extra = {}) => ({ id: 'a1', date: todayISO(), name: 'Push', start: Date.now(), routineId: 'r1', bw: null, cur: 0, entries: [], ...extra })
const todayLine = () => container.querySelector('.today-line').textContent
const jun = d => isoOf(new Date(2026, 5, d, 12))

async function atWednesday(fn, toFake = ['Date']) {
  vi.useFakeTimers({ toFake })
  try {
    vi.setSystemTime(WED)
    await fn()
  } finally {
    vi.useRealTimers()
  }
}

describe('Home today line', () => {
  it.each([
    [4, /^4 exercises, about/],
    [1, /^1 exercise, about/],
    [0, /^No exercises yet$/],
  ])('counts the exercises of a scheduled Routine with %i', async (count, text) => {
    scheduleToday(routineWithEx(count))
    await renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Push' })).toBeTruthy()
    expect(todayLine()).toMatch(text)
  })

  it('opens a brand-new profile on the welcome instead of a rest day', async () => {
    seed(() => {})
    await renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Today' })).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'First plan' })).toBeTruthy()
    expect(named('Load starter plan')).toBeTruthy()
    expect(screen.queryByText('Rest day')).toBeNull()
  })

  it('rests on a day whose Routine was trained earlier in the week, and does not call it next', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(2)]; s.week = { 3: 'r1' }; s.workouts = [lift('2026-06-29', { routineId: 'r1' })] })
      await renderHome()
      expect(screen.getByRole('heading', { name: 'Rest day' })).toBeTruthy()
      expect(todayLine()).toBe('Push is next, on Wednesday')
      expect(named(/^Wednesday .*: Rest day$/)).toBeTruthy()
    })
  })

  it('names the next Routine on a rest day', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(2)]; s.week = { 5: 'r1' } })
      await renderHome()
      expect(screen.getByRole('heading', { name: 'Rest day' })).toBeTruthy()
      expect(todayLine()).toBe('Push is next, on Friday')
    })
  })

  it('does not throw when S.dayPlan is missing', async () => {
    scheduleToday(routineWithEx(2), s => { delete s.dayPlan })
    await renderHome()
    expect(todayLine()).toMatch(/^2 exercises/)
  })

  it('rests when the day is overridden to rest, though the week has a Routine', async () => {
    scheduleToday(routineWithEx(3), s => { s.dayPlan = { [todayISO()]: 'rest' } })
    await renderHome()
    expect(screen.getByRole('heading', { name: 'Rest day' })).toBeTruthy()
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull()
  })

  it('shows the Routine a day was rescheduled to', async () => {
    const other = { ...routineWithEx(1), id: 'r2', name: 'Legs' }
    scheduleToday(routineWithEx(2), s => { s.routines = [s.routines[0], other]; s.dayPlan = { [todayISO()]: 'r2' } })
    await renderHome()
    expect(screen.getByRole('heading', { name: 'Legs' })).toBeTruthy()
    expect(todayLine()).toMatch(/^1 exercise,/)
  })

  it('gives a long name a third line, and keeps every word', async () => {
    scheduleToday({ ...routineWithEx(3), name: 'Posterior-chain Conditioning' })
    await renderHome()
    const long = Number(screen.getByRole('heading', { level: 1 }).style.getPropertyValue('--em'))
    expect(screen.getByRole('heading', { name: 'Posterior-chain Conditioning' })).toBeTruthy()
    patch(s => { s.routines[0].name = 'Push Day' })
    const short = Number(screen.getByRole('heading', { level: 1 }).style.getPropertyValue('--em'))
    expect(long).toBeGreaterThan(short)
  })
})

describe('Home wiring to the rest of the app', () => {
  it('opens the Routines from "Build my own plan" on a new profile', async () => {
    seed(() => {})
    await renderHome()
    await click(named('Build my own plan'))
    expect(navigate).toHaveBeenCalledWith('/plan/routines')
  })

  it('opens the scheduled Routine from the line under its name', async () => {
    scheduleToday(routineWithEx(2))
    await renderHome()
    await click(named(/^2 exercises/))
    expect(navigate).toHaveBeenCalledWith('/plan/r/r1', { state: { from: '/home' } })
  })

  it('opens the Plan from the line on a rest day', async () => {
    seed(s => { s.routines = [routineWithEx(2)] })
    await renderHome()
    await click(named('Nothing planned this week'))
    expect(navigate).toHaveBeenCalledWith('/plan')
  })

  it('opens the finished Workout from the line once trained', async () => {
    scheduleToday(routineWithEx(2), s => { s.workouts = [lift(todayISO(), { routineId: 'r1' })] })
    await renderHome()
    await click(named(/^Done ?1 set/))
    expect(openSheets()).toHaveLength(1)
    expect(within(topSheet()).getByRole('heading', { name: 'Push' })).toBeTruthy()
  })

  it('offers "Train anyway" on a rest day, which goes to the choice of workouts', async () => {
    seed(s => { s.routines = [routineWithEx(2)] })
    await renderHome()
    await click(named('Train anyway'))
    expect(navigate).toHaveBeenCalledWith('/workout')
    expect(useStore.getState().S.active).toBeNull()
  })

  it('resumes the Active workout on the Workout screen', async () => {
    scheduleToday(routineWithEx(1), s => {
      s.active = activeNow({ entries: [{ id: BENCH, target: { sets: 1, reps: 1 }, sets: [{ weight: 0, r: 1, done: true }] }] })
    })
    await renderHome()
    expect(todayLine()).toBe('1 set logged')
    await click(named('Resume workout'))
    expect(navigate).toHaveBeenCalledWith('/workout')
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull()
  })

  it('titles an Active workout with its own name, over the schedule and a trained day', async () => {
    scheduleToday(routineWithEx(2), s => {
      s.workouts = [lift(todayISO(), { routineId: 'r1' })]
      s.active = activeNow({ name: 'Arms' })
    })
    await renderHome()
    expect(screen.getByRole('heading', { name: 'Arms' })).toBeTruthy()
    expect(todayLine()).toBe('0 sets logged')
  })

  it('asks for a weigh-in before starting when none is logged today', async () => {
    scheduleToday(routineWithEx(2))
    await renderHome()
    await click(named('Start workout'))
    expect(openSheets()).toHaveLength(1)
    expect(within(topSheet()).getByRole('button', { name: 'Save and start workout' })).toBeTruthy()
    expect(useStore.getState().S.active).toBeNull()
  })

  it('starts the scheduled Routine straight away when today is already weighed', async () => {
    scheduleToday(routineWithEx(2), s => { s.bodyweight = [{ date: todayISO(), weight: 80, t: 1 }] })
    await renderHome()
    await click(named('Start workout'))
    expect(useStore.getState().S.active.routineId).toBe('r1')
  })

  it('offers another workout once today is trained', async () => {
    scheduleToday(routineWithEx(2), s => { s.workouts = [lift(todayISO(), { routineId: 'r1' })] })
    await renderHome()
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull()
    await click(named('Train again'))
    expect(navigate).toHaveBeenCalledWith('/workout')
  })

  it('sums up what was trained today, on a planned day or a rest day', async () => {
    await atWednesday(async () => {
      const trained = lift(todayISO(), { start: WED.getTime() - 3600000, end: WED.getTime() - 600000 })
      seed(s => { s.routines = [routineWithEx(1)]; s.workouts = [trained] })
      await renderHome()
      expect(todayLine()).toBe('Done1 set, 50 min, 300\u00a0kg')
      expect(screen.getByRole('heading', { name: 'Push' })).toBeTruthy()
    })
  })
})

describe('Home week strip', () => {
  const strip = () => within(screen.getByRole('group', { name: 'This week' })).getAllByRole('button')

  it('shows Monday to Sunday and opens the day sheet for the tapped day', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      await renderHome()
      expect(strip()).toHaveLength(7)
      expect(strip()[0].getAttribute('aria-label')).toMatch(/Monday.*29/)
      expect(strip()[6].getAttribute('aria-label')).toMatch(/Sunday.*5/)
      await click(strip()[0])
      expect(within(topSheet()).getByRole('heading').textContent).toBe(fmtDate(jun(29), true))
      expect(within(topSheet()).getByText('What did you train?')).toBeTruthy()
    })
  })

  it('opens the finished Workout for a trained day, without touching the plan', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)]; s.week = { 1: 'r1' }; s.workouts = [lift(jun(29), { routineId: 'r1' })] })
      await renderHome()
      await click(strip()[0])
      expect(within(topSheet()).getByRole('heading', { name: 'Push' })).toBeTruthy()
      expect(within(topSheet()).queryByText(/Weekly plan:/)).toBeNull()
    })
  })

  it('says in words whether each day is done, missed, planned or rest', async () => {
    await atWednesday(async () => {
      seed(s => {
        s.routines = [routineWithEx(1)]
        s.week = { 1: 'r1', 2: 'r1', 5: 'r1' }
        s.workouts = [lift(jun(26), { routineId: 'r1' }), lift(jun(29), { routineId: 'r1' })]
      })
      await renderHome()
      const words = strip().map(day => day.getAttribute('aria-label').split(': ')[1])
      expect(words).toEqual(['Push done', 'Push missed', 'Rest day', 'Rest day', 'Push planned', 'Rest day', 'Rest day'])
    })
  })

  it('moves the today marker to the new day when the Profile changes', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      vi.setSystemTime(new Date(2026, 6, 1, 23, 59))
      await renderHome()
      expect(screen.getByRole('button', { current: 'date' }).getAttribute('aria-label')).toMatch(/Wednesday/)
      vi.setSystemTime(new Date(2026, 6, 2, 0, 1))
      patch(s => { s.displayName = 'Sam' })
      expect(screen.getByRole('button', { current: 'date' }).getAttribute('aria-label')).toMatch(/Thursday/)
    })
  })

  it('stops its timers when Home closes', async () => {
    await atWednesday(async () => {
      seed(s => { s.workouts = [lift('2026-01-01')] })
      await renderHome()
      expect(vi.getTimerCount()).toBeGreaterThan(0)
      act(() => { root.unmount() })
      expect(vi.getTimerCount()).toBe(0)
      root = createRoot(container)
    }, ['Date', 'setInterval', 'clearInterval'])
  })
})
