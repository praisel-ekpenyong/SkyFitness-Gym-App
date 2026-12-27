import { describe, expect, it } from 'vitest'
import { act } from './active-workout.ts'
import { actProfile } from './profile-commands.ts'
import { DEF } from './profile/index.ts'
import { activeEntriesView } from './active-workout.ts'
import { addPastExercise, fillWeight, firstWithoutWeight, pastProfile, setExerciseDone } from './past-workout.ts'

const NOW = new Date(2026, 10, 13, 12).getTime()
const at = iso => new Date(iso + 'T12:00').getTime()
const bench = '0025', row = '0027'
const sets = (weight, r, n = 3) => Array.from({ length: n }, (_, i) => ({ id: `${weight}-${r}-${i}-${Math.random()}`, weight, r, done: true }))
const target = (id, weight) => ({ id, rowId: 'row-' + id, sets: 3, reps: 8, weight })
const did = (date, weight, extra = {}) => ({
  id: 'w' + date, date, start: at(date), end: at(date) + 1000, routineId: 'push', name: 'Push Day', bw: null, unit: 'kg',
  entries: [{ id: bench, target: target(bench, weight), sets: sets(weight, 8) }], ...extra,
})
const profile = extra => structuredClone({
  ...DEF, unit: 'kg',
  routines: [{ id: 'push', name: 'Push Day', prog: 'linear', ex: [target(bench, 60), target(row, 40)] }],
  workouts: [did('2026-11-02', 60)], ...extra,
})
const save = (S, workout) => actProfile(S, { type: 'logPastWorkout', workout }, NOW)
const weights = entry => entry.sets.map(s => s.weight)

describe('pastProfile', () => {
  it('fills the Routine in with what that day would have suggested, every set performed', () => {
    const S = profile({ workouts: [did('2026-11-02', 60), did('2026-11-09', 100)] })
    const { active } = pastProfile(S, '2026-11-04', 'push', NOW)
    expect(active).toMatchObject({ date: '2026-11-04', name: 'Push Day', routineId: 'push' })
    expect(active.entries.map(e => e.id)).toEqual([bench, row])
    expect(new Set(weights(active.entries[0]))).toEqual(new Set([62.5]))
    expect(active.entries.flatMap(e => e.sets).every(s => s.done)).toBe(true)
  })

  it('leaves the lifter’s own Profile and running workout alone', () => {
    const S = profile()
    act(S, { type: 'begin', routineId: 'push' })
    const before = structuredClone(S)
    const past = pastProfile(S, '2026-11-04', 'push', NOW)
    setExerciseDone(past, 0, false)
    expect(S).toEqual(before)
    expect(past.active.id).not.toBe(S.active.id)
  })

  it.each([
    ['the weigh-in of that day', '2026-11-04', 81], ['the nearest earlier one', '2026-11-06', 81], ['nothing when all are later', '2026-11-01', null],
  ])('stamps %s', (_, date, bw) => {
    const S = profile({ workouts: [], bodyweight: [{ date: '2026-11-04', weight: 81, t: 1 }, { date: '2026-11-08', weight: 85, t: 2 }] })
    expect(pastProfile(S, date, 'push', NOW).active.bw).toBe(bw)
  })

  it('never starts later than now when it is for today', () => {
    const early = new Date(2026, 10, 13, 9).getTime()
    expect(pastProfile(profile(), '2026-11-13', 'push', early).active.start).toBe(early)
    expect(pastProfile(profile(), '2026-11-04', 'push', early).active.start).toBe(at('2026-11-04'))
  })
})

describe('changing what was done', () => {
  it('unticks a whole exercise and ticks it back', () => {
    const past = pastProfile(profile(), '2026-11-04', 'push', NOW)
    setExerciseDone(past, 0, false)
    expect(past.active.entries[0].sets.some(s => s.done)).toBe(false)
    setExerciseDone(past, 0, true)
    expect(past.active.entries[0].sets.every(s => s.done)).toBe(true)
  })

  it('adds an exercise from the last time before that day, performed', () => {
    const S = profile({ routines: [{ id: 'pull', name: 'Pull Day', prog: 'linear', ex: [target(row, 40)] }], workouts: [did('2026-11-02', 60), did('2026-11-09', 100)] })
    const past = pastProfile(S, '2026-11-04', 'pull', NOW)
    addPastExercise(past, bench, { sets: 3, reps: 8 })
    const added = past.active.entries.at(-1)
    expect(added.id).toBe(bench)
    expect(weights(added)).toEqual([60, 60, 60])
    expect(added.sets.every(s => s.done)).toBe(true)
    expect(past.active.routineId).toBe('pull')
  })

  it('finds a loaded exercise nobody gave a weight, and fills all its sets', () => {
    const S = profile({ workouts: [], routines: [{ id: 'push', name: 'Push Day', ex: [target(bench, 60), target(row, 0)] }] })
    const past = pastProfile(S, '2026-11-04', 'push', NOW)
    expect(firstWithoutWeight(activeEntriesView(past), new Set())).toBe(1)
    expect(firstWithoutWeight(activeEntriesView(past), new Set([1]))).toBe(-1)
    fillWeight(past, 1, 45)
    expect(weights(past.active.entries[1])).toEqual([45, 45, 45])
    expect(firstWithoutWeight(activeEntriesView(past), new Set())).toBe(-1)
  })

  it('does not ask about an exercise that was skipped', () => {
    const S = profile({ workouts: [], routines: [{ id: 'push', name: 'Push Day', ex: [target(row, 0)] }] })
    const past = pastProfile(S, '2026-11-04', 'push', NOW)
    setExerciseDone(past, 0, false)
    expect(firstWithoutWeight(activeEntriesView(past), new Set())).toBe(-1)
  })
})

