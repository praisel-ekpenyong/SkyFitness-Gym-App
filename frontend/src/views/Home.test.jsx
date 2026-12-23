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

describe('Home hero routine exercise count binding (05)', () => {
  it('renders "4 exercises" for a scheduled routine with 4 items', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(4)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta).toBeTruthy()
    expect(meta.textContent).toContain('4 exercises')
    expect(meta.textContent).not.toContain("Today's routine")
  })

  it('renders "1 exercise" singular for a routine with one item', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(1)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta.textContent).toContain('1 exercise')
    expect(meta.textContent).not.toMatch(/1 exercises/)
  })

  it('falls back to "Today\'s routine" when routine.ex is empty', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(0)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta.textContent).toContain("Today's routine")
    expect(meta.textContent).not.toMatch(/\d+ exercises?/)
  })

  it('opens a brand-new profile on the welcome instead of a rest day', async () => {
    seedProfile(s => {
      s.routines = []
      s.week = {}
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    expect(container.textContent).toContain('Start with a plan')
    expect(container.textContent).toContain('Load starter plan')
    expect(container.querySelector('.home-hero-meta')).toBeNull()
  })

  it('shows rest-day copy when no routine is scheduled', async () => {
    seedProfile(s => {
      s.routines = [routineWithEx(2)]
      s.week = {}
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta.textContent).toContain('Time to recover and rebuild')
    expect(meta.textContent).not.toMatch(/\d+ exercises?/)
    expect(meta.textContent).not.toContain("Today's routine")
  })

  it('does not throw when S.dayPlan is missing (defensive guard)', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(2)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.workouts = []
      s.active = null
      s.bodyweight = []
      delete s.dayPlan
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta.textContent).toContain('2 exercises')
  })

  it('respects dayPlan override to rest — hero shows rest copy even though week has a routine', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(3)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = { [today]: 'rest' }
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const meta = container.querySelector('.home-hero-meta')
    expect(meta.textContent).toContain('Time to recover and rebuild')
  })
})

describe('Home recovery map', () => {
  function setRecoveryProfile(start) {
    seedProfile(s => {
      s.routines = []
      s.week = {}
      s.dayPlan = {}
      s.active = null
      s.bodyweight = []
      s.workouts = [{
        id: 'w-bench',
        date: todayISO(),
        start,
        entries: [{
          id: '0025',
          sets: Array.from({ length: 6 }, () => ({ done: true, weight: 100, r: 5 })),
        }],
      }]
    })
  }

  it('renders the muscle recovery state from completed Workouts', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 6, 1, 12))
      seedProfile(s => {
        s.routines = []
        s.week = {}
        s.dayPlan = {}
        s.active = null
        s.bodyweight = []
        s.workouts = [{
          id: 'w-bench',
          date: todayISO(),
          start: Date.now(),
          entries: [{
            id: '0025',
            sets: Array.from({ length: 6 }, () => ({ done: true, weight: 100, r: 5 })),
          }],
        }]
      })

      await act(async () => { root.render(<Home />) })

      expect(container.textContent).toMatch(/Still recovering: .*Chest/)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refreshes the fatigue reading at the one-minute mark without changing the Profile', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      vi.setSystemTime(new Date(2026, 6, 1, 12))
      setRecoveryProfile(Date.now() - 73 * 60 * 60 * 1000 - 45 * 60 * 1000)
      const profile = useStore.getState().S
      const storedProfile = localStorage.getItem('gym_state_v1')

      await act(async () => { root.render(<Home />) })
      expect(container.textContent).toContain('Still recovering: Chest')

      await act(async () => { await vi.advanceTimersByTimeAsync(59_999) })
      expect(container.textContent).toContain('Still recovering: Chest')

      await act(async () => { await vi.advanceTimersByTimeAsync(1) })
      expect(container.textContent).toContain('Every muscle is recovered.')
      expect(useStore.getState().S).toBe(profile)
      expect(localStorage.getItem('gym_state_v1')).toBe(storedProfile)
    } finally {
      vi.useRealTimers()
    }
  })

  it('refreshes fatigue immediately when Home becomes visible again', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
    try {
      vi.setSystemTime(new Date(2026, 6, 1, 12))
      setRecoveryProfile(Date.now() - 73 * 60 * 60 * 1000 - 45 * 60 * 1000)
      const profile = useStore.getState().S
      const storedProfile = localStorage.getItem('gym_state_v1')
      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })

      await act(async () => { root.render(<Home />) })
      expect(container.textContent).toContain('Still recovering: Chest')

      vi.setSystemTime(Date.now() + 5 * 60 * 1000)
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(container.textContent).toContain('Still recovering: Chest')

      Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
      await act(async () => { document.dispatchEvent(new Event('visibilitychange')) })
      expect(container.textContent).toContain('Every muscle is recovered.')
      expect(useStore.getState().S).toBe(profile)
      expect(localStorage.getItem('gym_state_v1')).toBe(storedProfile)
    } finally {
      vi.useRealTimers()
    }
  })
})

