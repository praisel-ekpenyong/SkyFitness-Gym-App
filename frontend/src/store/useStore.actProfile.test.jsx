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

describe('a refused actProfile command', () => {
  it('keeps the Profile and saves nothing', () => {
    seed({ workouts: [workout] })
    expect(outcomeOf(() => actProfile({ type: 'deleteWorkout', id: 'nope' }))).toEqual(REFUSED)
  })

  it('returns the reason the command gave', () => {
    seed()
    expect(actProfile({ type: 'deleteCustomExercise', id: 'gone' })).toEqual({ ok: false, reason: 'gone' })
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
