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
  vi.restoreAllMocks()
})

const chosenRows = () => within(screen().getByRole('dialog')).getAllByRole('button', { pressed: true })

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
    expect(container.textContent).toContain('Weekly plan: Push Day')
    expect(container.textContent).toContain('Sick, missed a day or want a different session? Pick what to train instead.')
    expect(container.textContent).not.toContain('changed for this day')
    expect(rowOf('Push Day').textContent).toContain('1 exercise')
    expect(iconsIn('Push Day')).toBe(2)
    expect(iconsIn('Pull Day')).toBe(1)
    expect(iconsIn('Rest / skip this day')).toBe(1)
    expect(screen().queryByText('Back to weekly plan')).toBeNull()
  })

  it('marks a day changed by an override, checks the override row and offers the way back', async () => {
    seed(s => { s.dayPlan = { [ISO]: 'r-pull' } })
    await openOverride()

    expect(container.textContent).toContain('Weekly plan: Push Day · changed for this day')
    expect(iconsIn('Pull Day')).toBe(2)
    expect(iconsIn('Push Day')).toBe(1)
    expect(screen().getByText('Back to weekly plan')).toBeTruthy()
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

    expect(container.textContent).toContain('Weekly plan: Rest')
    expect(iconsIn('Rest / skip this day')).toBe(2)
    expect(screen().queryByText('Back to weekly plan')).toBeNull()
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

  it('going Back to weekly plan clears the override, closes and toasts', async () => {
    seed(s => { s.dayPlan = { [ISO]: 'r-pull' } })
    await openOverride()
    fireEvent.click(rowOf('Back to weekly plan'))

    expect(useStore.getState().S.dayPlan).toEqual({})
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Back to weekly plan')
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