describe('Home declarative weekly progress card (non-gamified)', () => {
  it('states the week, the total and the streak, with no streak freeze', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(3)
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id, [(wd + 2) % 7]: routine.id }
      s.dayPlan = {}
      s.workouts = [{ date: today, name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }] }]
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const card = screen.getByRole('button', { name: 'Weekly progress and calendar' })
    expect(card.textContent).toContain('1 of 2 workouts this week')
    expect(card.textContent).toContain('1 workout total')
    expect(card.textContent).toContain('View calendar')
    expect(card.textContent).toContain('1-week streak')
    expect(card.textContent.toLowerCase()).not.toContain('freeze')
  })

  it('shows the week streak as a plain line under the weekly count', async () => {
    const today = todayISO()
    const wd = weekdayFromISO(today)
    const routine = routineWithEx(3)
    const weeksAgo = n => {
      const d = new Date(today + 'T12:00:00')
      d.setDate(d.getDate() - 7 * n)
      return isoOf(d)
    }
    const workouts = [0, 1, 2, 3].map(n => ({
      id: `w-${n}`, date: weeksAgo(n), name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }],
    }))
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = {}
      s.workouts = workouts
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const card = screen.getByRole('button', { name: 'Weekly progress and calendar' })
    expect(card.querySelector('.wp-t').textContent).toBe('1 of 1 workouts this week')
    expect(card.querySelector('.wp-streak').textContent.trim()).toBe('4-week streak')
  })

  it('a re-render after the week ends shows the new week\'s streak, not last week\'s', async () => {
    vi.useFakeTimers({ toFake: ['Date'] })
    try {
      vi.setSystemTime(new Date(2026, 5, 28, 20))
      seedProfile(s => {
        s.workouts = [{ id: 'w1', date: '2026-06-15', name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }] }]
      })
      await act(async () => { root.render(<Home />) })
      expect(container.querySelector('.wp-streak').textContent.trim()).toBe('1-week streak')

      vi.setSystemTime(new Date(2026, 5, 29, 9))
      await act(async () => { container.querySelector('button[aria-label="Next week"]').click() })
      expect(container.querySelector('.wp-streak')).toBeNull()
    } finally {
      vi.useRealTimers()
    }
  })

  it('renders factual text when no routine is scheduled for the week', async () => {
    seedProfile(s => {
      s.routines = []
      s.week = {}
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })

    await act(async () => { root.render(<Home />) })

    const card = screen.getByRole('button', { name: 'Weekly progress and calendar' })
    expect(card.textContent).toContain('No workouts this week')
    expect(card.textContent).toContain('0 workouts total')
    expect(card.textContent.toLowerCase()).not.toContain('streak')
  })

  it('writes the weight delta as a signed figure with the U+2212 minus', async () => {
    seedProfile(s => {
      s.routines = []
      s.week = {}
      s.workouts = []
      s.active = null
      s.bodyweight = [{ date: '2026-11-01', weight: 83, t: 1 }, { date: '2026-11-07', weight: 82.8, t: 2 }]
    })

    await act(async () => { root.render(<Home />) })

    expect(container.querySelector('.bw-card .delta-pill').textContent).toBe('\u22120.2\u00a0kg')
  })
})

