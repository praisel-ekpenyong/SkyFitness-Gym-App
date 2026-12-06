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

describe('columnsFor', () => {
  const BW = EXDB.find(e => e.eq === 'body weight' && e.bp !== 'cardio').id
  const entry = (id, target = {}, sets = [{ done: false }]) => ({ id, target, sets })
  const cols = (e, opts = {}) => columnsFor(e, builtIns, { unit: 'kg', effort: 'none', ...opts })
  const shape = c => c && { f: c.f, step: c.step, dec: c.dec, hd: c.hd, hdArg: c.hdArg, unit: c.unit, unitKey: !!c.unitKey }

  it('reps Entry shows a weight column then a reps column', () => {
    const { col1, col2, col3 } = cols(entry(LIFT, { mode: 'reps' }))
    expect(shape(col1)).toEqual({ f: 'w', step: 2.5, dec: true, hd: 'Weight ({0})', hdArg: 'kg', unit: 'kg', unitKey: false })
    expect(shape(col2)).toEqual({ f: 'r', step: 1, dec: false, hd: 'Reps', hdArg: undefined, unit: 'reps', unitKey: true })
    expect(col3).toBeNull()
  })

  it('uses the pound unit in the weight heading', () => {
    expect(cols(entry(LIFT), { unit: 'lb' }).col1).toMatchObject({ hdArg: 'lb', unit: 'lb' })
  })

  it('per-side Entry steps reps by 2', () => {
    expect(cols(entry(LIFT, { side: true })).col2.step).toBe(2)
  })

  it('time Entry shows seconds then weight', () => {
    const { col1, col2 } = cols(entry(LIFT, { mode: 'time' }))
    expect(shape(col1)).toEqual({ f: 'sec', step: 5, dec: false, hd: 'Seconds', hdArg: undefined, unit: 'sec', unitKey: true })
    expect(col2).toMatchObject({ f: 'w', hd: 'Weight ({0})' })
  })

  it('cardio Entry shows duration then speed and never an effort column', () => {
    const { col1, col2, col3 } = cols(entry(CARDIO), { effort: 'rir' })
    expect(shape(col1)).toEqual({ f: 'min', step: 1, dec: false, hd: 'Duration (min)', hdArg: undefined, unit: 'min', unitKey: true })
    expect(shape(col2)).toEqual({ f: 'speed', step: 0.5, dec: true, hd: 'Speed (km/h)', hdArg: undefined, unit: 'km/h', unitKey: true })
    expect(col3).toBeNull()
  })

  it('bodyweight Entry with no added load shows reps only', () => {
    const { col1, col2 } = cols(entry(BW))
    expect(col1).toMatchObject({ f: 'r', hd: 'Reps' })
    expect(col2).toBeNull()
  })

  it('bodyweight Entry with added load shows Added weight then reps', () => {
    const { col1, col2 } = cols(entry(BW, {}, [{ done: false, w: 10 }]))
    expect(col1).toMatchObject({ f: 'w', hd: 'Added ({0})', hdArg: 'kg' })
    expect(col2).toMatchObject({ f: 'r' })
  })

  it('timed bodyweight shows seconds only, and seconds then added weight once load is added', () => {
    expect(cols(entry(BW, { mode: 'time' })).col2).toBeNull()
    const loaded = cols(entry(BW, { mode: 'time' }, [{ done: false, w: 5 }]))
    expect(loaded.col1.f).toBe('sec')
    expect(loaded.col2).toMatchObject({ f: 'w', hd: 'Added ({0})' })
  })

  it('an explicit bodyweight flag overrides the catalogue', () => {
    expect(cols(entry(LIFT, { bodyweight: true })).col2).toBeNull()
    expect(cols(entry(BW, { bodyweight: false })).col1).toMatchObject({ f: 'w', hd: 'Weight ({0})' })
  })

  it('adds the optional effort column to reps Entries only', () => {
    expect(cols(entry(LIFT), { effort: 'rir' }).col3).toEqual({
      f: 'rir', hd: 'RIR', step: 0.5, min: 0, max: 10, eff: 'rir', dec: true, opt: true, unit: 'RIR', unitKey: true,
    })
    expect(cols(entry(LIFT), { effort: 'rpe' }).col3).toMatchObject({ f: 'rpe', eff: 'rpe', min: 6 })
    expect(cols(entry(LIFT, { mode: 'time' }), { effort: 'rir' }).col3).toBeNull()
    expect(cols(entry(LIFT), { effort: 'none' }).col3).toBeNull()
  })
})
