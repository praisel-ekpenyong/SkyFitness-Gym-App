import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION, freshProfile } from './index.ts'
import { assertProfileInvariants, finishedWorkoutSnapshots } from './invariants.ts'

/**
 * @param {string} id
 * @param {string} date
 * @param {Array<any>} [sets]
 */
const workout = (id, date, sets = [{ id: `${id}-s1`, done: true, weight: 60, r: 8 }]) => ({
  id, date, start: 1, end: 2, routineId: null, name: 'Push', bw: null,
  entries: [{ id: '0025', target: { rowId: `${id}-row` }, sets }],
})

const profileWith = (patch = {}) => ({
  ...freshProfile(),
  workouts: [workout('w1', '2026-01-01'), workout('w2', '2026-01-02')],
  active: { ...workout('live', '2026-01-03'), cur: 0 },
  ...patch,
})

const withLiveSets = (...sets) => profileWith({ active: { ...workout('live', '2026-01-03', sets), cur: 0 } })

const broken = rule => `Profile invariant broken: ${rule}`

describe('assertProfileInvariants', () => {
  it('accepts a sound Profile, with or without an Active workout', () => {
    expect(() => assertProfileInvariants(profileWith())).not.toThrow()
    expect(() => assertProfileInvariants(profileWith({ active: null }))).not.toThrow()
    expect(() => assertProfileInvariants(freshProfile())).not.toThrow()
  })

  it.each([
    ['workouts out of date order', 'workouts-sorted', profileWith({ workouts: [workout('w2', '2026-01-02'), workout('w1', '2026-01-01')] })],
    ['two Workouts with one id', 'workout-ids-unique', profileWith({ workouts: [workout('w1', '2026-01-01'), workout('w1', '2026-01-02')] })],
    ['two Entries with one row id', 'entry-row-ids-unique', profileWith({
      active: { ...workout('live', '2026-01-03'), cur: 0, entries: [
        { id: '0025', target: { rowId: 'row' }, sets: [] },
        { id: '0047', target: { rowId: 'row' }, sets: [] },
      ] },
    })],
    ['two finished Entries with one row id', 'entry-row-ids-unique', profileWith({
      workouts: [{ ...workout('w1', '2026-01-01'), entries: [
        { id: '0025', target: { rowId: 'row' }, sets: [] },
        { id: '0047', target: { rowId: 'row' }, sets: [] },
      ] }],
    })],
    ['two live Sets with one id', 'set-ids-unique', withLiveSets({ id: 's', done: false }, { id: 's', done: false })],
    ['two finished Sets with one id', 'set-ids-unique', profileWith({ workouts: [workout('w1', '2026-01-01', [{ id: 's', done: true }, { id: 's', done: true }])] })],
    ['an older schemaVersion', 'schema-version', profileWith({ schemaVersion: SCHEMA_VERSION - 1 })],
    ['a missing schemaVersion', 'schema-version', profileWith({ schemaVersion: undefined })],
    ['a negative weight', 'set-values-not-negative', withLiveSets({ id: 's', done: false, weight: -2.5 })],
    ['negative reps', 'set-values-not-negative', withLiveSets({ id: 's', done: false, r: -1 })],
    ['a negative weight in a finished Workout', 'set-values-not-negative', profileWith({ workouts: [workout('w1', '2026-01-01', [{ done: true, weight: -1 }])] })],
    ['an RIR above 10', 'effort-in-range', withLiveSets({ id: 's', done: false, rir: 10.5 })],
    ['a negative RIR', 'effort-in-range', withLiveSets({ id: 's', done: false, rir: -0.5 })],
    ['an RPE above 10', 'effort-in-range', withLiveSets({ id: 's', done: false, rpe: 11 })],
    ['a negative RPE', 'effort-in-range', withLiveSets({ id: 's', done: false, rpe: -1 })],
  ])('rejects %s, naming the rule', (_, rule, profile) => {
    expect(() => assertProfileInvariants(profile)).toThrow(broken(rule))
  })

  it('accepts one exercise in two Entries, and Entries and Sets that carry no row id or id', () => {
    const entries = [{ id: '0025', target: null, sets: [{ done: true }, { done: true }] }, { id: '0025', target: {}, sets: [] }]
    expect(() => assertProfileInvariants(profileWith({ active: { ...workout('live', '2026-01-03'), cur: 0, entries } }))).not.toThrow()
  })

  it('accepts zero, the top of each effort scale and an RPE below the stepper, as imports and half-typed ratings hold', () => {
    expect(() => assertProfileInvariants(withLiveSets(
      { id: 'a', done: false, weight: 0, r: 0, rir: 0 },
      { id: 'b', done: false, rir: 10 },
      { id: 'c', done: false, rpe: 10 },
      { id: 'd', done: false, rpe: 1 },
    ))).not.toThrow()
  })
})

describe('assertProfileInvariants after a command', () => {
  const trace = (profile, effects = []) => ({ finished: finishedWorkoutSnapshots(profile), effects })

  it('rejects a finished Workout the command changed', () => {
    const profile = profileWith()
    const before = trace(profile)
    profile.workouts[0].entries[0].sets[0].weight = 65
    expect(() => assertProfileInvariants(profile, before)).toThrow(broken('finished-workouts-untouched'))
  })

  it('rejects a finished Workout the command dropped', () => {
    const profile = profileWith()
    const before = trace(profile)
    expect(() => assertProfileInvariants({ ...profile, workouts: profile.workouts.slice(1) }, before)).toThrow(broken('finished-workouts-untouched'))
  })

  it('accepts a Workout joining the log', () => {
    const profile = profileWith()
    const before = trace(profile)
    const workouts = [...profile.workouts, workout('w3', '2026-01-03')]
    expect(() => assertProfileInvariants({ ...profile, workouts, active: null }, before)).not.toThrow()
  })

  it('rejects an effect outside the closed set, naming its type', () => {
    const profile = profileWith()
    expect(() => assertProfileInvariants(profile, trace(profile, [{ type: 'rest:start' }]))).not.toThrow()
    expect(() => assertProfileInvariants(profile, trace(profile, [{ type: 'rest:pause' }]))).toThrow(/effect-types-closed.*rest:pause/)
  })
})