describe('Home header', () => {
  it('says the name once and keeps only the settings key', async () => {
    seedProfile(s => { s.displayName = 'Sam'; s.routines = []; s.workouts = []; s.active = null })

    await act(async () => { root.render(<Home />) })

    const hdr = container.querySelector('.home-hdr')
    expect(hdr.querySelector('h1').textContent).toBe('Hi Sam')
    expect(hdr.textContent.match(/Sam/g)).toHaveLength(1)
    expect(container.querySelector('.profile-pill')).toBeNull()
    expect(container.querySelector('button[aria-label="Edit name"]')).toBeNull()
    expect([...hdr.querySelectorAll('button')].map(b => b.getAttribute('aria-label'))).toEqual(['Settings'])
  })

  it('offers no name chip before a name is set either', async () => {
    seedProfile(s => { s.displayName = ''; s.routines = []; s.workouts = []; s.active = null })

    await act(async () => { root.render(<Home />) })

    expect(container.querySelector('.home-hdr h1').textContent).toBe('Hi there')
    expect(container.querySelector('button[aria-label="Set name"]')).toBeNull()
  })
})

describe('Home hero long Routine names', () => {
  async function heroFor(name) {
    const wd = weekdayFromISO(todayISO())
    const routine = { ...routineWithEx(3), name }
    seedProfile(s => {
      s.routines = [routine]
      s.week = { [wd]: routine.id }
      s.dayPlan = {}
      s.workouts = []
      s.active = null
      s.bodyweight = []
    })
    await act(async () => { root.render(<Home />) })
    const title = container.querySelector('.home-hero-title')
    const step = ['xxs', 'xs', 's'].find(c => title.classList.contains(c)) || 'poster'
    const stacked = [...container.querySelector('.home-hero-body').classList].filter(c => c.startsWith('name-stacked-')).map(c => c.slice('name-stacked-'.length))
    return { step, stacked, text: title.textContent }
  }

  it('keeps "Push Day" on the poster step beside the map', async () => {
    expect(await heroFor('Push Day')).toEqual({ step: 'poster', stacked: [], text: 'Push Day' })
  })

  it('steps a ten-letter word down to the 28px heading step before it would break', async () => {
    const fit = await heroFor('Hamstrings')
    expect(fit.step).toBe('xxs')
    expect(fit.stacked).not.toContain('phone')
  })

  it('moves the map below a word no step can fit beside it', async () => {
    expect(await heroFor('Upper Body Hypertrophy')).toEqual({ step: 's', stacked: ['phone', 'desktop'], text: 'Upper Body Hypertrophy' })
  })

  it('treats a hyphenated word as one word', async () => {
    expect(await heroFor('Posterior-chain Conditioning')).toMatchObject({ step: 'xs', stacked: ['phone', 'desktop'] })
  })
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
const SIX_IDS = [BENCH, '1001', '1002', '0003', '0009', '0013']
const plannedEx = ids => ids.map(id => ({ id, mode: 'reps', reps: 10, weight: 50, sets: 3 }))
const activeNow = (extra = {}) => ({ id: 'a1', date: todayISO(), name: 'Push', start: Date.now(), routineId: 'r1', bw: null, cur: 0, entries: [], ...extra })
const exerciseSection = () => screen.getByRole('heading', { name: "Today's exercises" }).parentElement
const jun = d => isoOf(new Date(2026, 5, d, 12))
const dayBeforeToday = () => isoOf(new Date(Date.now() - 86400000))

async function atWednesday(fn, toFake = ['Date']) {
  vi.useFakeTimers({ toFake })
  try {
    vi.setSystemTime(WED)
    await fn()
  } finally {
    vi.useRealTimers()
  }
}

describe('Home wiring to the rest of the app', () => {
  it('opens Settings from the header key', async () => {
    seed(s => { s.routines = [routineWithEx(1)] })
    await renderHome()
    await click(named('Settings'))
    expect(navigate).toHaveBeenCalledWith('/settings')
  })

  it('opens the Plan from "Build my own plan" on a new profile', async () => {
    await renderHome()
    await click(named('Build my own plan'))
    expect(navigate).toHaveBeenCalledWith('/plan')
  })

  it('opens the day sheet for today from "Edit schedule"', async () => {
    scheduleToday(routineWithEx(2))
    await renderHome()
    await click(named('Edit schedule'))
    expect(within(topSheet()).getByText(/Weekly plan:/)).toBeTruthy()
    expect(within(topSheet()).getByRole('heading').textContent).toBe(fmtDate(todayISO(), true))
  })

  it('offers "Pick a workout for today" on a rest day and opens the day sheet', async () => {
    seed(s => { s.routines = [routineWithEx(2)] })
    await renderHome()
    await click(named('Pick a workout for today'))
    expect(within(topSheet()).getByText(/Weekly plan:/)).toBeTruthy()
  })

  it('resumes the Active workout on the Workout screen', async () => {
    scheduleToday(routineWithEx(1), s => {
      s.active = activeNow({ entries: [{ id: BENCH, target: { sets: 1, reps: 1 }, sets: [{ weight: 0, r: 1, done: true }] }] })
    })
    await renderHome()
    expect(screen.getByText('1 set logged')).toBeTruthy()
    await click(named('Resume workout'))
    expect(navigate).toHaveBeenCalledWith('/workout')
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull()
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

  it('offers another session once today is trained and starts that Routine', async () => {
    scheduleToday(routineWithEx(2), s => {
      s.bodyweight = [{ date: todayISO(), weight: 80, t: 1 }]
      s.workouts = [lift(todayISO(), { routineId: 'r1' })]
    })
    await renderHome()
    expect(screen.queryByRole('button', { name: 'Start workout' })).toBeNull()
    await click(named('Start another session'))
    expect(useStore.getState().S.active.routineId).toBe('r1')
  })

  it('opens the calendar from the weekly progress card', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      await renderHome()
      await click(named('Weekly progress and calendar'))
      expect(openSheets()).toHaveLength(1)
      expect(within(topSheet()).getByText(WED.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }))).toBeTruthy()
    })
  })

  it('opens the weigh-in sheet from Log and the goal sheet from the goal key', async () => {
    seed(s => { s.routines = [routineWithEx(1)] })
    await renderHome()
    await click(named('Log'))
    expect(within(topSheet()).getByRole('button', { name: 'Save' })).toBeTruthy()
    act(() => { useUI.setState({ sheets: [] }) })
    await click(named('Set goal weight'))
    expect(within(topSheet()).getByRole('heading', { name: 'Goal weight' })).toBeTruthy()
  })
})

