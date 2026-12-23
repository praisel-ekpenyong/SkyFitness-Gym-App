import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { logWith, previousWorkoutOf, streamOf } from './progression-stream.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { activeEntriesView } from './session-view.ts'
import { freshProfile } from './profile/index.ts'
import { failureOf } from '../test/properties.js'
import { countingReads } from '../test/counting-reads.js'

/** @typedef {import('./types.ts').Profile} Profile */
/** @typedef {import('./types.ts').Workout} Workout */
/** @typedef {import('./types.ts').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.ts').SetRow} SetRow */

const BENCH = '0025'
const PLANK = '3544'

const amount = fc.constantFrom(0, 40, 60, 62.5)
const target = fc.record({
  id: fc.constantFrom(BENCH, PLANK), sets: fc.constantFrom(1, 2, 3), reps: fc.constantFrom(5, 8), weight: amount,
  mode: fc.constantFrom('reps', 'time'), sec: fc.constantFrom(30, 45), prog: fc.constantFrom('linear', 'double', 'greyskull', 'time', 'off'),
}, { requiredKeys: ['id', 'sets'] })
const set = fc.record({
  weight: amount, r: fc.integer({ min: 0, max: 10 }), sec: fc.integer({ min: 0, max: 60 }), done: fc.boolean(),
  phase: fc.constant('warmup'), unit: fc.constantFrom('kg', 'lb'),
}, { requiredKeys: ['weight', 'r', 'done'] })
const record = fc.record({ kind: fc.constantFrom('up', 'hold', 'deload'), weight: amount, reps: fc.constant(8), sec: fc.constant(45) }, { requiredKeys: ['kind'] })
const entry = fc.record({ target, sets: fc.array(set, { maxLength: 3 }), plan: record, prescribed: fc.option(record) }, { requiredKeys: ['target', 'sets'] })
  .map(e => ({ ...e, id: e.target.id }))
const workout = fc.record({
  date: fc.constantFrom('2026-01-01', '2026-01-02', '2026-01-03'), start: fc.integer({ min: 0, max: 3 }),
  routineId: fc.constantFrom('r1', 'r2', null), unit: fc.constantFrom('kg', 'lb'), entries: fc.array(entry, { maxLength: 3 }),
}, { requiredKeys: ['date', 'start', 'routineId', 'entries'] })
const history = fc.record({
  unit: fc.constantFrom('kg', 'lb'), workouts: fc.array(workout, { maxLength: 6 }), added: workout,
  entries: fc.array(entry, { minLength: 1, maxLength: 3 }), others: fc.array(target, { maxLength: 3 }),
})

const profileOf = ({ unit, workouts, entries }) => ({
  ...freshProfile(), unit,
  workouts: workouts.map((w, i) => ({ id: 'w' + i, name: 'W', end: 9, bw: null, ...w })),
  active: { id: 'active', date: '2026-01-03', start: 2, routineId: 'r1', name: 'W', bw: null, unit, cur: 0, entries },
})

const readingsOf = S => activeEntriesView(S).map(({ entry: e, last, best, reading, milestone }) => ({ last, best, reading, cues: e.sets.map((_, i) => milestone(i)) }))

describe('a reading of the log that is used again', () => {
  it('answers what a first reading of the same log answers', async () => {
    expect(await failureOf(fc.property(history, ({ others, ...scenario }) => {
      const S = profileOf(scenario)
      for (const other of others) streamOf(S, { target: other, at: { entries: S.active.entries, index: 0 } })
      readingsOf(S)
      expect(readingsOf(S)).toEqual(readingsOf(structuredClone(S)))
      for (const other of others) {
        expect(streamOf(S, { target: other })).toEqual(streamOf(structuredClone(S), { target: other }))
        expect(previousWorkoutOf(S, { target: other, routineId: 'r1' })).toEqual(previousWorkoutOf(structuredClone(S), { target: other, routineId: 'r1' }))
      }
    }))).toBeNull()
  })

  it('takes one more Workout wherever its date puts it', async () => {
    expect(await failureOf(fc.property(history, ({ added, ...scenario }) => {
      const S = profileOf(scenario)
      const extra = { id: 'added', name: 'W', end: 9, bw: null, ...added }
      const withExtra = { ...S, workouts: logWith(S.workouts, extra) }
      const plain = { ...S, workouts: [...S.workouts, extra] }
      expect(withExtra.workouts).toEqual(plain.workouts)
      for (const { target: wanted } of [...scenario.entries, ...extra.entries]) {
        expect(streamOf(withExtra, { target: wanted })).toEqual(streamOf(plain, { target: wanted }))
      }
    }))).toBeNull()
  })
})

describe('a set changed in the Active workout', () => {
  const bench = { id: BENCH, sets: 1, reps: 8, weight: 60 }
  /** @param {number} weight @param {number} r @returns {SetRow} */
  const done = (weight, r) => ({ weight, r, done: true })
  /** @param {string} date @returns {Workout} */
  const workoutOn = date => ({ id: date, date, start: 1, end: 2, routineId: 'r1', name: 'Push', bw: null, unit: 'kg', entries: [{ id: BENCH, target: bench, sets: [done(60, 8)] }] })
  /** @param {SetRow[]} sets @returns {ActiveWorkout} */
  const activeWith = sets => ({ id: 'active', date: '2026-01-03', start: 3, routineId: 'r1', name: 'Push', bw: null, unit: 'kg', cur: 0, entries: [{ id: BENCH, target: bench, sets }] })

  it('changes the next Prescription without reading a finished Workout\'s entries again', () => {
    const entries = countingReads([workoutOn('2026-01-01').entries[0], workoutOn('2026-01-02').entries[0]])
    const workouts = entries.rows.map((e, i) => ({ ...workoutOn(`2026-01-0${i + 1}`), entries: [e] }))
    /** @type {Profile} */
    const S = { ...freshProfile(), workouts, active: activeWith([done(60, 8)]) }
    expect(activeEntriesView(S)[0].reading.prescription).toMatchObject({ kind: 'up', weight: 62.5 })
    expect(entries.reads()).toBeGreaterThan(0)
    entries.reset()

    const missed = { ...S, active: activeWith([done(60, 5)]) }
    expect(activeEntriesView(missed)[0].reading.prescription).toMatchObject({ kind: 'hold', weight: 60 })
    expect(entries.reads()).toBe(0)
  })

  it('is judged against the log as it stands once a Workout is deleted', () => {
    const S = { ...freshProfile(), workouts: [workoutOn('2026-01-01'), workoutOn('2026-01-02')], active: activeWith([done(60, 8)]) }
    expect(activeEntriesView(S)[0].last.date).toBe('2026-01-02')
    const shorter = { ...S, workouts: S.workouts.slice(0, 1) }
    expect(activeEntriesView(shorter)[0].last.date).toBe('2026-01-01')
    expect(readProspectivePrescription(shorter.active, { ...shorter, workouts: [] }).items[0].prescription.kind).toBe('up')
  })
})
