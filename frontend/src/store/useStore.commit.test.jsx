// @vitest-environment happy-dom
import { describe, expect, it, vi } from 'vitest'

const { useStore, appStorage, hasData } = await import('./useStore.ts')
const { DEF } = await import('../lib/profile/index.ts')

const done = { id: 'w0', date: '2026-11-01', name: 'Push', entries: [{ id: 'a', sets: [{ weight: 50, r: 8, done: true }] }] }

describe('a command copies only what changed', () => {
  it('ticking a Set keeps S.workouts the same array', () => {
    useStore.setState({
      S: {
        ...DEF,
        workouts: [done],
        active: { id: 'a1', date: '2026-11-16', start: 1, name: 'Push', cur: 0, entries: [{ id: 'a', target: { reps: 8, weight: 50 }, sets: [{ weight: 50, r: 8, done: false }, { weight: 50, r: 8, done: false }] }] },
      },
    })
    const before = useStore.getState().S
    useStore.getState().act({ type: 'toggle', entry: 0, set: 0 })
    const after = useStore.getState().S
    expect(after).not.toBe(before)
    expect(after.active.entries[0].sets[0].done).toBe(true)
    expect(after.workouts).toBe(before.workouts)
  })

  it('an accepted command saves once, stamps _ts on the new Profile and leaves the old one alone', () => {
    useStore.setState({ S: { ...DEF, _ts: 1 } })
    const before = useStore.getState().S
    const save = vi.spyOn(appStorage, 'save')
    expect(useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 })).toEqual({ ok: true })
    expect(before._ts).toBe(1)
    expect(before.restSec).toBe(90)
    expect(useStore.getState().S.restSec).toBe(120)
    expect(useStore.getState().S._ts).toBeGreaterThan(1)
    expect(useStore.getState().S.workouts).toBe(before.workouts)
    expect(save).toHaveBeenCalledOnce()
    save.mockRestore()
  })

  it('the state it commits is frozen in tests', () => {
    useStore.setState({ S: { ...DEF } })
    useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 })
    expect(Object.isFrozen(useStore.getState().S)).toBe(true)
  })
})

describe('replaceState stamps the incoming Profile', () => {
  it('gives the stored Profile a fresh timestamp', () => {
    useStore.getState().replaceState({ ...DEF, _ts: 5 })
    expect(useStore.getState().S._ts).toBeGreaterThan(5)
  })
})

describe('hasData', () => {
  it('is false for a Profile with no kept history and true for any one collection', () => {
    expect(hasData({})).toBe(false)
    expect(hasData({ workouts: [], routines: [], bodyweight: [] })).toBe(false)
    expect(hasData({ workouts: [{ id: 'w1' }] })).toBe(true)
    expect(hasData({ routines: [{ id: 'r1' }] })).toBe(true)
    expect(hasData({ bodyweight: [{ date: '2026-11-20', weight: 80 }] })).toBe(true)
  })
})

describe('save', () => {
  it('reads its argument and never writes to it', () => {
    const snap = Object.freeze({ ...DEF, _ts: 5 })
    expect(() => appStorage.save(snap)).not.toThrow()
    expect(snap._ts).toBe(5)
  })
})

describe('act results outlive the command', () => {
  it('finishing a Routine session with changes hands back a routineSync the finish sheet can read', () => {
    useStore.setState({
      S: {
        ...DEF,
        routines: [{ id: 'r1', name: 'Push', ex: [{ id: 'a', sets: 3, reps: 8, weight: 50 }] }],
        active: { id: 'a1', date: '2026-11-16', start: 1, name: 'Push', routineId: 'r1', cur: 0, entries: [
          { id: 'a', target: { sets: 3, reps: 8, weight: 50 }, sets: [{ weight: 50, r: 8, done: true }] },
          { id: 'b', target: { sets: 3, reps: 10, weight: 20 }, sets: [{ weight: 20, r: 10, done: true }] },
        ] },
      },
    })
    const res = useStore.getState().act({ type: 'finish' })
    const sync = res.result.routineSync
    expect(sync.hasDiff).toBe(true)
    expect(sync).not.toHaveProperty('syncedEx')
    expect(res.result.workout.entries.map(e => e.sets.length)).toEqual([1, 1])
    expect(useStore.getState().actRoutine({ type: 'syncFromWorkout', workoutId: sync.workoutId, entries: sync.entries }).ok).toBe(true)
  })

  it('finishing hands back a Workout whose edits never reach the Training log', () => {
    useStore.setState({
      S: {
        ...DEF,
        active: { id: 'a1', date: '2026-11-16', start: 1, name: 'Push', routineId: null, bw: null, cur: 0, entries: [
          { id: 'a', target: { sets: 1, reps: 8, weight: 50 }, sets: [{ weight: 50, r: 8, done: true }] },
        ] },
      },
    })
    const { result } = useStore.getState().act({ type: 'finish' })
    const { workout } = /** @type {{ workout: import('../lib/types.ts').Workout }} */ (result)
    expect(workout).toEqual(useStore.getState().S.workouts[0])
    workout.entries[0].sets[0].weight = 999
    expect(useStore.getState().S.workouts[0].entries[0].sets[0].weight).toBe(50)
  })
})
