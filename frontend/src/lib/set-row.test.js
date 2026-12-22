import { describe, it, expect } from 'vitest'
import {
  plannedMode,
  loggedMode,
  metricRowsForEntry,
  makeRow,
  hasWorkSet,
  columnsFor,
  isWarmupRow,
  cascadeWeight,
  insertWarmupRow,
  removeRowAt,
} from './set-row.ts'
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

describe('loggedMode: reading messy rows', () => {
  it('reads a mode or unit token regardless of case and spacing', () => {
    expect(loggedMode({ mode: '  TIME ', weight: 5 })).toBe('time')
    expect(loggedMode({ unit: ' Seconds ', r: 5 })).toBe('time')
    expect(loggedMode({ unit: ' Minutes ', r: 5 })).toBe('cardio')
    for (const unit of ['rep', 'reps', 'Repetition', 'repetitions']) {
      expect(loggedMode({ unit, sec: 30 })).toBe('reps')
    }
  })

  it('treats amrap as reps even when the row also has a duration', () => {
    expect(loggedMode({ mode: ' AMRAP ', sec: 30 })).toBe('reps')
  })

  it('reads a row with one cardio field as cardio before any reps or seconds field', () => {
    expect(loggedMode({ min: 20 })).toBe('cardio')
    expect(loggedMode({ speed: 8 })).toBe('cardio')
    expect(loggedMode({ min: 10, r: 5, sec: 30 })).toBe('cardio')
  })

  it('reads a row with seconds as time before a reps field', () => {
    expect(loggedMode({ sec: 30, r: 5 })).toBe('time')
  })

  it('reads reps from any one of the reps fields', () => {
    expect(loggedMode({ r: 5 })).toBe('reps')
    expect(loggedMode({ reps: 5 })).toBe('reps')
    expect(loggedMode({ actualReps: 5 })).toBe('reps')
  })

  it('falls back to reps for a row with no fields it recognises', () => {
    expect(loggedMode({})).toBe('reps')
  })

  it('reads an Entry with no sets and no Target as reps', () => {
    expect(loggedMode({ target: null, sets: [] })).toBe('reps')
  })

  it('reads an Entry with no sets from the fields of its Target', () => {
    expect(loggedMode({ target: { min: 20 }, sets: [] })).toBe('cardio')
  })

  it('accepts null options for a row and for an Entry', () => {
    expect(loggedMode({ sec: 30 }, null)).toBe('time')
    expect(loggedMode({ sets: [{ sec: 30, done: true }] }, null)).toBe('time')
  })
})

describe('isWarmupRow', () => {
  it('reads the phase regardless of case, spacing and spelling', () => {
    for (const phase of ['warmup', ' Warmup ', 'WARM-UP', 'warm_up']) {
      expect(isWarmupRow({ phase })).toBe(true)
    }
    for (const phase of ['work', 'warm up', undefined, 3]) {
      expect(isWarmupRow({ phase })).toBe(false)
    }
    expect(isWarmupRow(null)).toBe(false)
  })
})

describe('cascadeWeight', () => {
  const work = (weight, done = false) => ({ weight, r: 5, done })
  const warm = (weight, done = false) => ({ weight, r: 5, done, phase: 'warmup' })

  it('sets the weight on every later unperformed row of the same phase and leaves the rest', () => {
    const rows = [work(60), work(60), work(60, true), warm(20), work(60)]
    const out = cascadeWeight(rows, 0, 100)
    expect(out.map(r => r.weight)).toEqual([60, 100, 60, 20, 100])
  })

  it('does not touch the row it starts from or earlier rows', () => {
    const rows = [work(60), work(60), work(60)]
    expect(cascadeWeight(rows, 1, 100).map(r => r.weight)).toEqual([60, 60, 100])
  })

  it('cascades a warm-up row only to later warm-up rows', () => {
    const rows = [warm(20), work(60), warm(20), warm(20, true)]
    expect(cascadeWeight(rows, 0, 30).map(r => r.weight)).toEqual([20, 60, 30, 20])
  })

  it('clears the weight when the value is empty', () => {
    const out = cascadeWeight([work(60), work(60)], 0, null)
    expect(out[1]).not.toHaveProperty('weight')
    expect(out[1].r).toBe(5)
  })

  it('leaves the rows it was given as they were', () => {
    const rows = [work(60), work(60)]
    cascadeWeight(rows, 0, 100)
    expect(rows.map(r => r.weight)).toEqual([60, 60])
  })
})

