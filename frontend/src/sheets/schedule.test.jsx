// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.ts'
import { DEF } from '../lib/profile/index.ts'
import { dayAssignSheet, dayOverrideSheet } from './schedule.tsx'

let container
let root

const screen = () => within(container)
const ISO = '2026-02-16'
const rowOf = text => within(screen().getByRole('dialog')).getByRole('button', { name: new RegExp('^' + text) })
const iconsIn = text => rowOf(text).querySelectorAll('svg').length

const seed = mutate => seedProfile(s => {
  s.routines = [
    { id: 'r-push', name: 'Push Day', icon: 'barbell', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] },
    { id: 'r-pull', name: 'Pull Day', icon: 'pullup', ex: [{ id: '0001', sets: 3, reps: 8 }, { id: '0002', sets: 3, reps: 8 }] },
  ]
  s.week = { 1: 'r-push' }
  s.dayPlan = {}
  if (mutate) mutate(s)
})

const openOverride = async () => {
  if (!vi.isFakeTimers()) vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 15, 12) })
  await act(async () => { root.render(<Modals />) })
  await act(async () => { dayOverrideSheet(ISO) })
}

const openAssign = async () => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { dayAssignSheet(1) })
}

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  vi.useRealTimers()
  vi.restoreAllMocks()
})

const chosenRows = () => within(screen().getByRole('dialog')).getAllByRole('button', { pressed: true })

describe('a day with no routines yet', () => {
  it('offers a plan instead of a rest day', async () => {
    await openOverride()
    const names = within(screen().getByRole('dialog')).getAllByRole('button').map(b => b.textContent)
    expect(names.some(name => name.startsWith('Load starter plan'))).toBe(true)
    expect(names).toContain('Build my own plan')
    expect(screen().queryByRole('button', { name: /^Rest/ })).toBeNull()
  })
})

describe('the row in force', () => {
  it('is the one row marked chosen, for one date and for the weekday', async () => {
    seed()
    await openOverride()
    expect(chosenRows()).toEqual([rowOf('Push Day')])
    expect(within(rowOf('Push Day')).getByLabelText('Chosen')).toBeTruthy()

    await act(async () => { useUI.setState({ sheets: [] }) })
    await act(async () => { dayAssignSheet(2) })
    expect(chosenRows()).toEqual([rowOf('Rest day')])
  })
})

describe('DayOverride sheet', () => {
  it('shows the weekly routine unchecked-by-change, checks its row, and offers no way back', async () => {
    seed()
    await openOverride()

    expect(screen().getByRole('heading', { name: 'Mon 16 Feb' })).toBeTruthy()
    expect(container.textContent).toContain('Week schedule: Push Day')
    expect(container.textContent).toContain('Sick, missed a day or want a different workout? Pick what to train instead.')
    expect(container.textContent).not.toContain('changed for this day')
    expect(rowOf('Push Day').textContent).toContain('1 exercise')
    expect(iconsIn('Push Day')).toBe(2)
    expect(iconsIn('Pull Day')).toBe(1)
    expect(iconsIn('Rest / skip this day')).toBe(1)
    expect(screen().queryByText('Back to week schedule')).toBeNull()
  })

  it('marks a day changed by an override, checks the override row and offers the way back', async () => {
    seed(s => { s.dayPlan = { [ISO]: 'r-pull' } })
    await openOverride()

    expect(container.textContent).toContain('Week schedule: Push Day · changed for this day')
    expect(iconsIn('Pull Day')).toBe(2)
    expect(iconsIn('Push Day')).toBe(1)
    expect(screen().getByText('Back to week schedule')).toBeTruthy()
  })

  it('checks the Rest row when the day is overridden to rest', async () => {
    seed(s => { s.dayPlan = { [ISO]: 'rest' } })
    await openOverride()

    expect(container.textContent).toContain('changed for this day')
    expect(iconsIn('Rest / skip this day')).toBe(2)
    expect(iconsIn('Push Day')).toBe(1)
  })

  it('names Rest as the weekly plan when no routine is scheduled that weekday', async () => {
    seed(s => { s.week = {} })
    await openOverride()

    expect(container.textContent).toContain('Week schedule: Rest')
    expect(iconsIn('Rest / skip this day')).toBe(2)
    expect(screen().queryByText('Back to week schedule')).toBeNull()
  })

  it('picking another routine overrides the day, closes and toasts its name', async () => {
    seed()
    await openOverride()
    fireEvent.click(rowOf('Pull Day'))

    expect(useStore.getState().S.dayPlan).toEqual({ [ISO]: 'r-pull' })
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Pull Day planned for 16 Feb')
  })

  it('picking Rest overrides the day to rest, closes and toasts', async () => {
    seed()
    await openOverride()
    fireEvent.click(rowOf('Rest / skip this day'))

    expect(useStore.getState().S.dayPlan).toEqual({ [ISO]: 'rest' })
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('16 Feb set to rest')
  })

  it('going Back to week schedule clears the override, closes and toasts', async () => {
    seed(s => { s.dayPlan = { [ISO]: 'r-pull' } })
    await openOverride()
    fireEvent.click(rowOf('Back to week schedule'))

    expect(useStore.getState().S.dayPlan).toEqual({})
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Back to week schedule')
  })
})

