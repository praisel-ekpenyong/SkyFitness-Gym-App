// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'
import { Calendar } from './sheets/history.tsx'
import { useStore } from './store/useStore.ts'
import { seedProfile } from './test/seed-profile.js'
import { DEF } from './lib/profile/index.ts'
import { useUI } from './store/useUI.ts'
import { MONTHS_LONG } from './lib/dates.ts'

const NOW = new Date(2026, 6, 1, 12)
const trained = d => ({ id: `w-${d}`, date: d, name: 'Push', entries: [{ id: 'lift', sets: [{ done: true, weight: 60, r: 5 }] }] })
const HISTORY = ['2026-05-11', '2026-05-18', '2026-05-25', '2026-06-01', '2026-06-15'].map(trained)

let container
let root

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.useRealTimers()
})

const render = async (start, workouts = HISTORY, extra = {}) => {
  seedProfile(s => { s.workouts = workouts; Object.assign(s, extra) })
  await act(async () => { root.render(<Calendar start={start} close={() => {}} />) })
}
const marks = () => within(container).getAllByRole('button', { name: /^Week of / })
const mark = label => marks().find(b => b.getAttribute('aria-label') === label)
const explanation = () => container.querySelector('.cal-explain')?.textContent ?? ''
const streakLine = name => within(container).getByText(name).parentElement.textContent
const tap = async label => { await act(async () => { mark(label).click() }) }

describe('Calendar month line', () => {
  it('shows a dash when no workout of the month has a known duration', async () => {
    await render('2026-06-01', [trained('2026-06-01')])
    expect(within(container).getByText(/^1 workout, —, 300\skg$/)).toBeTruthy()
  })

  it('shows the time when one is known', async () => {
    await render('2026-06-01', [{ ...trained('2026-06-01'), start: 0, end: 40 * 60000 }, trained('2026-06-02')])
    expect(within(container).getByText(/^2 workouts, 40 min, 600\skg$/)).toBeTruthy()
  })
})

describe('Calendar day marks', () => {
  const push = { id: 'r-push', name: 'Push', icon: 'barbell', ex: [] }
  const plan = { routines: [push], week: { 3: push.id } }
  const day = name => within(container).getByRole('button', { name })
  const did = date => ({ ...trained(date), routineId: push.id })

  it('marks trained, planned and rescheduled days', async () => {
    await render('2026-07-01', [did('2026-07-01')], { ...plan, dayPlan: { '2026-07-10': push.id } })
    for (const name of ['1 Trained', '2', '8 Planned', '10 Rescheduled']) expect(day(name)).toBeTruthy()
  })

  it('leaves a day whose routine was done earlier that week unmarked, also when that was last month', async () => {
    await render('2026-07-01', [did('2026-06-29')], plan)
    expect(day('1')).toBeTruthy()
  })

  it('leaves such a day unmarked in a past week too', async () => {
    await render('2026-06-01', [did('2026-06-15'), did('2026-06-29')], plan)
    expect(day('17')).toBeTruthy()
    expect(day('24 Planned')).toBeTruthy()
  })

  it('opens a workout of warm-ups only, and counts it in the month line', async () => {
    const warmup = { ...trained('2026-06-10'), entries: [{ id: 'lift', sets: [{ done: true, phase: 'warmup', weight: 20, r: 10 }] }] }
    await render('2026-06-01', [warmup])
    expect(within(container).getByText(/^1 workout,/)).toBeTruthy()
    await act(async () => { day('10').click() })
    await act(async () => { root.render(useUI.getState().sheets.at(-1).render(() => {})) })
    expect(within(container).getByRole('heading', { level: 1 }).textContent).toBe('Push')
  })
})

