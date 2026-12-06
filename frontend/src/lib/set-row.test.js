import { describe, it, expect } from 'vitest'
import {
  plannedMode,
  loggedMode,
  metricRowsForEntry,
  ROW_DEFAULTS,
  SETS_DEFAULTS,
  makeRow,
  isWarmupRow,
  isWorkSet,
  isPerformed,
  workSets,
  doneWorkSets,
  hasWorkSet,
  cascadeWeight,
  insertWarmupRow,
  removeRowAt,
} from './set-row.js'
import { EXDB } from './exercises.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])
const CARDIO = EXDB.find(e => e.bp === 'cardio').id
const LIFT = EXDB.find(e => e.bp !== 'cardio' && e.eq !== 'body weight').id

describe('plannedMode', () => {
  it('resolves Target mode from explicit mode or catalogue cardio default', () => {
    expect(plannedMode({ id: CARDIO }, builtIns)).toBe('cardio')
    expect(plannedMode({ id: LIFT }, builtIns)).toBe('reps')
    expect(plannedMode({ id: 'no-such-exercise' }, builtIns)).toBe('reps')
    expect(plannedMode({}, builtIns)).toBe('reps')
    expect(plannedMode(null, builtIns)).toBe('reps')
    expect(plannedMode(undefined, builtIns)).toBe('reps')
    expect(plannedMode({ id: LIFT, mode: 'time' }, builtIns)).toBe('time')
    expect(plannedMode({ id: CARDIO, mode: 'reps' }, builtIns)).toBe('reps')
    expect(plannedMode({ id: LIFT, mode: 'nonsense' }, builtIns)).toBe('reps')
    expect(plannedMode({ id: CARDIO, mode: '' }, builtIns)).toBe('cardio')
  })

  it('reads an Entry directly using entry.target.mode and entry.id', () => {
    expect(plannedMode({ id: CARDIO, target: null, sets: [] }, builtIns)).toBe('cardio')
    expect(plannedMode({ id: LIFT, target: { mode: 'time', sets: 3 }, sets: [] }, builtIns)).toBe('time')
    expect(plannedMode({ id: CARDIO, target: { mode: 'reps', sets: 2 }, sets: [] }, builtIns)).toBe('reps')
    expect(plannedMode({ id: LIFT, target: { sets: 3 }, sets: [] }, builtIns)).toBe('reps')
  })
})

describe('loggedMode', () => {
  it('resolves a Set row from explicit mode, unit token, target, or fields (including legacy fields)', () => {
    expect(loggedMode({ w: 60, r: 8 })).toBe('reps')
    expect(loggedMode({ sec: 45 })).toBe('time')
    expect(loggedMode({ seconds: 45 })).toBe('time')
    expect(loggedMode({ durationSec: 45 })).toBe('time')
    expect(loggedMode({ actualReps: 10 })).toBe('reps')
    expect(loggedMode({ mode: 'amrap', r: 12 })).toBe('reps')
    expect(loggedMode({ min: 20, speed: 8 })).toBe('cardio')
    expect(loggedMode({ unit: 'seconds', w: 10 })).toBe('time')
    expect(loggedMode({ unit: 'minutes' })).toBe('cardio')
    expect(loggedMode({ mode: 'time', r: 10 })).toBe('time')
    expect(loggedMode({ w: 20 }, { target: { mode: 'time' } })).toBe('time')
    expect(loggedMode({ mode: 'cardio' }, { target: { mode: 'time' } })).toBe('cardio')
    expect(loggedMode(null)).toBe('reps')
  })

  it('resolves an Entry strictly and returns null when work sets mix modes', () => {
    expect(loggedMode({ sets: [{ w: 60, r: 8, done: true }] })).toBe('reps')
    expect(loggedMode({ sets: [{ sec: 45, done: true }] })).toBe('time')
    expect(loggedMode({ sets: [{ min: 20, speed: 8, done: true }] })).toBe('cardio')
    expect(loggedMode({
      sets: [
        { phase: 'warmup', sec: 30, done: true },
        { w: 60, r: 8, done: true },
      ],
    })).toBe('reps')
    expect(loggedMode({
      sets: [
        { w: 60, r: 8, done: true },
        { sec: 45, w: 80, done: true },
      ],
    })).toBeNull()
    expect(loggedMode({ target: { mode: 'time' }, sets: [] })).toBe('time')
  })

  it('resolves an Entry headline metric mode in reps > time > cardio order when requested', () => {
    const mixed = {
      sets: [
        { sec: 45, w: 90, done: true },
        { w: 60, r: 8, done: true },
        { min: 10, speed: 10, done: true },
      ],
    }
    expect(loggedMode(mixed)).toBeNull()
    expect(loggedMode(mixed, { metric: true })).toBe('reps')

    const timeAndCardio = {
      sets: [
        { min: 10, speed: 10, done: true },
        { sec: 45, done: true },
      ],
    }
    expect(loggedMode(timeAndCardio, { metric: true })).toBe('time')

    const onlyUndoneMixed = {
      sets: [
        { w: 60, r: 8, done: false },
        { sec: 45, done: false },
      ],
    }
    expect(loggedMode(onlyUndoneMixed, { metric: true })).toBeNull()
  })
})