describe('Home today\'s exercises', () => {
  const six = () => ({ ...routineWithEx(0), ex: plannedEx(SIX_IDS) })
  const section = exerciseSection

  it('lists four, then "2 more" opens the Routine', async () => {
    scheduleToday(six())
    await renderHome()
    expect(within(section()).getAllByRole('button')).toHaveLength(5)
    await click(within(section()).getByRole('button', { name: '2 more' }))
    expect(navigate).toHaveBeenCalledWith('/plan/r/r1')
  })

  it('shows exactly four with no "more" key, and one more says "1 more"', async () => {
    scheduleToday({ ...six(), ex: six().ex.slice(0, 4) })
    await renderHome()
    expect(within(section()).getAllByRole('button')).toHaveLength(4)
    expect(within(section()).queryByText(/more/)).toBeNull()
    act(() => { root.unmount() })
    root = createRoot(container)
    scheduleToday({ ...six(), ex: six().ex.slice(0, 5) })
    await renderHome()
    expect(within(section()).getByRole('button', { name: '1 more' })).toBeTruthy()
  })

  it('lists no exercises once the day is trained or a workout is active', async () => {
    scheduleToday(six(), s => { s.workouts = [lift(todayISO())] })
    await renderHome()
    expect(screen.queryByRole('heading', { name: "Today's exercises" })).toBeNull()
  })

  it('lists no exercises on an empty Routine', async () => {
    scheduleToday(routineWithEx(0))
    await renderHome()
    expect(screen.queryByRole('heading', { name: "Today's exercises" })).toBeNull()
  })

  it('opens the exercise from a tap, Enter or Space, and not from another key', async () => {
    scheduleToday(six())
    await renderHome()
    const row = () => within(section()).getAllByRole('button')[0]
    const reset = () => act(() => { useUI.setState({ sheets: [] }) })

    expect(fireEvent.keyDown(row(), { key: 'a' })).toBe(true)
    expect(openSheets()).toHaveLength(0)
    for (const key of ['Enter', ' ']) {
      let accepted
      await act(async () => { accepted = fireEvent.keyDown(row(), { key }) })
      expect(accepted, 'the page must not also scroll on Space').toBe(false)
      expect(openSheets()).toHaveLength(1)
      reset()
    }
    await click(row())
    expect(openSheets()).toHaveLength(1)
  })
})