describe('Calendar week marks', () => {
  it('a mark sits at the end of each week row, labelled by week and state', async () => {
    await render('2026-06-01')
    expect(marks().map(b => b.getAttribute('aria-label'))).toEqual([
      'Week of 1 Jun: counted',
      'Week of 8 Jun: broke',
      'Week of 15 Jun: counted',
      'Week of 22 Jun: broke',
      'Week of 29 Jun: open',
    ])
  })

  it('shows no marks before the first counted week', async () => {
    await render('2026-05-01')
    expect(marks().map(b => b.getAttribute('aria-label'))).toEqual([
      'Week of 11 May: counted',
      'Week of 18 May: counted',
      'Week of 25 May: counted',
    ])
  })

  it('a week with no workout and nothing left to break is labelled missed', async () => {
    await render('2026-06-01', [trained('2026-05-11')])
    expect(marks().map(b => b.getAttribute('aria-label'))).toEqual([
      'Week of 1 Jun: missed',
      'Week of 8 Jun: missed',
      'Week of 15 Jun: missed',
      'Week of 22 Jun: missed',
      'Week of 29 Jun: open',
    ])
  })

  it('tapping a mark selects that week and explains it', async () => {
    await render('2026-06-01')
    expect(explanation()).toBe('')
    await tap('Week of 1 Jun: counted')
    expect(explanation()).toBe('You trained, so this week counts. Streak: 4.')
    expect(mark('Week of 1 Jun: counted').getAttribute('aria-pressed')).toBe('true')
    await tap('Week of 15 Jun: counted')
    expect(explanation()).toBe('You trained, so this week counts. Streak: 1.')
  })

  it('explains a broken week and an open week', async () => {
    await render('2026-06-01')
    await tap('Week of 8 Jun: broke')
    expect(explanation()).toBe('No workout, so the streak started over.')
    await tap('Week of 29 Jun: open')
    expect(explanation()).toBe('Still open. One workout and it counts.')
  })

  it('an old Profile\'s stored streakRule changes no mark', async () => {
    await render('2026-06-01', HISTORY, { streakRule: 'generous' })
    expect(mark('Week of 8 Jun: broke')).toBeTruthy()
    await tap('Week of 8 Jun: broke')
    expect(explanation()).toBe('No workout, so the streak started over.')
  })

  it('changing month clears the selected week and its explanation', async () => {
    await render('2026-06-01')
    await tap('Week of 15 Jun: counted')
    expect(explanation()).toBe('You trained, so this week counts. Streak: 1.')
    const nav = label => act(async () => { container.querySelector(`button[aria-label="${label}"]`).click() })
    await nav('Previous month')
    expect(explanation()).toBe('')
    expect(within(container).queryByRole('button', { name: /^Week of /, pressed: true })).toBeNull()
    await nav('Next month')
    expect(explanation()).toBe('')
    expect(mark('Week of 15 Jun: counted').getAttribute('aria-pressed')).toBe('false')
  })
})

describe('Calendar month from a day-only start', () => {
  it('opens on the current month when no day is named', async () => {
    await render(undefined)
    expect([...container.querySelectorAll('h3')].map(h => h.textContent)).toContain(`${MONTHS_LONG[6]} 2026`)
  })

  it('opens the month named by the key west of UTC', async () => {
    const originalTz = process.env.TZ
    process.env.TZ = 'America/New_York'
    try {
      await render('2026-06-01')
      expect(within(container).getByRole('heading', { level: 3 }).textContent).toBe(`${MONTHS_LONG[5]} 2026`)
    } finally {
      if (originalTz === undefined) delete process.env.TZ
      else process.env.TZ = originalTz
    }
  })
})

describe('Calendar streak header', () => {
  it('shows the current and best weeks in a row', async () => {
    await render('2026-06-01')
    expect(streakLine('Streak')).toBe('Streak0 weeks')
    expect(streakLine('Best streak')).toBe('Best streak4 weeks')
  })

  it('an open current week that is counted adds to the current streak', async () => {
    await render('2026-06-01', [...HISTORY, trained('2026-06-29')])
    expect(streakLine('Streak')).toBe('Streak1 week')
    expect(streakLine('Best streak')).toBe('Best streak4 weeks')
  })
})
