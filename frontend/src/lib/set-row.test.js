import { describe, it, expect } from 'vitest'
import {
  plannedMode,
  loggedMode,
  metricRowsForEntry,
  makeRow,
  hasWorkSet,
} from './set-row.js'
import { EXDB } from './exercises.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])
const CARDIO = EXDB.find(e => e.bp === 'cardio').id
const LIFT = EXDB.find(e => e.bp !== 'cardio' && e.eq !== 'body weight').id

describe('plannedMode', () => {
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
    expect(metricRowsForEntry(null)).toEqual([])
  })
})

describe('makeRow and hasWorkSet', () => {
  it('builds reps, time, cardio, and warmup rows from target, prev, or defaults', () => {
    expect(makeRow('reps', { weight: 60, reps: 8 })).toEqual({ w: 60, r: 8, done: false })
    expect(makeRow('reps', {})).toEqual({ w: 0, r: 10, done: false })
    expect(makeRow('time', { sec: 30, weight: 10 }, { warmup: true })).toEqual({ sec: 30, w: 10, done: false, phase: 'warmup' })
    expect(makeRow('cardio', {}, { prev: { min: 15, speed: 9.5 } })).toEqual({ min: 15, speed: 9.5, done: false })
  })

  it('hasWorkSet is true only when at least one non-warmup row is performed', () => {
    const warm = { w: 20, r: 10, done: true, phase: 'warmup' }
    const undoneWork = { w: 60, r: 8, done: false }
    const doneWork = { w: 80, r: 5, done: true }
    expect(hasWorkSet({ sets: [warm, undoneWork] })).toBe(false)
    expect(hasWorkSet({ sets: [warm, doneWork] })).toBe(true)
  })
})
