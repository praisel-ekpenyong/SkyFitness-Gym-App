// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Plan from './Plan.tsx'
import Routines from './Routines.tsx'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'
import { DEF } from '../lib/profile/index.ts'
import { DAYN, todayISO } from '../lib/dates.ts'
import { fireEvent, screen, within } from '@testing-library/react'

const mocks = vi.hoisted(() => ({
  nav: vi.fn(),
}))

vi.mock('react-router-dom', () => ({ useNavigate: () => mocks.nav }))

let container
let root

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(WEDNESDAY)
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  mocks.nav.mockReset()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  vi.useRealTimers()
})

const entry = { id: '0025', sets: 3, reps: 8, weight: 60 }
const routine = (id, name, ex = [entry]) => ({ id, name, icon: 'barbell', ex })
const WEDNESDAY = new Date(2026, 11, 23, 12)
const today = WEDNESDAY.getDay()
const other = 5
const show = async (page = <Plan />) => { await act(async () => { root.render(<>{page}<Modals /></>) }) }
const lines = () => [...container.querySelectorAll('.lines .line:not(.off)')]
const rowFor = d => within(container).getByRole('button', { name: new RegExp('^' + DAYN[d]) })
const seed = () => seedProfile(s => {
  s.routines = [routine('push', 'Push Day'), routine('pull', 'Pull Day', [entry, entry])]
  s.week = { [today]: 'push', [other]: 'pull' }
})

describe('Plan week schedule', () => {
  it('labels each planned day with its routine and counts its exercises, not the first routine', async () => {
    seed()
    await show()
    expect(lines()).toHaveLength(2)
    expect(rowFor(other).textContent).toContain('Pull Day')
    expect(rowFor(other).textContent).toContain('2 exercises')
    expect(rowFor(other).getAttribute('aria-current')).toBeNull()
  })

  it('marks today in words, not only in colour', async () => {
    seed()
    await show()
    expect(rowFor(today).textContent).toContain('Today')
    expect(rowFor(today).getAttribute('aria-current')).toBe('date')
    expect(lines().filter(r => r.textContent.includes('Today'))).toHaveLength(1)
  })

  it('counts the workouts done this week and opens a finished one', async () => {
    seedProfile(s => {
      s.routines = [routine('push', 'Push Day'), routine('pull', 'Pull Day')]
      s.week = { [today]: 'push', [other]: 'pull' }
      s.workouts = [{ id: 'w', date: todayISO(), start: 1, end: 2, bw: null, routineId: 'push', name: 'Push Day', entries: [{ id: '0025', target: { reps: 8 }, sets: [{ weight: 60, r: 8, done: true }] }] }]
    })
    await show()
    expect(container.textContent).toContain('1 of 2 workouts done')
    expect(within(rowFor(today)).getByLabelText('Done')).toBeTruthy()
    fireEvent.click(rowFor(today))
    expect(within(screen.getByRole('dialog')).getByRole('heading', { name: 'Push Day' })).toBeTruthy()
  })

  it('changes only the date tapped, and leaves every other week alone', async () => {
    seed()
    await show()
    fireEvent.click(rowFor(other))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: /^Push Day/ }))
    const { week, dayPlan } = useStore.getState().S
    expect(week).toEqual({ [today]: 'push', [other]: 'pull' })
    expect(Object.values(dayPlan)).toEqual(['push'])
    expect(rowFor(other).textContent).toContain('Push Dayinstead of Pull Day')
  })

  it('opens the exercises of a day and says where to come back to', async () => {
    window.location.hash = '#/plan'
    setNav(mocks.nav)
    seed()
    await show()
    fireEvent.click(rowFor(other))
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'See exercises' }))
    await act(async () => { await new Promise(r => setTimeout(r, 600)) })
    expect(mocks.nav).toHaveBeenCalledWith('/plan/r/pull', { state: { from: '/plan' } })
  })

  it('names the rest days on one line, which opens the whole week', async () => {
    seed()
    await show()
    const rest = within(container).getByRole('button', { name: /^Rest .*Edit week schedule$/ })
    for (const d of [0, 1, 2, 3, 4, 5, 6]) expect(rest.textContent.includes(DAYN[d].slice(0, 3))).toBe(d !== today && d !== other)
    fireEvent.click(rest)
    expect(screen.getByRole('dialog').textContent).toContain('Week schedule')
  })
})

