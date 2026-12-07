import { describe, it, expect } from 'vitest'
import {
  plannedMode,
  loggedMode,
  metricRowsForEntry,
  makeRow,
  hasWorkSet,
  columnsFor,
} from './set-row.js'
import { EXDB } from './exercises.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])
const CARDIO = EXDB.find(e => e.bodyPart === 'cardio').id
const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight').id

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
    expect(loggedMode({ weight: 60, r: 8 })).toBe('reps')
    expect(loggedMode({ sec: 45 })).toBe('time')
    expect(loggedMode({ seconds: 45 })).toBe('time')
    expect(loggedMode({ durationSec: 45 })).toBe('time')
    expect(loggedMode({ actualReps: 10 })).toBe('reps')
    expect(loggedMode({ mode: 'amrap', r: 12 })).toBe('reps')
    expect(loggedMode({ min: 20, speed: 8 })).toBe('cardio')
    expect(loggedMode({ unit: 'seconds', weight: 10 })).toBe('time')
    expect(loggedMode({ unit: 'minutes' })).toBe('cardio')
    expect(loggedMode({ mode: 'time', r: 10 })).toBe('time')
    expect(loggedMode({ weight: 20 }, { target: { mode: 'time' } })).toBe('time')
    expect(loggedMode({ mode: 'cardio' }, { target: { mode: 'time' } })).toBe('cardio')
    expect(loggedMode(null)).toBe('reps')
  })

  it('resolves an Entry strictly and returns null when work sets mix modes', () => {
    expect(loggedMode({ sets: [{ weight: 60, r: 8, done: true }] })).toBe('reps')
    expect(loggedMode({ sets: [{ sec: 45, done: true }] })).toBe('time')
    expect(loggedMode({ sets: [{ min: 20, speed: 8, done: true }] })).toBe('cardio')
    expect(loggedMode({
      sets: [
        { phase: 'warmup', sec: 30, done: true },
        { weight: 60, r: 8, done: true },
      ],
    })).toBe('reps')
    expect(loggedMode({
      sets: [
        { weight: 60, r: 8, done: true },
        { sec: 45, weight: 80, done: true },
      ],
    })).toBeNull()
    expect(loggedMode({ target: { mode: 'time' }, sets: [] })).toBe('time')
  })

  it('resolves an Entry headline metric mode in reps > time > cardio order when requested', () => {
    const mixed = {
      sets: [
        { sec: 45, weight: 90, done: true },
        { weight: 60, r: 8, done: true },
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
        { weight: 60, r: 8, done: false },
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
        { phase: 'warmup', weight: 20, r: 10, done: true },
        { weight: 60, r: 8, done: true },
        { weight: 60, r: 8, done: false },
        { sec: 45, weight: 80, done: true },
      ],
    }
    expect(metricRowsForEntry(entry)).toEqual([{ weight: 60, r: 8, done: true }])
    expect(metricRowsForEntry(entry, 'time')).toEqual([{ sec: 45, weight: 80, done: true }])
    expect(metricRowsForEntry(entry, 'cardio')).toEqual([])
    expect(metricRowsForEntry(null)).toEqual([])
  })
})

describe('makeRow and hasWorkSet', () => {
  it('builds reps, time, cardio, and warmup rows from target, prev, or defaults', () => {
    expect(makeRow('reps', { weight: 60, reps: 8 })).toEqual({ weight: 60, r: 8, done: false })
    expect(makeRow('reps', {})).toEqual({ weight: 0, r: 10, done: false })
    expect(makeRow('time', { sec: 30, weight: 10 }, { warmup: true })).toEqual({ sec: 30, weight: 10, done: false, phase: 'warmup' })
    expect(makeRow('cardio', {}, { prev: { min: 15, speed: 9.5 } })).toEqual({ min: 15, speed: 9.5, done: false })
  })

  it('hasWorkSet is true only when at least one non-warmup row is performed', () => {
    const warm = { weight: 20, r: 10, done: true, phase: 'warmup' }
    const undoneWork = { weight: 60, r: 8, done: false }
    const doneWork = { weight: 80, r: 5, done: true }
    expect(hasWorkSet({ sets: [warm, undoneWork] })).toBe(false)
    expect(hasWorkSet({ sets: [warm, doneWork] })).toBe(true)
  })
})