describe('a missed day', () => {
  const did = (date, routineId) => ({ id: 'w' + date, date, start: 1, end: 2, bw: null, routineId, name: 'Done', entries: [{ id: '0025', target: { reps: 8 }, sets: [{ weight: 60, r: 8, done: true }] }] })
  const missMonday = async mutate => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 18, 12) })
    seed(s => { s.workouts = [did('2026-02-09', 'r-push')]; if (mutate) mutate(s) })
    await openOverride()
  }
  const tap = async name => { await act(async () => { fireEvent.click(rowOf(name)) }) }
  const TODAY = '2026-02-18'
  afterEach(() => { vi.useRealTimers() })

  it('offers its ways on and no list of routines', async () => {
    await missMonday()
    expect(container.textContent).toContain('You missed Push Day.')
    expect(within(screen().getByRole('dialog')).getAllByRole('button').map(b => b.textContent)).toEqual(['I did it, log it', 'I did something else', 'Do it today', 'Skip it', 'See exercises'])
  })

  it('Skip it sets the day to rest', async () => {
    await missMonday()
    await tap('Skip it')
    expect(useStore.getState().S.dayPlan).toEqual({ [ISO]: 'rest' })
  })

  it('Do it today plans it at once on a rest day', async () => {
    await missMonday()
    await tap('Do it today')
    expect(useStore.getState().S.dayPlan).toEqual({ [TODAY]: 'r-push' })
    expect(useUI.getState().toastMsg).toBe('Push Day planned for 18 Feb')
  })

  it('Do it today asks before it replaces today’s Routine', async () => {
    await missMonday(s => { s.week[3] = 'r-pull' })
    await tap('Do it today')
    expect(useStore.getState().S.dayPlan).toEqual({})
    const ask = within(screen().getByRole('alertdialog'))
    expect(ask.getByRole('heading', { name: 'Do Push Day today instead of Pull Day?' })).toBeTruthy()
    await act(async () => { fireEvent.click(ask.getByRole('button', { name: 'Do it today' })) })
    expect(useStore.getState().S.dayPlan).toEqual({ [TODAY]: 'r-push' })
  })

  it('Do it today starts the workout when today is already trained', async () => {
    await missMonday(s => { s.workouts.push(did(TODAY, 'r-pull')); s.bodyweight = [{ date: TODAY, weight: 80, t: 1 }] })
    await tap('Do it today')
    expect(useStore.getState().S.active?.routineId).toBe('r-push')
    expect(useStore.getState().S.dayPlan).toEqual({})
  })

  it('Do it today asks first after a warm-up-only Workout, which leaves today’s Routine to do', async () => {
    await missMonday(s => {
      s.week[3] = 'r-pull'
      s.workouts.push({ ...did(TODAY, 'r-pull'), entries: [{ id: '0001', sets: [{ weight: 0, r: 8, done: true, phase: 'warmup' }] }] })
      s.bodyweight = [{ date: TODAY, weight: 80, t: 1 }]
    })
    await tap('Do it today')
    expect(useStore.getState().S.active).toBeNull()
    expect(within(screen().getByRole('alertdialog')).getByRole('heading', { name: 'Do Push Day today instead of Pull Day?' })).toBeTruthy()
  })

  it('hides Do it today while a workout runs', async () => {
    await missMonday()
    await act(async () => { useStore.getState().act({ type: 'begin', routineId: 'r-pull', bw: 80 }) })
    expect(within(screen().getByRole('dialog')).queryByRole('button', { name: 'Do it today' })).toBeNull()
  })

  it('offers the usual choices for a missed day of an earlier week', async () => {
    vi.useFakeTimers({ toFake: ['Date'], now: new Date(2026, 1, 25, 12) })
    seed(s => { s.workouts = [did('2026-02-09', 'r-push')] })
    await openOverride()
    expect(rowOf('Rest / skip this day')).toBeTruthy()
  })
})