describe('Home week strip and progress', () => {
  const strip = () => screen.getAllByRole('button').filter(b => /^(Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day /.test(b.getAttribute('aria-label') ?? ''))

  it('steps through weeks, labels them and returns with "Today"', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      await renderHome()
      expect(screen.getByText('This week')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
      expect(strip().map(b => b.getAttribute('aria-label'))[0]).toMatch(/Monday.*29/)

      await click(named('Previous week'))
      expect(screen.getByText(/22 Jun – 28 Jun|Jun 22 – Jun 28/)).toBeTruthy()
      expect(strip()).toHaveLength(7)
      expect(strip()[0].getAttribute('aria-label')).toMatch(/Monday.*22/)

      await click(named('Next week'))
      await click(named('Next week'))
      expect(screen.getByText(/6 Jul – 12 Jul|Jul 6 – Jul 12/)).toBeTruthy()

      await click(named('Today'))
      expect(screen.getByText('This week')).toBeTruthy()
      expect(screen.queryByRole('button', { name: 'Today' })).toBeNull()
    })
  })

  it('opens the day sheet for the tapped day', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      await renderHome()
      await click(strip()[0])
      expect(within(topSheet()).getByRole('heading').textContent).toBe(fmtDate(jun(29), true))
    })
  })

  it('counts this week: none, one, several', async () => {
    await atWednesday(async () => {
      seed(() => {})
      await renderHome()
      expect(screen.getByText('No workouts this week')).toBeTruthy()
      patch(s => { s.workouts = [lift(jun(29))] })
      expect(screen.getByText('1 workout this week')).toBeTruthy()
      patch(s => { s.workouts = [lift(jun(29)), lift(jun(30))] })
      expect(screen.getByText('2 workouts this week')).toBeTruthy()
    })
  })

  it('counts a past week without saying "this week"', async () => {
    await atWednesday(async () => {
      seed(() => {})
      await renderHome()
      await click(named('Previous week'))
      expect(screen.getByText('No workouts')).toBeTruthy()
      patch(s => { s.workouts = [lift(jun(23))] })
      expect(screen.getByText('1 workout')).toBeTruthy()
      patch(s => { s.workouts = [lift(jun(23)), lift(jun(24))] })
      expect(screen.getByText('2 workouts')).toBeTruthy()
    })
  })

  it('counts planned workouts for this and a past week', async () => {
    await atWednesday(async () => {
      seed(s => {
        s.routines = [routineWithEx(1)]
        s.week = { 1: 'r1', 3: 'r1', 5: 'r1' }
        s.workouts = [lift(jun(29))]
      })
      await renderHome()
      expect(screen.getByText('1 of 3 workouts this week')).toBeTruthy()
      await click(named('Previous week'))
      expect(screen.getByText('0 of 3 workouts')).toBeTruthy()
    })
  })
})

