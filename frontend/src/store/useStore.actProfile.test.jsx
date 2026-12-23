// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useStore, appStorage } = await import('./useStore.js')
const { DEF } = await import('../lib/profile/index.ts')

const actProfile = command => useStore.getState().actProfile(command)
const S = () => useStore.getState().S
const workout = { id: 'w0', date: '2026-11-01', name: 'Push', entries: [] }
const seed = extra => useStore.setState({ S: { ...DEF, _ts: 1, ...extra } })

beforeEach(() => { vi.restoreAllMocks() })

function outcomeOf(run) {
  const before = S()
  const save = vi.spyOn(appStorage, 'save')
  const res = run()
  return { ok: res.ok, sameProfile: S() === before, ts: S()._ts, saves: save.mock.calls.length }
}
const REFUSED = { ok: false, sameProfile: true, ts: 1, saves: 0 }

describe('actProfile setField', () => {
  it('writes an accepted value, stamps _ts, saves and keeps S.workouts the same array', () => {
    seed({ workouts: [workout] })
    const before = S()
    const save = vi.spyOn(appStorage, 'save')
    expect(actProfile({ type: 'setField', field: 'restSec', value: 120 })).toEqual({ ok: true })
    expect(S().restSec).toBe(120)
    expect(S()._ts).toBeGreaterThan(1)
    expect(S().workouts).toBe(before.workouts)
    expect(save).toHaveBeenCalledOnce()
  })

  it.each([
    ['restSec', 0], ['restSec', '120'], ['keepAwake', 'yes'], ['sound', 1], ['effort', 'rpm'], ['theme', 'blue'],
    ['body', 'other'], ['accent', 'red'], ['gifSize', 'tiny'], ['displayName', '  Sky  '], ['sex', 'x'],
    ['birthYear', 3000], ['targetW', -1], ['lastExport', 'yesterday'],
  ])('refuses %s = %j, which loading would change', (field, value) => {
    seed()
    expect(outcomeOf(() => actProfile({ type: 'setField', field, value }))).toEqual(REFUSED)
  })

  it.each(['workouts', 'unit', 'trainingStyle', 'toString'])('refuses the field %s', field => {
    seed({ workouts: [workout] })
    expect(outcomeOf(() => actProfile({ type: 'setField', field, value: [] }))).toEqual(REFUSED)
  })

  it('throws on an unknown command type', () => {
    seed()
    expect(() => actProfile({ type: 'nope' })).toThrow(/Unknown Profile command: nope/)
  })
})

describe('actProfile switchUnit', () => {
  it('switches the unit', () => {
    seed({ targetW: 80 })
    expect(actProfile({ type: 'switchUnit', unit: 'lb' }).ok).toBe(true)
    expect(S().unit).toBe('lb')
    expect(S().targetW).toBe(176.4)
  })

  it('is refused during an Active workout', () => {
    seed({ active: { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [] } })
    expect(outcomeOf(() => actProfile({ type: 'switchUnit', unit: 'lb' }))).toEqual(REFUSED)
  })

  it('refuses a unit that loading would change', () => {
    seed({ unit: 'lb' })
    expect(outcomeOf(() => actProfile({ type: 'switchUnit', unit: 'stone' }))).toEqual(REFUSED)
  })
})

describe('actProfile setReminder', () => {
  it('patches the reminder and records the timezone', () => {
    seed()
    expect(actProfile({ type: 'setReminder', patch: { on: true, time: '21:05' }, tz: 'Europe/London' }).ok).toBe(true)
    expect(S().reminder).toEqual({ on: true, time: '21:05', tz: 'Europe/London' })
  })

  it.each([
    [{ time: '25:00' }, 'UTC'], [{ time: '' }, 'UTC'], [{ on: 'yes' }, 'UTC'], [{ days: 1 }, 'UTC'], [{ on: true }, ''],
  ])('refuses %j in timezone %j', (patch, tz) => {
    seed()
    expect(outcomeOf(() => actProfile({ type: 'setReminder', patch, tz }))).toEqual(REFUSED)
  })
})

describe('a refused act or actRoutine command', () => {
  it('act keeps the Profile, saves nothing and returns the same result', () => {
    seed({ active: null })
    let res
    expect(outcomeOf(() => (res = useStore.getState().act({ type: 'discard' })))).toEqual(REFUSED)
    expect(res).toEqual({ ok: false, effects: [] })
  })

  it('actRoutine keeps the Profile and saves nothing', () => {
    seed()
    expect(outcomeOf(() => useStore.getState().actRoutine({ type: 'rename', routineId: 'gone', name: 'x' }))).toEqual(REFUSED)
  })
})

describe('the development invariant check', () => {
  const broken = () => seed({ workouts: [workout, workout], routines: [{ id: 'r', name: 'Push', ex: [] }] })

  it('throws after actRoutine', () => {
    broken()
    expect(() => useStore.getState().actRoutine({ type: 'rename', routineId: 'r', name: 'Pull' })).toThrow(/workout-ids-unique/)
    expect(S().routines[0].name).toBe('Push')
  })

  it('throws after actProfile', () => {
    broken()
    expect(() => actProfile({ type: 'setField', field: 'sound', value: false })).toThrow(/workout-ids-unique/)
    expect(S().sound).toBe(true)
  })
})