describe('a freed day', () => {
  const did = (date, routineId) => ({ id: 'w' + date, date, start: 1, end: 2, bw: null, routineId, name: 'Done', entries: [{ id: '0025', target: { reps: 8 }, sets: [{ weight: 60, r: 8, done: true }] }] })
  const WED = '2026-02-18'
  const openWednesday = async (now, mutate) => {
    vi.useFakeTimers({ toFake: ['Date'], now })
    seed(s => { s.week = { 2: 'r-pull', 3: 'r-push' }; s.workouts = [did('2026-02-09', 'r-push'), did(ISO, 'r-push')]; if (mutate) mutate(s) })
    await act(async () => { root.render(<Modals />) })
    await act(async () => { dayOverrideSheet(WED) })
  }
  const onWednesday = new Date(2026, 1, 18, 12)

  it('says its Routine is done and when, with Rest ticked', async () => {
    await openWednesday(onWednesday)
    expect(container.textContent).toContain('Push Day is done. You trained it on Monday.')
    expect(container.textContent).toContain('Want to train anyway? Pick what to do.')
    expect(rowOf('I trained, log it')).toBeTruthy()
    expect(chosenRows()).toEqual([rowOf('Rest / skip this day')])
  })

  it('says where a moved Routine went, and offers to log the day', async () => {
    await openWednesday(new Date(2026, 1, 19, 12), s => { s.workouts.pop(); s.dayPlan = { '2026-02-20': 'r-push' } })
    expect(container.textContent).toContain('Push Day moved to Friday.')
    expect(container.textContent).toContain('Trained anyway? Pick what you did.')
    expect(rowOf('Freestyle workout')).toBeTruthy()
  })

  it('closes on Rest and changes nothing', async () => {
    await openWednesday(onWednesday)
    const kept = useStore.getState().S
    fireEvent.click(rowOf('Rest / skip this day'))
    expect(useStore.getState().S).toBe(kept)
    expect(useUI.getState().sheets).toEqual([])
  })

  it('plans the Routine a second time when it is picked again', async () => {
    await openWednesday(onWednesday)
    await act(async () => { fireEvent.click(rowOf('Push Day')) })
    await act(async () => { dayOverrideSheet(WED) })
    expect(chosenRows()).toEqual([rowOf('Push Day')])
    expect(rowOf('Back to week schedule')).toBeTruthy()
  })

  it('still offers the way back when the day was changed to a routine that is gone', async () => {
    await openWednesday(onWednesday, s => { s.workouts.pop(); s.dayPlan = { [WED]: 'r-deleted' } })
    fireEvent.click(rowOf('Back to week schedule'))
    expect(useStore.getState().S.dayPlan).toEqual({})
  })

  it('takes a missed Routine without asking to replace the finished one', async () => {
    await openWednesday(onWednesday)
    await act(async () => { useUI.setState({ sheets: [] }) })
    await act(async () => { dayOverrideSheet('2026-02-17') })
    await act(async () => { fireEvent.click(rowOf('Do it today')) })
    expect(useStore.getState().S.dayPlan).toEqual({ [WED]: 'r-pull' })
  })
})