describe('Plan on a Wednesday', () => {
  const entries = [{ id: '0025', target: { reps: 8 }, sets: [{ weight: 60, r: 8, done: true }] }]
  const did = (date, routineId, name) => ({ id: 'w' + date + routineId, date, start: 1, end: 2, bw: null, routineId, name, entries })
  const before = did('2026-02-09', 'push', 'Push Day')
  const wednesday = mutate => seedProfile(s => {
    s.routines = [routine('push', 'Push Day'), routine('pull', 'Pull Day')]
    s.week = { 1: 'push', 5: 'pull' }
    s.workouts = [before]
    mutate(s)
  })
  beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 18, 12) }) })
  afterEach(() => { vi.useRealTimers() })

  it('says Missed on a missed day, and Today among the rest days', async () => {
    wednesday(() => {})
    await show()
    expect(rowFor(1).textContent).toContain('Missed')
    expect(within(container).getByRole('button', { name: /^Rest/ }).textContent).toBe('RestTue, Today, Thu, Sat, SunEdit week schedule')
  })

  it('shows a late workout once, and an extra one apart from the target', async () => {
    wednesday(s => { s.workouts = [before, did('2026-02-17', 'push', 'Push Day'), did('2026-02-18', null, 'Freestyle')] })
    await show()
    expect(container.textContent).toContain('1 of 2 workouts done, plus 1 extra')
    expect(lines().map(l => l.textContent)).toEqual(['TuePush Day', 'WedFreestyle', 'FriPull Day1 exercise'])
  })

  it('shows this week’s workouts with no Routines, above the starter plans', async () => {
    wednesday(s => { s.routines = []; s.week = {}; s.workouts = [did('2026-02-17', null, 'Freestyle')] })
    await show()
    expect(container.textContent).toContain('1 workout done')
    expect(lines()).toHaveLength(1)
    expect(within(container).queryByRole('button', { name: /Edit week schedule/ })).toBeNull()
    expect(within(container).getByRole('button', { name: 'Load starter plan' })).toBeTruthy()
  })
})

describe('Plan with no Routines', () => {
  it('shows the starter card in place of the week', async () => {
    seedProfile(s => { s.routines = []; s.week = {} })
    await show()
    expect(lines()).toHaveLength(0)
    expect(within(container).queryByRole('heading', { name: 'This week' })).toBeNull()
    expect(within(container).getByRole('button', { name: 'Load starter plan' })).toBeTruthy()
    fireEvent.click(within(container).getByRole('button', { name: 'Build my own plan' }))
    expect(mocks.nav).toHaveBeenCalledWith('/plan/routines')
  })

  it('shows the week once a Routine exists, though no day has one', async () => {
    seedProfile(s => { s.routines = [routine('push', 'Push Day', [])] })
    await show()
    expect(within(container).getByRole('heading', { name: 'This week' })).toBeTruthy()
    expect(within(container).getByText('Nothing planned yet')).toBeTruthy()
    expect(within(container).queryByRole('button', { name: 'Build my own plan' })).toBeNull()
  })
})

describe('Routines', () => {
  it('lists every routine by its whole name, and opens the one tapped', async () => {
    seedProfile(s => { s.routines = [routine('push', 'Supercompensation Block'), routine('pull', 'Pull Day', [entry, entry])] })
    await show(<Routines />)
    expect(within(container).getByText('2 routines')).toBeTruthy()
    expect(within(container).getByRole('button', { name: 'Supercompensation Block, 1 exercise' })).toBeTruthy()
    fireEvent.click(within(container).getByRole('button', { name: 'Pull Day, 2 exercises' }))
    expect(mocks.nav).toHaveBeenCalledWith('/plan/r/pull')
  })

  it('New routine creates one and opens it', async () => {
    seedProfile(s => { s.routines = [routine('push', 'Push Day')] })
    await show(<Routines />)
    fireEvent.click(within(container).getByRole('button', { name: 'New routine' }))
    const { routines } = useStore.getState().S
    expect(routines).toHaveLength(2)
    expect(mocks.nav).toHaveBeenCalledWith('/plan/r/' + routines[1].id)
  })
})