describe('insertWarmupRow', () => {
  const work = weight => ({ weight, r: 5, done: false })

  it('puts a warm-up row before the first work row, seeded from the row above it', () => {
    const rows = [{ weight: 20, r: 8, done: false, phase: 'warmup' }, work(60), work(80)]
    const out = insertWarmupRow(rows, 'reps')
    expect(out).toHaveLength(4)
    expect(out[1]).toEqual({ weight: 20, r: 8, done: false, phase: 'warmup' })
    expect(out[2]).toEqual(work(60))
  })

  it('seeds a warm-up before the first row from the last row', () => {
    const out = insertWarmupRow([work(60), work(80)], 'reps')
    expect(out[0]).toEqual({ weight: 80, r: 5, done: false, phase: 'warmup' })
    expect(out.slice(1)).toEqual([work(60), work(80)])
  })

  it('appends when every row is a warm-up', () => {
    const rows = [{ weight: 20, r: 8, done: false, phase: 'warmup' }, { weight: 30, r: 6, done: false, phase: 'warmup' }]
    const out = insertWarmupRow(rows, 'reps')
    expect(out).toHaveLength(3)
    expect(out.slice(0, 2)).toEqual(rows)
    expect(out[2]).toEqual({ weight: 30, r: 6, done: false, phase: 'warmup' })
  })

  it('builds a default warm-up when there are no rows, from the Target', () => {
    expect(insertWarmupRow([], 'reps', { weight: 40, reps: 6 })).toEqual([{ weight: 40, r: 6, done: false, phase: 'warmup' }])
    expect(insertWarmupRow([], 'reps')).toEqual([{ weight: 0, r: 10, done: false, phase: 'warmup' }])
  })

  it('leaves the rows it was given as they were', () => {
    const rows = [work(60)]
    insertWarmupRow(rows, 'reps')
    expect(rows).toEqual([work(60)])
  })
})

describe('removeRowAt', () => {
  it('removes the row at the index', () => {
    expect(removeRowAt([{ a: 1 }, { a: 2 }], 0)).toEqual([{ a: 2 }])
    expect(removeRowAt([{ a: 1 }, { a: 2 }, { a: 3 }], 1)).toEqual([{ a: 1 }, { a: 3 }])
  })

  it('keeps the last row, handing back a copy', () => {
    const rows = [{ a: 1 }]
    const out = removeRowAt(rows, 0)
    expect(out).toEqual([{ a: 1 }])
    expect(out).not.toBe(rows)
  })

  it('leaves the rows it was given as they were', () => {
    const rows = [{ a: 1 }, { a: 2 }]
    removeRowAt(rows, 0)
    expect(rows).toHaveLength(2)
  })
})

describe('columnsFor: input kind and bodyweight loads', () => {
  const BW = EXDB.find(e => e.eq === 'body weight' && e.bodyPart !== 'cardio').id
  const cols = (e, opts = {}) => columnsFor(e, builtIns, { unit: 'kg', effort: 'none', ...opts })

  it('lets weight and speed take decimals and reps, seconds and minutes whole numbers', () => {
    const reps = cols({ id: LIFT, target: {}, sets: [{ done: false }] }, { effort: 'rir' })
    expect(reps.col1.dec).toBe(true)
    expect(reps.col2.dec).toBe(false)
    expect(reps.col3.dec).toBe(true)
    const time = cols({ id: LIFT, target: { mode: 'time' }, sets: [{ done: false }] })
    expect(time.col1.dec).toBe(false)
    expect(time.col2.dec).toBe(true)
    const cardio = cols({ id: CARDIO, target: {}, sets: [{ done: false }] })
    expect(cardio.col1.dec).toBe(false)
    expect(cardio.col2.dec).toBe(true)
  })

  it('shows added weight when any set, not only every set, carries load', () => {
    const entry = { id: BW, target: {}, sets: [{ done: false, weight: 0 }, { done: false, weight: 10 }] }
    expect(cols(entry).col1).toMatchObject({ f: 'weight', hd: 'Added (kg)' })
  })

  it('names the unit under every column heading', () => {
    const reps = cols({ id: LIFT, target: { mode: 'reps' }, sets: [{ done: false }] }, { effort: 'rir' })
    expect(reps.col1).toMatchObject({ f: 'weight', hd: 'Weight (kg)', unit: 'kg' })
    expect(reps.col2).toMatchObject({ f: 'r', hd: 'Reps', unit: 'reps' })
    expect(reps.col3).toMatchObject({ f: 'rir', hd: 'RIR', unit: 'RIR' })

    const time = cols({ id: LIFT, target: { mode: 'time' }, sets: [{ done: false }] })
    expect(time.col1).toMatchObject({ f: 'sec', hd: 'Seconds', unit: 'sec' })
    expect(time.col2).toMatchObject({ f: 'weight', hd: 'Weight (kg)', unit: 'kg' })

    const cardio = cols({ id: CARDIO, target: {}, sets: [{ done: false }] })
    expect(cardio.col1).toMatchObject({ f: 'min', hd: 'Duration (min)', unit: 'min' })
    expect(cardio.col2).toMatchObject({ f: 'speed', hd: 'Speed (km/h)', unit: 'km/h' })
  })
})

describe('loggedMode: reps fields on the Target win over a timed set', () => {
  it('reads any one reps field on the Target as reps mode', () => {
    expect(loggedMode({ sec: 30 }, { target: { reps: 5 } })).toBe('reps')
    expect(loggedMode({ sec: 30 }, { target: { r: 5 } })).toBe('reps')
    expect(loggedMode({ sec: 30 }, { target: { actualReps: 5 } })).toBe('reps')
  })

  it('reads an Entry-shaped object with only a Target by that Target', () => {
    expect(loggedMode({ target: { mode: 'time' } })).toBe('time')
    expect(loggedMode({ target: { sec: 30 } })).toBe('time')
  })
})
