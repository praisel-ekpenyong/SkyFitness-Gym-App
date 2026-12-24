import { describe, expect, it } from 'vitest'
import { actProfile } from './profile-commands.ts'
import { best } from './training-log.ts'
import { nextPrescription } from './progression.ts'
import { freshProfile } from './profile/index.ts'

const BENCH = '0025'
/** @type {import('./types.ts').Target} */
const target = { id: BENCH, sets: 2, reps: 5, weight: 100, prog: 'linear', mode: 'reps' }

const workout = (id, date, weight, reps, more = {}) => ({
  id, date, start: Date.parse(date), end: Date.parse(date) + 1000, routineId: 'r1', name: 'Push', bw: null, unit: 'kg',
  entries: [{
    id: BENCH, target, prescribed: null, plan: { kind: 'hold', weight }, ...more,
    sets: reps.map((r, i) => ({ id: `${id}-${i}`, done: true, weight, r })),
  }],
})

const profileOf = (...workouts) => ({ ...freshProfile(), workouts })
const correct = (S, id, ...corrections) => actProfile(S, { type: 'correctWorkout', id, corrections }, 0).ok
const reps = (set, value) => ({ entry: 0, set, field: 'r', value })
const weight = (set, value) => ({ entry: 0, set, field: 'weight', value })

describe('correctWorkout', () => {
  it('changes the set it names and leaves every other workout alone', () => {
    const S = profileOf(workout('a', '2026-11-01', 100, [5, 5]), workout('b', '2026-11-03', 100, [5, 5]))
    const other = structuredClone(S.workouts[0])
    expect(correct(S, 'b', reps(1, 3))).toBe(true)
    expect(S.workouts[1].entries[0].sets.map(s => s.r)).toEqual([5, 3])
    expect(S.workouts[0]).toEqual(other)
  })

  it('changes the next prescription, and the one stored with the latest workout', () => {
    const S = profileOf(workout('a', '2026-11-01', 100, [5, 3]))
    expect(nextPrescription(S, target).kind).toBe('hold')
    correct(S, 'a', reps(1, 5))
    expect(nextPrescription(S, target)).toMatchObject({ kind: 'up', weight: 102.5 })
    expect(S.workouts[0].entries[0].plan).toMatchObject({ kind: 'up', weight: 102.5 })
  })

  it('keeps the prescription a later workout was trained against', () => {
    const S = profileOf(workout('a', '2026-11-01', 100, [5, 3]), workout('b', '2026-11-03', 100, [5, 5]))
    correct(S, 'a', reps(1, 5))
    expect(S.workouts[0].entries[0].plan).toEqual({ kind: 'hold', weight: 100 })
  })

  it('takes a mistyped weight out of the best, an old stored top weight included', () => {
    const S = profileOf(workout('a', '2026-11-01', 1000, [5], { topW: 1000 }))
    expect(best(S, BENCH)).toBe(1000)
    correct(S, 'a', weight(0, 100))
    expect(best(S, BENCH)).toBe(100)
  })

  it('clears an effort rating, and unticks a set that was not done', () => {
    const S = profileOf(workout('a', '2026-11-01', 100, [5, 5]))
    S.workouts[0].entries[0].sets[0].rir = 2
    expect(correct(S, 'a', { entry: 0, set: 0, field: 'rir', value: null }, { entry: 0, set: 1, field: 'done', value: false })).toBe(true)
    expect(S.workouts[0].entries[0].sets).toMatchObject([{ done: true }, { done: false }])
    expect(S.workouts[0].entries[0].sets[0]).not.toHaveProperty('rir')
  })

  it.each([
    ['a workout that is gone', 'x', [reps(0, 5)]],
    ['nothing to correct', 'a', []],
    ['a set that is not there', 'a', [reps(9, 5)]],
    ['an exercise that is not there', 'a', [{ entry: 4, set: 0, field: 'r', value: 5 }]],
    ['a negative number', 'a', [reps(0, -1)]],
    ['a number that is not one', 'a', [weight(0, NaN)]],
    ['an effort off the scale', 'a', [{ entry: 0, set: 0, field: 'rir', value: 99 }]],
    ['a field that is not a set value', 'a', [{ entry: 0, set: 0, field: 'id', value: 7 }]],
    ['an exercise left with no performed set', 'a', [{ entry: 0, set: 0, field: 'done', value: false }, { entry: 0, set: 1, field: 'done', value: false }]],
    ['one good correction and one bad', 'a', [reps(0, 4), reps(1, -1)]],
  ])('refuses %s, and changes nothing', (_, id, corrections) => {
    const S = profileOf(workout('a', '2026-11-01', 100, [5, 5]))
    const before = structuredClone(S)
    expect(correct(S, id, ...corrections)).toBe(false)
    expect(S).toEqual(before)
  })
})