describe('logPastWorkout', () => {
  it('puts the workout on its day, in date order, with no length, and touches nothing else', () => {
    const S = profile({ workouts: [did('2026-11-02', 60), did('2026-11-09', 100)], bodyweight: [{ date: '2026-11-01', weight: 80, t: 1 }] })
    act(S, { type: 'begin', routineId: 'push' })
    const before = structuredClone(S)
    const past = pastProfile(S, '2026-11-04', 'push', NOW)
    setExerciseDone(past, 1, false)
    expect(save(S, past.active)).toEqual({ ok: true })
    expect(S.workouts.map(w => w.date)).toEqual(['2026-11-02', '2026-11-04', '2026-11-09'])
    expect(S.workouts[1]).toMatchObject({ name: 'Push Day', routineId: 'push', end: null, bw: 80 })
    expect(S.workouts[1].entries.map(e => e.id)).toEqual([bench])
    expect({ ...S, workouts: before.workouts }).toEqual(before)
    expect([S.workouts[0], S.workouts[2]]).toEqual(before.workouts)
  })

  it('keeps the muscles of a custom exercise, as a finished workout does', () => {
    const custom = { id: 'mine', name: 'Sled push', custom: true, bp: 'upper legs', tg: 'quads', eq: 'sled machine', sec: [] }
    const S = profile({ workouts: [], customEx: [custom], routines: [{ id: 'push', name: 'Push Day', ex: [target('mine', 60)] }] })
    save(S, pastProfile(S, '2026-11-04', 'push', NOW).active)
    expect(S.workouts[0].entries[0].muscleSnapshot).toBeTruthy()
  })

  it('stores the next target as that day would have read it, not a later one', () => {
    const S = profile({ workouts: [did('2026-11-02', 60), did('2026-11-09', 100)] })
    save(S, pastProfile(S, '2026-11-04', 'push', NOW).active)
    expect(S.workouts[1].entries[0].plan).toMatchObject({ kind: 'up', weight: 65 })
  })

  it('stores the next target without counting another workout of the same day', () => {
    const S = profile({ workouts: [did('2026-11-02', 60), did('2026-11-04', 100)] })
    const past = pastProfile(S, '2026-11-04', 'push', NOW)
    save(S, past.active)
    expect(S.workouts.find(w => w.id === past.active.id).entries[0].plan).toMatchObject({ kind: 'up', weight: 65 })
  })

  it('leads the next weights only when nothing newer trained the exercise', () => {
    const next = S => { const copy = structuredClone(S); act(copy, { type: 'begin', routineId: 'push' }); return copy.active.entries[0].sets[0].weight }
    const newest = profile()
    save(newest, pastProfile(newest, '2026-11-04', 'push', NOW).active)
    expect(next(newest)).toBe(65)
    const older = profile({ workouts: [did('2026-11-02', 60), did('2026-11-09', 100)] })
    const before = next(older)
    save(older, pastProfile(older, '2026-11-04', 'push', NOW).active)
    expect(next(older)).toBe(before)
  })

  it.each([
    ['a day still to come', w => { w.date = '2026-11-14' }],
    ['a day that is not a day', w => { w.date = 'soon' }],
    ['nothing performed', w => { w.entries.forEach(e => e.sets.forEach(s => { s.done = false })) }],
    ['a workout already in the log', w => { w.id = 'w2026-11-02' }],
    ['a value loading would change', w => { w.entries[0].sets[0].weight = -5 }],
    ['an exercise the lifter does not have', w => { w.entries[0].id = 'nope' }],
  ])('refuses %s', (_, spoil) => {
    const S = profile()
    const { active } = pastProfile(S, '2026-11-04', 'push', NOW)
    spoil(active)
    const before = structuredClone(S)
    expect(save(S, active)).toEqual({ ok: false })
    expect(S).toEqual(before)
  })
})