describe('Home hero notes', () => {
  it('shows the Routine muscles, at most three', async () => {
    scheduleToday({ ...routineWithEx(0), ex: plannedEx(SIX_IDS) })
    await renderHome()
    expect(screen.getByText(/^[A-Za-z ]+ · [A-Za-z ]+ · [A-Za-z ]+$/)).toBeTruthy()
    expect(screen.queryByText(/^[A-Za-z ]+( · [A-Za-z ]+){3,}$/)).toBeNull()
  })

  it('shows the last time for a scheduled Routine and no summary yet', async () => {
    await atWednesday(async () => {
      scheduleToday(routineWithEx(2), s => { s.workouts = [lift(dayBeforeToday(), { routineId: 'r1' })] })
      await renderHome()
      expect(screen.getByText(/Last time/)).toBeTruthy()
      expect(screen.queryByText(/ sets · /)).toBeNull()
    })
  })

  it('shows today\'s summary instead of the last time once trained', async () => {
    await atWednesday(async () => {
      scheduleToday(routineWithEx(2), s => { s.workouts = [lift(dayBeforeToday(), { routineId: 'r1' }), lift(todayISO(), { routineId: 'r1' })] })
      await renderHome()
      expect(screen.getByText(/1 set · /)).toBeTruthy()
      expect(screen.queryByText(/Last time/)).toBeNull()
    })
  })

  it('shows no summary or last time while a workout is active', async () => {
    scheduleToday(routineWithEx(1), s => {
      s.workouts = [lift(todayISO(), { routineId: 'r1' })]
      s.active = activeNow()
    })
    await renderHome()
    expect(screen.queryByText(/ sets · /)).toBeNull()
    expect(screen.queryByText(/Last time/)).toBeNull()
  })

  it('badges a day rescheduled by override instead of a scheduled one', async () => {
    await atWednesday(async () => {
      const other = { ...routineWithEx(0), id: 'r2', name: 'Legs' }
      scheduleToday(routineWithEx(2), s => { s.routines = [s.routines[0], other]; s.dayPlan = { [todayISO()]: 'r2' } })
      await renderHome()
      expect(screen.getByRole('heading', { name: 'Legs' })).toBeTruthy()
      expect(screen.getByText('Rescheduled today')).toBeTruthy()
      expect(screen.queryByText('Scheduled today')).toBeNull()
    })
  })

  it('shows the recovery map on a rest day only once there are Workouts', async () => {
    seed(s => { s.routines = [routineWithEx(1)] })
    await renderHome()
    expect(screen.queryByText('Every muscle is recovered.')).toBeNull()
    patch(s => { s.workouts = [lift('2026-01-01')] })
    expect(screen.getByText('Every muscle is recovered.')).toBeTruthy()
  })

  it('lists at most three recovering muscles', async () => {
    await atWednesday(async () => {
      const sets = Array.from({ length: 6 }, () => ({ done: true, weight: 100, r: 5 }))
      seed(s => { s.workouts = [{ id: 'w', date: todayISO(), start: Date.now(), entries: SIX_IDS.map(id => ({ id, sets })) }] })
      await renderHome()
      const note = screen.getByText(/Still recovering: /)
      expect(note.textContent.replace('Still recovering: ', '').split(' · ')).toHaveLength(3)
    })
  })

  it('stops its refresh timers when Home closes', async () => {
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

describe('Home header name and body weight', () => {
  it('trims the name and treats a blank one as none', async () => {
    seed(s => { s.displayName = '  Sam  ' })
    await renderHome()
    expect(screen.getByRole('heading', { name: 'Hi Sam' })).toBeTruthy()
    patch(s => { s.displayName = '   ' })
    expect(screen.getByRole('heading', { name: 'Hi there' })).toBeTruthy()
  })

  it('shows the latest weigh-in with its weekday date', async () => {
    seed(s => { s.bodyweight = [{ date: '2026-06-20', weight: 80, t: 1 }] })
    await renderHome()
    expect(screen.getByText(fmtDate('2026-06-20', true))).toBeTruthy()
  })

  it('shows the distance to the goal weight', async () => {
    seed(s => { s.unit = 'kg'; s.targetW = 75; s.bodyweight = [{ date: '2026-06-20', weight: 80, t: 1 }] })
    await renderHome()
    expect(screen.getByRole('button', { name: 'Goal weight: 75 kg' })).toBeTruthy()
    expect(screen.getByText(/Goal 75 kg · 5 kg to lose/)).toBeTruthy()
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: 85 }) })
    expect(screen.getByText(/Goal 85 kg · 5 kg to gain/)).toBeTruthy()
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: 80.04 }) })
    expect(screen.getByText(/reached!/)).toBeTruthy()
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: 80.06 }) })
    expect(screen.getByText(/to gain/)).toBeTruthy()
  })

  it('charts at most the last thirty weigh-ins', async () => {
    seed(s => {
      s.unit = 'kg'
      s.bodyweight = Array.from({ length: 35 }, (_, i) => ({ date: isoOf(new Date(2026, 0, 1 + i, 12)), weight: 70 + i, t: i + 1 }))
    })
    await renderHome()
    expect(screen.getByRole('img', { name: /Chart of 30 readings, latest 104/ })).toBeTruthy()
  })

  it('shows no goal line without a goal', async () => {
    seed(s => { s.targetW = null; s.bodyweight = [{ date: '2026-06-20', weight: 80, t: 1 }] })
    await renderHome()
    expect(screen.queryByText(/Goal .* · /)).toBeNull()
  })
})