describe('changing every week while this week has a swap', () => {
  const assign = async (dayPlan, row, now = new Date(2026, 1, 16, 12)) => {
    vi.useFakeTimers({ toFake: ['Date'], now })
    seed(s => { s.dayPlan = dayPlan })
    await openAssign()
    fireEvent.click(rowOf(row))
    expect(useStore.getState().S.dayPlan).toEqual(dayPlan)
    return useUI.getState().toastMsg
  }
  afterEach(() => { vi.useRealTimers() })

  it('keeps the swap and says so', async () => {
    expect(await assign({ [ISO]: 'rest' }, 'Pull Day')).toBe('Every Monday is now Pull Day. This Monday stays a rest day.')
    expect(await assign({ [ISO]: 'r-pull' }, 'Rest day')).toBe('Every Monday is now a rest day. This Monday stays Pull Day.')
  })

  it('says nothing when the swap matches, or the day has passed', async () => {
    expect(await assign({ [ISO]: 'r-pull' }, 'Pull Day')).toBe('')
    expect(await assign({ [ISO]: 'rest' }, 'Pull Day', new Date(2026, 1, 18, 12))).toBe('')
  })
})

describe('DayAssign sheet', () => {
  it('says it changes that weekday every week, and checks the routine already assigned to it', async () => {
    seed()
    await openAssign()

    expect(screen().getByRole('heading', { name: 'Every Monday' })).toBeTruthy()
    expect(container.textContent).toContain('To change one date only, tap that day on Today.')
    expect(iconsIn('Rest day')).toBe(1)
    expect(iconsIn('Push Day')).toBe(2)
    expect(iconsIn('Pull Day')).toBe(1)
  })

  it('checks Rest day when the weekday has no routine', async () => {
    seed(s => { s.week = {} })
    await openAssign()

    expect(iconsIn('Rest day')).toBe(2)
    expect(iconsIn('Push Day')).toBe(1)
  })

  it('assigning a routine writes the weekday and closes', async () => {
    seed()
    await openAssign()
    fireEvent.click(rowOf('Pull Day'))

    expect(useStore.getState().S.week).toEqual({ 1: 'r-pull' })
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('assigning Rest day clears the weekday and closes', async () => {
    seed()
    await openAssign()
    fireEvent.click(rowOf('Rest day'))

    expect(useStore.getState().S.week).toEqual({})
    expect(useUI.getState().sheets).toHaveLength(0)
  })
})

describe('a Routine deleted while a schedule sheet is open', () => {
  const tapAfterDeleting = async row => {
    let kept
    await act(async () => {
      useStore.getState().actRoutine({ type: 'delete', routineId: 'r-pull' })
      kept = useStore.getState().S
      fireEvent.click(row)
    })
    return kept
  }

  it.each([['day override', openOverride], ['weekday', openAssign]])('closes the %s sheet, says so and changes nothing', async (_, open) => {
    seed()
    await open()

    const kept = await tapAfterDeleting(rowOf('Pull Day'))

    expect(useStore.getState().S).toBe(kept)
    expect(useUI.getState().sheets).toEqual([])
    expect(useUI.getState().toastMsg).toBe('That routine no longer exists')
  })
})
