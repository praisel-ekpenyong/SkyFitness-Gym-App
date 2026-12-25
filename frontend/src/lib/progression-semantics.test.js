import { describe, it, expect } from 'vitest'
import { nextPrescription } from './progression.ts'
import { readWorkout, MIN_TIME_SEC } from './progression-stream.ts'
import { tonnage } from './training-log.ts'
import { fatigueOf } from './recovery.ts'
import { EXDB } from './exercises.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id

const work = (w, r) => ({ weight: w, r, done: true })
const unticked = (w, r) => ({ weight: w, r: 0, done: false })
const warmupUnticked = (w, r) => ({ weight: w, r: 0, done: false, phase: 'warmup' })

const finishedWorkout = (day, target, rows) => ({
  date: day,
  entries: [{ id: LIFT, target, sets: rows }]
})
const stateWith = workouts => ({ unit: 'kg', workouts })

const LINEAR = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
const TARGET_3X5 = { sets: 3, reps: 5, weight: 60 }

describe('a finished Entry with zero performed Work sets is a Miss', () => {
  const fallenApart = stateWith([
    finishedWorkout('2026-04-01', TARGET_3X5, [
      warmupUnticked(20, 8),
      unticked(60, 5), unticked(60, 5), unticked(60, 5)
    ])
  ])

  it('judges the untouched Entry as a Miss', () => {
    const session = readWorkout(fallenApart.workouts[0].entries[0], null, null, 'kg', builtIns, null)
    expect(session.hit).toBe(false)
    expect(nextPrescription(fallenApart, LINEAR).kind).toBe('hold')
  })

  it('holds the Prescription at the same weight with a visible Miss outcome', () => {
    const p = nextPrescription(fallenApart, LINEAR)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(60)
    expect(p.why[0]).toMatch(/^Stay at .*every rep this time/)
  })

  it('earns a Deload Prescription after three fallen-apart Workouts in a row', () => {
    const S = stateWith([1, 2, 3].map(i => finishedWorkout(
      '2026-04-0' + i, TARGET_3X5,
      [unticked(60, 5), unticked(60, 5), unticked(60, 5)]
    )))
    const p = nextPrescription(S, LINEAR)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(55)
    expect(p.why[0]).toMatch(/Drop to/)
    expect(p.why[0]).toMatch(/tough workouts in a row/)
  })
})

describe('a frozen Target and Prescription read in the Profile unit after a switch (ADR 0031)', () => {
  const inKg = { ...finishedWorkout('2026-04-01', TARGET_3X5, [unticked(62.5, 5), unticked(62.5, 5), unticked(62.5, 5)]), unit: 'kg' }
  inKg.entries[0].prescribed = { kind: 'up', weight: 62.5 }
  const S = { unit: 'lb', workouts: [inKg] }
  const LINEAR_LB = { ...LINEAR, weight: 132.3 }

  it('holds a fallen-apart Entry at its converted Prescription, in pounds', () => {
    const p = nextPrescription(S, LINEAR_LB)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(140)
  })
})

describe('unticked Warm-up sets never count as a Miss', () => {
  it('an Entry of Warm-up sets only is not a session at all', () => {
    const S = stateWith([
      finishedWorkout('2026-04-01', TARGET_3X5, [warmupUnticked(20, 8), warmupUnticked(25, 6)])
    ])
    expect(nextPrescription(S, LINEAR).kind).toBe('first')
  })

  it('an unticked Warm-up set beside clean Work sets leaves the Hit intact', () => {
    const s = readWorkout({
      id: LIFT, target: TARGET_3X5,
      sets: [warmupUnticked(20, 8), work(60, 5), work(60, 5), work(60, 5)]
    }, null, null, 'kg', builtIns, null)
    expect(s.hit).toBe(true)
  })
})

describe('bonus Work sets never flip a Hit to a Miss', () => {
  const cleanPlusBonus = stateWith([
    finishedWorkout('2026-04-01', TARGET_3X5, [work(60, 5), work(60, 5), work(60, 5), work(50, 4)])
  ])

  it('judges only the first N planned Work sets, so the Hit stands', () => {
    expect(readWorkout(cleanPlusBonus.workouts[0].entries[0], null, null, 'kg', builtIns, null).hit).toBe(true)
  })

  it('advances the Prescription from the planned work with a visible Hit outcome', () => {
    const p = nextPrescription(cleanPlusBonus, LINEAR)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(62.5)
    expect(p.why[0]).toMatch(/every rep/)
  })

  it('still counts the bonus Work set toward volume and fatigue', () => {
    const w = cleanPlusBonus.workouts[0]
    expect(tonnage({ unit: 'kg' }, w)).toBe(3 * 60 * 5 + 50 * 4)
    const plain = stateWith([
      finishedWorkout('2026-04-01', TARGET_3X5, [work(60, 5), work(60, 5), work(60, 5)])
    ])
    const now = Date.parse('2026-04-01T12:00:00Z')
    const peak = f => Math.max(...Object.values(f))
    expect(peak(fatigueOf(cleanPlusBonus.workouts, now, builtIns)))
      .toBeGreaterThan(peak(fatigueOf(plain.workouts, now, builtIns)))
  })
})