describe('Home hero badge and title', () => {
  const withSummary = extra => lift(todayISO(), { start: WED.getTime() - 3600000, end: WED.getTime() - 600000, ...extra })

  it('badges a scheduled day, without the other badges', async () => {
    scheduleToday(routineWithEx(2))
    await renderHome()
    expect(screen.getByText('Scheduled today')).toBeTruthy()
    for (const other of ['In progress', 'Completed today', 'Rest day', 'Rescheduled today']) expect(screen.queryByText(other)).toBeNull()
  })

  it('badges a trained day as completed', async () => {
    await atWednesday(async () => {
      scheduleToday(routineWithEx(2))
      patch(s => { s.workouts = [withSummary({ routineId: 'r1' })] })
      await renderHome()
      expect(screen.getByText('Completed today')).toBeTruthy()
      expect(screen.queryByText('Scheduled today')).toBeNull()
    })
  })

  it('titles an Active workout with its own name and badges it in progress', async () => {
    scheduleToday(routineWithEx(2))
    patch(s => { s.active = activeNow({ name: 'Arms' }) })
    await renderHome()
    expect(screen.getByText('In progress')).toBeTruthy()
    expect(screen.getByRole('heading', { name: 'Arms' })).toBeTruthy()
    expect(screen.queryByText('Scheduled today')).toBeNull()
    expect(screen.queryByRole('heading', { name: "Today's exercises" })).toBeNull()
  })

  it.each([
    ['the scheduled Routine', 'r1'],
    ['another Routine', 'other'],
  ])('shows no last time while a workout from %s is active on an untrained day', async (_, routineId) => {
    await atWednesday(async () => {
      scheduleToday(routineWithEx(2))
      patch(s => {
        s.workouts = [lift(dayBeforeToday(), { routineId: 'r1' })]
        s.active = activeNow({ routineId })
      })
      await renderHome()
      expect(screen.queryByText(/Last time/)).toBeNull()
    })
  })

  it('shows no last time for a Routine never trained', async () => {
    scheduleToday(routineWithEx(2))
    patch(s => { s.workouts = [lift(dayBeforeToday(), { routineId: 'other' })] })
    await renderHome()
    expect(screen.queryByText(/Last time/)).toBeNull()
  })

  it('sums up a Workout trained on a rest day under the rest badge', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)]; s.workouts = [withSummary()] })
      await renderHome()
      expect(screen.getAllByText('Rest day')).toHaveLength(2)
      expect(screen.getByText('50 min · 1 set · 300 kg')).toBeTruthy()
      expect(screen.queryByText('Completed today')).toBeNull()
      expect(screen.getByRole('button', { name: 'Pick a workout for today' })).toBeTruthy()
    })
  })
})

describe('Home body weight states', () => {
  it('invites a first weigh-in, with an unset goal and no chart', async () => {
    seed(() => {})
    await renderHome()
    expect(screen.getByText(/^No entries yet/)).toBeTruthy()
    expect(named('Set goal weight').textContent).toBe('Goal')
    expect(screen.queryByRole('img', { name: /Chart of/ })).toBeNull()
  })

  it('shows no change figure for one weigh-in or an unchanged weight', async () => {
    seed(s => { s.unit = 'kg'; s.bodyweight = [{ date: '2026-06-20', weight: 80, t: 1 }] })
    await renderHome()
    expect(screen.queryByText(/^[+\u2212]?[\d.]+ kg$/)).toBeNull()
    patch(s => { s.bodyweight = [{ date: '2026-06-19', weight: 80, t: 1 }, { date: '2026-06-20', weight: 80, t: 2 }] })
    expect(screen.queryByText(/^[+\u2212]?[\d.]+ kg$/)).toBeNull()
    patch(s => { s.bodyweight = [{ date: '2026-06-19', weight: 80, t: 1 }, { date: '2026-06-20', weight: 81, t: 2 }] })
    expect(screen.getByText('+1 kg')).toBeTruthy()
  })
})

describe('Home week strip past midnight', () => {
  it('moves the today marker to the new day when the Profile changes', async () => {
    await atWednesday(async () => {
      seed(s => { s.routines = [routineWithEx(1)] })
      vi.setSystemTime(new Date(2026, 6, 1, 23, 59))
      await renderHome()
      expect(screen.getByRole('button', { current: 'date' }).textContent).toBe('We1')
      vi.setSystemTime(new Date(2026, 6, 2, 0, 1))
      patch(s => { s.displayName = 'Sam' })
      expect(screen.getByRole('button', { current: 'date' }).textContent).toBe('Th2')
    })
  })
})