describe('columnsFor', () => {
  const BW = EXDB.find(e => e.eq === 'body weight' && e.bodyPart !== 'cardio').id
  const entry = (id, target = {}, sets = [{ done: false }]) => ({ id, target, sets })
  const cols = (e, opts = {}) => columnsFor(e, builtIns, { unit: 'kg', effort: 'none', ...opts })

  it('reps Entry shows weight then reps', () => {
    const { col1, col2, col3 } = cols(entry(LIFT, { mode: 'reps' }))
    expect(col1).toMatchObject({ f: 'weight', hd: 'Weight (kg)', unit: 'kg', step: 2.5 })
    expect(col2).toMatchObject({ f: 'r', hd: 'Reps' })
    expect(col3).toBeNull()
  })

  it('names the Profile unit in the weight heading', () => {
    expect(cols(entry(LIFT), { unit: 'lb' }).col1).toMatchObject({ hd: 'Weight (lb)', unit: 'lb' })
  })

  it('per-side Entry steps reps by 2 and others by 1', () => {
    expect(cols(entry(LIFT, { side: true })).col2.step).toBe(2)
    expect(cols(entry(LIFT)).col2.step).toBe(1)
  })

  it('time Entry shows seconds then weight', () => {
    const { col1, col2 } = cols(entry(LIFT, { mode: 'time' }))
    expect(col1).toMatchObject({ f: 'sec', hd: 'Seconds', step: 5 })
    expect(col2).toMatchObject({ f: 'weight', hd: 'Weight (kg)' })
  })

  it('cardio Entry shows duration then speed and never an effort column', () => {
    const { col1, col2, col3 } = cols(entry(CARDIO), { effort: 'rir' })
    expect(col1).toMatchObject({ f: 'min', hd: 'Duration (min)', step: 1 })
    expect(col2).toMatchObject({ f: 'speed', hd: 'Speed (km/h)', step: 0.5 })
    expect(col3).toBeNull()
  })

  it('bodyweight Entry with no added load shows reps only', () => {
    const { col1, col2 } = cols(entry(BW))
    expect(col1).toMatchObject({ f: 'r', hd: 'Reps' })
    expect(col2).toBeNull()
  })

  it('bodyweight Entry with added load shows Added weight then reps', () => {
    const { col1, col2 } = cols(entry(BW, {}, [{ done: false, weight: 10 }]))
    expect(col1).toMatchObject({ f: 'weight', hd: 'Added (kg)' })
    expect(col2).toMatchObject({ f: 'r' })
  })

  it('timed bodyweight shows seconds only, then seconds and added weight once load is added', () => {
    expect(cols(entry(BW, { mode: 'time' })).col2).toBeNull()
    const loaded = cols(entry(BW, { mode: 'time' }, [{ done: false, weight: 5 }]))
    expect(loaded.col1.f).toBe('sec')
    expect(loaded.col2).toMatchObject({ f: 'weight', hd: 'Added (kg)' })
  })

  it('an explicit bodyweight flag overrides the catalogue', () => {
    expect(cols(entry(LIFT, { bodyweight: true })).col2).toBeNull()
    expect(cols(entry(BW, { bodyweight: false })).col1).toMatchObject({ f: 'weight', hd: 'Weight (kg)' })
  })

  it('adds the optional effort column to reps Entries only', () => {
    expect(cols(entry(LIFT), { effort: 'rir' }).col3).toMatchObject({ f: 'rir', hd: 'RIR', eff: 'rir', opt: true })
    expect(cols(entry(LIFT), { effort: 'rpe' }).col3).toMatchObject({ f: 'rpe', hd: 'RPE', eff: 'rpe' })
    expect(cols(entry(LIFT, { mode: 'time' }), { effort: 'rir' }).col3).toBeNull()
    expect(cols(entry(LIFT), { effort: 'none' }).col3).toBeNull()
  })
})