describe('added-set growth resumes from the current Routine target', () => {
  it('cutting sets in the Routine starts a new Target shape at the new plan', () => {
    const S = stateWith([
      finishedWorkout('2026-04-01', { sets: 4, reps: 15 }, [work(0, 15), work(0, 15), work(0, 15), work(0, 15)])
    ])
    const cutPlan = { id: LIFT, sets: 2, reps: 10, repsMax: 15, weight: 0, prog: 'linear' }
    const p = nextPrescription(S, cutPlan)
    expect(p.kind).toBe('first')
  })

  it('freestyle added-set growth ignores bonus sets: resumes from the judged count, not the history high', () => {
    const S = stateWith([
      finishedWorkout('2026-04-01', { sets: 3, reps: 15 }, [work(0, 15), work(0, 15), work(0, 15), work(0, 15)])
    ])
    const p = nextPrescription(S, { id: LIFT, weight: 0, repsMax: 15, prog: 'linear' })
    expect(p.kind).toBe('up')
    expect(p.sets).toBe(4)
  })
})


describe('a Deload that cannot reduce reads as a hold', () => {
  it('already-minimum iron holds instead of a same-weight Deload', () => {
    const tiny = { sets: 3, reps: 5, weight: 2.5 }
    const S = stateWith([1, 2, 3].map(i => finishedWorkout(
      '2026-04-0' + i, tiny, [work(2.5, 1), work(2.5, 1), work(2.5, 1)]
    )))
    const p = nextPrescription(S, { id: LIFT, sets: 3, reps: 5, weight: 2.5, prog: 'linear' })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
    expect(p.why[0]).toMatch(/lightest weight/)
  })

  it('already-minimum time holds instead of a same-seconds Deload', () => {
    const target = { sets: 2, sec: MIN_TIME_SEC, mode: 'time' }
    const short = [{ sec: 2, weight: 0, done: true }, { sec: 2, weight: 0, done: true }]
    const S = stateWith([1, 2, 3].map(i => ({ date: '2026-04-0' + i, entries: [{ id: LIFT, target, sets: short }] })))
    const p = nextPrescription(S, { id: LIFT, mode: 'time', sets: 2, sec: MIN_TIME_SEC, prog: 'time' })
    expect(p.kind).toBe('hold')
    expect(p.sec).toBe(MIN_TIME_SEC)
  })
})

describe('hand-edited zero goals clamp to safe minimums', () => {
  it('a zeroed time target never yields an empty Prescription', () => {
    const target = { sets: 2, sec: 0, mode: 'time' }
    const held = [{ sec: 30, weight: 0, done: true }, { sec: 30, weight: 0, done: true }]
    const S = stateWith([{ date: '2026-04-01', entries: [{ id: LIFT, target, sets: held }] }])
    const p = nextPrescription(S, { id: LIFT, mode: 'time', sets: 2, sec: 0, prog: 'time' })
    expect(p.kind).toBe('hold')
    expect(p.sec).toBeGreaterThanOrEqual(MIN_TIME_SEC)
  })

  it('zeroed double-progression targets never yield an empty Prescription', () => {
    const S = stateWith([
      finishedWorkout('2026-04-01', { sets: 3, reps: 8 }, [work(40, 6), work(40, 6), work(40, 6)])
    ])
    const p = nextPrescription(S, { id: LIFT, sets: 3, reps: 0, repsMin: 0, weight: 40, prog: 'double' })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
    expect(p.reps).toBeGreaterThanOrEqual(1)
  })

  it('a zeroed bodyweight target holds at least a single rep', () => {
    const S = stateWith([
      finishedWorkout('2026-04-01', { sets: 3, reps: 0 }, [work(0, 5), work(0, 5), work(0, 4)])
    ])
    const p = nextPrescription(S, { id: LIFT, sets: 3, reps: 0, weight: 0, prog: 'linear' })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(0)
    expect(p.reps).toBeGreaterThanOrEqual(1)
  })
})

describe('a Set stamped in another unit from its Entry', () => {
  it('reads the session weight from the row stamp, the Target from the Entry stamp', () => {
    const w = { ...finishedWorkout('2026-04-01', TARGET_3X5, [work(100, 5), work(100, 5), work(100, 5)].map(s => ({ ...s, unit: 'lb' }))), unit: 'lb' }
    w.entries[0].unit = 'kg'
    const session = readWorkout(w.entries[0], null, w, 'kg', builtIns, null)
    expect(session.weight).toBe(45)
    expect(nextPrescription({ unit: 'kg', workouts: [w] }, LINEAR)).toMatchObject({ kind: 'up', weight: 47.5 })

    const missed = { ...finishedWorkout('2026-04-01', TARGET_3X5, [unticked(100, 5), unticked(100, 5), unticked(100, 5)].map(s => ({ ...s, unit: 'lb' }))), unit: 'lb' }
    missed.entries[0].unit = 'kg'
    expect(nextPrescription({ unit: 'kg', workouts: [missed] }, LINEAR)).toMatchObject({ kind: 'hold', weight: 60 })
  })
})

describe('a bodyweight session with no plan reps is judged on the reps it targeted', () => {
  it('holds at the logged session\'s target, not the config\'s lower reps', () => {
    const cfg = { id: 'push-up', mode: 'reps', reps: 6, weight: 0, bodyweight: true, sets: 3, prog: 'linear' }
    const entry = {
      id: 'push-up',
      target: { id: 'push-up', mode: 'reps', reps: 10, weight: 0, sets: 3, prog: 'linear' },
      sets: Array.from({ length: 3 }, () => ({ r: 8, weight: 0, done: true }))
    }
    const S = { unit: 'kg', workouts: [{ id: 'w1', date: '2026-11-20', start: 0, end: 1, name: '', bw: null, unit: 'kg', routineId: null, entries: [entry] }] }
    expect(nextPrescription(S, cfg)).toMatchObject({ kind: 'hold', reps: 10 })
  })
})