describe('metricRowsForEntry', () => {
  it('selects performed work rows matching the resolved or requested mode', () => {
    const entry = {
      sets: [
        { phase: 'warmup', w: 20, r: 10, done: true },
        { w: 60, r: 8, done: true },
        { w: 60, r: 8, done: false },
        { sec: 45, w: 80, done: true },
      ],
    }
    expect(metricRowsForEntry(entry)).toEqual([{ w: 60, r: 8, done: true }])
    expect(metricRowsForEntry(entry, 'time')).toEqual([{ sec: 45, w: 80, done: true }])
    expect(metricRowsForEntry(entry, 'cardio')).toEqual([])
  })
})

describe('row construction, phase, and list helpers', () => {
  it('exposes ROW_DEFAULTS and SETS_DEFAULTS and builds rows with makeRow', () => {
    expect(ROW_DEFAULTS.reps).toEqual({ reps: 10, weight: 0 })
    expect(ROW_DEFAULTS.time).toEqual({ sec: 45, weight: 0 })
    expect(ROW_DEFAULTS.cardio).toEqual({ min: 20, speed: 8 })
    expect(SETS_DEFAULTS).toEqual({ cardio: 1, time: 3, reps: 3 })

    expect(makeRow('reps', { weight: 60, reps: 8 })).toEqual({ w: 60, r: 8, done: false })
    expect(makeRow('time', { sec: 30, weight: 10 }, { warmup: true })).toEqual({ sec: 30, w: 10, done: false, phase: 'warmup' })
    expect(makeRow('cardio', {}, { prev: { min: 15, speed: 9.5 } })).toEqual({ min: 15, speed: 9.5, done: false })
  })

  it('distinguishes warmup and performed work rows', () => {
    const warm = { w: 20, r: 10, done: true, phase: 'warmup' }
    const undoneWork = { w: 60, r: 8, done: false }
    const doneWork = { w: 80, r: 5, done: true }
    expect(isWarmupRow(warm)).toBe(true)
    expect(isWarmupRow({ phase: 'warm-up' })).toBe(true)
    expect(isWorkSet(warm)).toBe(false)
    expect(isWorkSet(undoneWork)).toBe(true)
    expect(isPerformed(doneWork)).toBe(true)
    expect(isPerformed(undoneWork)).toBe(false)
    expect(workSets({ sets: [warm, undoneWork, doneWork] })).toEqual([undoneWork, doneWork])
    expect(doneWorkSets({ sets: [warm, undoneWork, doneWork] })).toEqual([doneWork])
    expect(hasWorkSet({ sets: [warm, undoneWork] })).toBe(false)
    expect(hasWorkSet({ sets: [warm, doneWork] })).toBe(true)
  })

  it('cascades weight within the same phase, inserts warmups before work rows, and keeps at least one row on removal', () => {
    const rows = [
      { phase: 'warmup', w: 20, r: 8, done: false },
      { w: 60, r: 8, done: true },
      { w: 60, r: 8, done: false },
    ]
    expect(cascadeWeight(rows, 1, 70).map(s => s.w)).toEqual([20, 60, 70])
    expect(insertWarmupRow(rows, 'reps', { reps: 8 })[1].phase).toBe('warmup')
    expect(removeRowAt([{ w: 60 }], 0)).toHaveLength(1)
    expect(removeRowAt(rows, 1)).toHaveLength(2)
  })
})
