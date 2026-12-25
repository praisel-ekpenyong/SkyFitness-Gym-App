import { describe, it, expect } from 'vitest'
import { nextPrescription, DELOAD_AFTER } from './progression.ts'
import { readWorkout, MIN_TIME_SEC } from './progression-stream.ts'
import { act } from './active-workout.ts'
import { EXDB } from './exercises.ts'
import { catalogueOf } from './catalogue.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const builtIns = catalogueOf([])


const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id
const DOUBLE = { id: LIFT, sets: 3, reps: 12, repsMin: 10, weight: 40, prog: 'double' }
const REP_TARGET = { sets: 3, reps: 12, weight: 40 }

const work = (w, r) => ({ weight: w, r, done: true })
const held = (sec, done = true) => ({ sec, weight: 0, done })
const rowsOf = (w, r) => [work(w, r), work(w, r), work(w, r)]

const session = ({ d = '2026-01-01', target = REP_TARGET, rows, prescribed, routineId = null } = {}) => ({
  date: d,
  routineId,
  entries: [{ id: LIFT, target, prescribed, sets: rows }]
})
const state = (workouts, extra = {}) => ({ schemaVersion: SCHEMA_VERSION, unit: 'kg', workouts, ...extra })
const repeat = (n, make) => Array.from({ length: n }, (_, i) => make(i))
const day = i => `2026-01-${String(i + 1).padStart(2, '0')}`
const begin = (S, routineId, d) => {
  act(S, { type: 'begin', routineId })
  S.active.date = d
  return S.active
}
const finish = S => act(S, { type: 'finish' }).result.workout

describe('progression streams', () => {
  it('does not let a different Target top feed a double-progression stream', () => {
    const S = state([
      session({ target: { sets: 3, reps: 5, weight: 60 }, rows: rowsOf(60, 5) })
    ])
    const p = nextPrescription(S, { ...DOUBLE, weight: 60 })
    expect(p.kind).toBe('first')
  })

  it('does not let another Routine\'s heavy history seed a new light stream', () => {
    const light = { id: 'light', name: 'Light', ex: [{ ...DOUBLE, weight: 40 }] }
    const heavy = { id: 'heavy', name: 'Heavy', ex: [] }
    const S = state([
      { date: '2026-01-01', routineId: 'heavy', entries: [{
        id: LIFT,
        target: { sets: 3, reps: 5, weight: 100 },
        sets: rowsOf(100, 5),
      }] },
    ], {
      routines: [light, heavy],
      exWeights: { [LIFT]: { weight: 100, date: '2026-01-01' } },
    })

    const A = begin(S, 'light', '2026-01-02')
    expect(A.entries[0].plan.kind).toBe('first')
    expect(A.entries[0].sets.map(s => s.weight)).toEqual([40, 40, 40])
    expect(A.entries[0].sets.map(s => s.r)).toEqual([12, 12, 12])
  })

  it('seeds a new Target shape from the same Routine\'s last working weight, at the plan top', () => {
    const routine = { id: 'r1', name: 'Push', ex: [{ ...DOUBLE, weight: 40 }] }
    const S = state([
      { date: '2026-01-01', routineId: 'r1', entries: [{
        id: LIFT,
        target: { sets: 3, reps: 10, weight: 45 },
        sets: rowsOf(45, 10),
      }] },
    ], { routines: [routine] })

    const A = begin(S, 'r1', '2026-01-02')
    expect(A.entries[0].plan.kind).toBe('first')
    expect(A.entries[0].sets.map(s => s.weight)).toEqual([45, 45, 45])
    expect(A.entries[0].sets.map(s => s.r)).toEqual([12, 12, 12])
  })

  it('does not start a new stream when only the rep-range bottom changes', () => {
    const S = state([
      session({
        target: { sets: 3, reps: 12, repsMin: 8, weight: 40 },
        rows: rowsOf(40, 10),
      })
    ])
    const p = nextPrescription(S, { ...DOUBLE, repsMin: 6 })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
    expect(p.reps).toBe(11)
  })

  it('a policy change on the same Target shape still reads the stream', () => {
    const S = state([session({ rows: rowsOf(40, 12) })])
    const p = nextPrescription(S, { id: LIFT, sets: 3, reps: 12, weight: 40, prog: 'linear' })
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(42.5)
  })
})

describe('the bodyweight carve-out reads the Bodyweight exercise flag, not a saved weight of 0', () => {
  const BAR = EXDB.find(e => e.eq === 'barbell' && e.bodyPart === 'chest').id
  const logged = (routineId, id, target, rows) => ({ date: '2026-01-01', routineId, entries: [{ id, target, sets: rows }] })
  const HYP = { id: BAR, sets: 3, reps: 12, repsMin: 8, weight: 0, prog: 'double' }
  const STR = { id: BAR, sets: 3, reps: 5, weight: 0, prog: 'linear' }
  const routines = [{ id: 'hyp', name: 'Hypertrophy', ex: [HYP] }, { id: 'str', name: 'Strength', ex: [STR] }]

  it('reads two streams for a barbell exercise saved at weight 0, at 3 x 8-12 in one Routine and 3 x 5 in another', () => {
    const afterHyp = state([logged('hyp', BAR, { sets: 3, reps: 12, repsMin: 8, weight: 0 }, rowsOf(40, 12))], { routines })
    expect(nextPrescription(afterHyp, STR, routines[1]).kind).toBe('first')

    const afterStr = state([logged('str', BAR, { sets: 3, reps: 5, weight: 0 }, rowsOf(60, 5))], { routines })
    expect(nextPrescription(afterStr, HYP, routines[0]).kind).toBe('first')
  })

  it('still reads that barbell exercise\'s own stream when the Target shape matches', () => {
    const S = state([logged('hyp', BAR, { sets: 3, reps: 12, repsMin: 8, weight: 0 }, rowsOf(40, 12))], { routines })
    const p = nextPrescription(S, HYP, routines[0])
    expect(p.kind).toBe('up')
    expect(p.weight).toBeGreaterThan(40)
    expect(p.reps).toBe(8)
  })

  it('puts a loaded catalogue exercise flagged bodyweight in the carve-out', () => {
    const S = state([logged(null, BAR, { sets: 3, reps: 15 }, rowsOf(0, 15))])
    const p = nextPrescription(S, { id: BAR, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' })
    expect(p).toMatchObject({ kind: 'up', weight: 0, reps: 10, sets: 4 })
  })

  it('keeps the full shape for a bodyweight catalogue exercise switched to loaded, even at weight 0', () => {
    const S = state([logged(null, LIFT, { sets: 3, reps: 15 }, rowsOf(0, 15))])
    expect(nextPrescription(S, { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: false, prog: 'linear' }).kind).toBe('first')
    expect(nextPrescription(S, { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, prog: 'linear' }))
      .toMatchObject({ kind: 'up', weight: 0, reps: 10, sets: 4 })
  })

  it('keeps the full shape for a bodyweight exercise trained with a belt', () => {
    const S = state([logged(null, LIFT, { sets: 3, reps: 15, weight: 10 }, rowsOf(10, 15))])
    expect(nextPrescription(S, { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 10, prog: 'linear' }).kind).toBe('first')
  })
})

describe('double progression runs', () => {
  it('deloads only after four no-progress sessions following the baseline', () => {
    expect(DELOAD_AFTER.double).toBe(4)
    const four = state(repeat(4, i => session({ date: day(i), rows: rowsOf(40, 10) })))
    expect(nextPrescription(four, DOUBLE).kind).toBe('hold')

    const five = state(repeat(5, i => session({ date: day(i), rows: rowsOf(40, 10) })))
    const p = nextPrescription(five, DOUBLE)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(35)
    expect(p.reps).toBe(10)
  })

  it('following a deload builds up instead of cascading', () => {
    const workouts = repeat(5, i => session({ date: day(i), rows: rowsOf(40, 10) }))
    const S = state(workouts)

    const deload = nextPrescription(S, DOUBLE)
    expect(deload).toMatchObject({ kind: 'deload', weight: 35, reps: 10 })

    S.workouts = [...S.workouts, session({ date: '2026-01-06', rows: rowsOf(35, 10), prescribed: deload })]
    const next = nextPrescription(S, DOUBLE)
    expect(next.kind).toBe('hold')
    expect(next.weight).toBe(35)
    expect(next.reps).toBe(11)

    S.workouts = [...S.workouts, session({ date: '2026-01-07', rows: rowsOf(35, 11), prescribed: next })]
    const next2 = nextPrescription(S, DOUBLE)
    expect(next2.kind).toBe('hold')
    expect(next2.weight).toBe(35)
    expect(next2.reps).toBe(12)

    S.workouts = [...S.workouts, session({ date: '2026-01-08', rows: rowsOf(35, 12), prescribed: next2 })]
    const next3 = nextPrescription(S, DOUBLE)
    expect(next3.kind).toBe('up')
    expect(next3.weight).toBe(37.5)
    expect(next3.reps).toBe(10)
  })

  it('climbs a wide range without deloading before the top', () => {
    const wide = { ...DOUBLE, reps: 14 }
    const target = { sets: 3, reps: 14, weight: 40 }
    const S = state([10, 11, 12, 13].map((r, i) => session({
      date: day(i), target, rows: rowsOf(40, r),
    })))
    const p = nextPrescription(S, wide)
    expect(p.kind).toBe('hold')
    expect(p.reps).toBe(14)

    S.workouts = [...S.workouts, session({ date: '2026-01-05', target, rows: rowsOf(40, 14) })]
    const top = nextPrescription(S, wide)
    expect(top.kind).toBe('up')
    expect(top.weight).toBe(42.5)
    expect(top.reps).toBe(10)
  })

  it('holds at the lightest load with an honest message instead of a fake deload', () => {
    const S = state(repeat(5, i => session({
      date: day(i),
      target: { sets: 3, reps: 5, weight: 2.5 },
      rows: rowsOf(2.5, 1),
    })))
    const p = nextPrescription(S, { ...DOUBLE, reps: 5, repsMin: 3, weight: 2.5 })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
    expect(p.reps).toBe(3)
    expect(p.why[0]).toMatch(/lightest weight/)
  })

  it('keeps readWorkout.hit as "reached the Target top"', () => {
    const s = readWorkout(session({ rows: rowsOf(40, 11) }).entries[0], null, null, 'kg', builtIns, null)
    expect(s.hit).toBe(false)
    expect(s.weakest).toBe(11)
  })

  it('holds at the prescribed deload weight when the deload session was not performed', () => {
    const S = state(repeat(5, i => session({ date: day(i), rows: rowsOf(40, 10) })))
    const deload = nextPrescription(S, DOUBLE)
    expect(deload).toMatchObject({ kind: 'deload', weight: 35, reps: 10 })

    S.workouts = [...S.workouts, session({
      date: '2026-01-06',
      rows: [
        { weight: 20, r: 5, done: true, phase: 'warmup' },
        { weight: 35, r: 10, done: false },
        { weight: 35, r: 10, done: false },
        { weight: 35, r: 10, done: false },
      ],
      prescribed: deload,
    })]

    const p = nextPrescription(S, DOUBLE)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(35)
    expect(p.reps).toBe(10)
  })
})

describe('linear deload runs', () => {
  const LINEAR = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const target = { sets: 3, reps: 5, weight: 60 }
  const miss = (w, d, prescribed) => session({ d, target, rows: rowsOf(w, 3), prescribed })

  it('a Miss on the first session after a Deload does not cascade', () => {
    const S = state(repeat(3, i => miss(60, day(i), { kind: 'hold', weight: 60 })))
    const deload = nextPrescription(S, LINEAR)
    expect(deload).toMatchObject({ kind: 'deload', weight: 55 })

    S.workouts = [...S.workouts, miss(55, '2026-01-04', deload)]
    const p = nextPrescription(S, LINEAR)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(55)
  })

  it('still deloads after three further Misses at the reduced load', () => {
    const S = state(repeat(3, i => miss(60, day(i), { kind: 'hold', weight: 60 })))
    const deload = nextPrescription(S, LINEAR)
    S.workouts = [...S.workouts, miss(55, '2026-01-04', deload)]

    S.workouts = [...S.workouts, miss(55, '2026-01-05', { kind: 'hold', weight: 55 })]
    S.workouts = [...S.workouts, miss(55, '2026-01-06', { kind: 'hold', weight: 55 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('hold')

    S.workouts = [...S.workouts, miss(55, '2026-01-07', { kind: 'hold', weight: 55 })]
    const p = nextPrescription(S, LINEAR)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(50)
  })

  it('starts a new Run at a new load for Entries that kept only their next Prescription', () => {
    const logged = (w, i) => ({
      date: day(i), routineId: 'r1',
      entries: [{ id: LIFT, target, plan: { kind: 'hold', weight: w }, sets: rowsOf(w, 3) }],
    })
    const S = /** @type {any} */ (state([60, 60, 60, 55, 55, 55].map(logged)))
    expect(nextPrescription(S, /** @type {any} */ (LINEAR))).toMatchObject({ kind: 'hold', weight: 55 })
  })

  it('keeps the all-history count for Entries written before Prescription records', () => {
    const S = state(repeat(3, i => session({ date: day(i), target, rows: rowsOf(60, 3) })))
    expect(S.workouts.every(w => w.entries[0].plan == null && w.entries[0].prescribed == null)).toBe(true)
    expect(nextPrescription(S, LINEAR).kind).toBe('deload')
  })

  it('reads the current plan load when a legacy Entry performed nothing, not its frozen Target', () => {
    const S = state([session({
      target: { sets: 3, reps: 8, weight: 0 },
      rows: [{ weight: 0, r: 0, done: false }],
    })])
    const p = nextPrescription(S, { id: LIFT, sets: 3, reps: 8, weight: 60, prog: 'linear' })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(60)
  })

  it('treats a hand-set weight as a new Run baseline, not a Stall', () => {
    const S = state(repeat(3, i => miss(60, day(i), { kind: 'hold', weight: 60 })))
    const deload = nextPrescription(S, LINEAR)
    S.workouts = [...S.workouts, miss(55, '2026-01-04', deload)]
    S.workouts = [...S.workouts, miss(55, '2026-01-05', { kind: 'hold', weight: 55 })]
    S.workouts = [...S.workouts, miss(55, '2026-01-06', { kind: 'hold', weight: 55 })]
    S.workouts = [...S.workouts, miss(50, '2026-01-07', { kind: 'hold', weight: 50 })]
    S.workouts = [...S.workouts, miss(50, '2026-01-08', { kind: 'hold', weight: 50 })]

    const p = nextPrescription(S, LINEAR)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(50)
  })

  it('gives a hand-set heavier weight a fresh Miss allowance too', () => {
    const S = state(repeat(3, i => miss(60, day(i), { kind: 'hold', weight: 60 })))
    nextPrescription(S, LINEAR)
    S.workouts = [...S.workouts, miss(65, '2026-01-04', { kind: 'hold', weight: 65 })]
    S.workouts = [...S.workouts, miss(65, '2026-01-05', { kind: 'hold', weight: 65 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('hold')

    S.workouts = [...S.workouts, miss(65, '2026-01-06', { kind: 'hold', weight: 65 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('hold')

    S.workouts = [...S.workouts, miss(65, '2026-01-07', { kind: 'hold', weight: 65 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('deload')
  })

  it('never counts the first session at a fresh load as a Stall, up or Deload alike', () => {
    const S = state([session({ date: day(0), target, rows: rowsOf(60, 5) })])
    const up = nextPrescription(S, LINEAR)
    expect(up).toMatchObject({ kind: 'up', weight: 62.5 })
    S.workouts = [...S.workouts, miss(62.5, '2026-01-02', up)]

    S.workouts = [...S.workouts, miss(62.5, '2026-01-03', { kind: 'up', weight: 62.5 })]
    S.workouts = [...S.workouts, miss(62.5, '2026-01-04', { kind: 'up', weight: 62.5 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('hold')

    S.workouts = [...S.workouts, miss(62.5, '2026-01-05', { kind: 'up', weight: 62.5 })]
    expect(nextPrescription(S, LINEAR).kind).toBe('deload')
  })
})

describe('bodyweight progression runs', () => {
  const BW = { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
  const routine = { id: 'bw', name: 'Bodyweight', ex: [BW] }

  it('climbs reps from the prescribed goal, not the frozen Target', () => {
    const S = state([], { routines: [routine] })
    const plans = []
    for (let i = 0; i < 6; i++) {
      const A = begin(S, 'bw', day(i))
      const e = A.entries[0]
      plans.push(e.plan.reps)
      e.sets.forEach(s => { s.done = true })
      finish(S)
    }
    expect(plans).toEqual([undefined, 11, 12, 13, 14, 15])
  })

  it('adds a set at the ceiling and keeps that set on the next climb', () => {
    const S = state([], { routines: [routine] })
    const run = i => {
      const A = begin(S, 'bw', day(i))
      const e = A.entries[0]
      e.sets.forEach(s => { s.done = true })
      finish(S)
      return e
    }
    for (let i = 0; i < 6; i++) run(i)

    const added = run(6)
    expect(added.plan).toMatchObject({ kind: 'up', reps: 10, sets: 4 })
    expect(added.sets).toHaveLength(4)

    const climbed = run(7)
    expect(climbed.plan).toMatchObject({ kind: 'up', reps: 11, sets: 4 })
    expect(climbed.sets).toHaveLength(4)
    expect(climbed.sets.every(s => s.r === 11)).toBe(true)
  })

  it('holds at the prescribed goal when only the Target bottom was hit', () => {
    const target = { sets: 3, reps: 10, weight: 0, bodyweight: true }
    const S = state([session({
      target,
      prescribed: { kind: 'up', weight: 0, reps: 15 },
      rows: rowsOf(0, 10),
    })])
    const p = nextPrescription(S, BW)
    expect(p.kind).toBe('hold')
    expect(p.reps).toBe(15)
  })

  it('judges the added set as part of the session', () => {
    const target = { sets: 3, reps: 10, weight: 0, bodyweight: true }
    const S = state([session({
      target,
      prescribed: { kind: 'up', weight: 0, reps: 10, sets: 4 },
      rows: rowsOf(0, 10),
    })])
    const p = nextPrescription(S, BW)
    expect(p.kind).toBe('hold')
    expect(p.reps).toBe(10)
    expect(p.sets).toBe(4)
  })
})

describe('exact increments', () => {
  it('announces and delivers the same off-grid increment', () => {
    const cfg = { ...DOUBLE, weight: 41, inc: 2.5 }
    const p = nextPrescription(state([session({
      target: { sets: 3, reps: 12, weight: 41 },
      rows: rowsOf(41, 12),
    })]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(43.5)
    expect(p.weight - 41).toBe(2.5)
    expect(p.why).toContain(2.5)
  })

  it('uses the exact increment for linear progression too, not a snap from zero', () => {
    const p = nextPrescription(state([
      session({ target: { sets: 3, reps: 5, weight: 41 }, rows: rowsOf(41, 5) }),
    ]), { id: LIFT, sets: 3, reps: 5, weight: 41, prog: 'linear' })
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(43.5)
  })

  it('uses the exact increment for a lower-body lift', () => {
    const p = nextPrescription(state([
      session({ target: { sets: 3, reps: 5, weight: 41 }, rows: rowsOf(41, 5) }),
    ]), { id: LIFT, sets: 3, reps: 5, weight: 41, prog: 'linear', inc: 5 })
    expect(p.weight).toBe(46)
  })
})

describe('add-time runs', () => {
  const timeSession = (sec, { prescribed, targetSec = 45, d = '2026-01-01' } = {}) => session({
    d,
    target: { sets: 2, sec: targetSec, mode: 'time' },
    rows: [held(sec), held(sec)],
    prescribed,
  })
  const TIME = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }

  it('climbs gradually from the weakest performed hold', () => {
    const p = nextPrescription(state([timeSession(30)]), TIME)
    expect(p.kind).toBe('hold')
    expect(p.sec).toBe(35)
  })

  it('advances from the achieved hold, not the frozen Target', () => {
    const p = nextPrescription(state([timeSession(50)]), TIME)
    expect(p.kind).toBe('up')
    expect(p.sec).toBe(55)
  })

  it('deloads from the achieved hold after three no-progress sessions following the baseline', () => {
    const S = state(repeat(4, i => timeSession(30, { date: day(i) })))
    const p = nextPrescription(S, TIME)
    expect(p.kind).toBe('deload')
    expect(p.sec).toBe(25)
  })

  it('following a deload builds up instead of sticking at the old Target', () => {
    const S = state(repeat(4, i => timeSession(30, { date: day(i) })))
    const deload = nextPrescription(S, TIME)
    expect(deload).toMatchObject({ kind: 'deload', sec: 25 })

    S.workouts = [...S.workouts, timeSession(25, { date: '2026-01-05', prescribed: deload })]
    const next = nextPrescription(S, TIME)
    expect(next.kind).toBe('up')
    expect(next.sec).toBe(30)
  })

  it('holds at the shortest hold instead of deloading below it', () => {
    const S = state(repeat(4, i => timeSession(2, { targetSec: MIN_TIME_SEC, date: day(i) })))
    const p = nextPrescription(S, { ...TIME, sec: MIN_TIME_SEC })
    expect(p.kind).toBe('hold')
    expect(p.sec).toBe(MIN_TIME_SEC)
  })
})

describe('Prescription records and the finish boundary', () => {
  it('persists the resolved Prescription on a finished Entry', () => {
    const routine = { id: 'r1', name: 'Push', ex: [{ ...DOUBLE }] }
    const S = state([
      { date: '2026-01-01', routineId: 'r1', entries: [{
        id: LIFT,
        target: REP_TARGET,
        sets: rowsOf(40, 10),
      }] },
    ], { routines: [routine] })

    const A = begin(S, 'r1', '2026-01-02')
    expect(A.entries[0].plan.kind).toBe('hold')
    A.entries[0].sets.forEach(s => { s.done = true })

    const completed = finish(S)
    expect(completed.entries[0].plan).toEqual({
      kind: 'hold', weight: 40, reps: 12,
    })
  })

  it('the deload run survives the finish boundary', () => {
    const routine = { id: 'r1', name: 'Push', ex: [{ ...DOUBLE }] }
    const S = state(repeat(5, i => ({
      date: day(i),
      routineId: 'r1',
      entries: [{ id: LIFT, target: REP_TARGET, sets: rowsOf(40, 10) }],
    })), { routines: [routine] })

    const first = begin(S, 'r1', '2026-01-10')
    const deload = first.entries[0].plan
    expect(deload).toMatchObject({ kind: 'deload', weight: 35, reps: 10 })
    first.entries[0].sets.forEach(s => { s.done = true })

    finish(S)

    const second = begin(S, 'r1', '2026-01-11')
    expect(second.entries[0].plan.kind).toBe('hold')
    expect(second.entries[0].plan.weight).toBe(35)
    expect(second.entries[0].plan.reps).toBe(11)
    expect(second.entries[0].sets.map(s => s.weight)).toEqual([35, 35, 35])
    expect(second.entries[0].sets.map(s => s.r)).toEqual([11, 11, 11])
  })

  it('the add-time plan advances back to 30s at the finish boundary', () => {
    const routine = {
      id: 'r1', name: 'Push',
      ex: [{ id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }],
    }
    const timeTarget = { sets: 2, sec: 45, mode: 'time' }
    const S = state(repeat(4, i => ({
      date: day(i),
      routineId: 'r1',
      entries: [{ id: LIFT, target: timeTarget, sets: [held(30), held(30)] }],
    })), { routines: [routine] })

    const first = begin(S, 'r1', '2026-01-10')
    expect(first.entries[0].plan).toMatchObject({ kind: 'deload', sec: 25 })
    expect(first.entries[0].sets.map(s => s.sec)).toEqual([25, 25])
    first.entries[0].sets.forEach(s => { s.done = true })

    const done = finish(S)
    expect(done.entries[0].plan).toMatchObject({ kind: 'up', sec: 30 })

    const second = begin(S, 'r1', '2026-01-11')
    expect(second.entries[0].plan).toMatchObject({ kind: 'up', sec: 30 })
    expect(second.entries[0].sets.map(s => s.sec)).toEqual([30, 30])
  })

  it('an added routine exercise uses the same stream-aware seed', () => {
    const routine = { id: 'r1', name: 'Push', ex: [] }
    const S = state([
      { date: '2026-01-01', routineId: 'r1', entries: [{
        id: LIFT,
        target: { sets: 3, reps: 10, weight: 45 },
        sets: rowsOf(45, 10),
      }] },
    ], { routines: [routine], exWeights: { [LIFT]: { weight: 100, date: '2026-01-01' } } })
    S.active = { id: 'a1', routineId: 'r1', entries: [], cur: 0 }

    const { result: entry } = act(S, { type: 'addExercise', exId: LIFT, target: { ...DOUBLE, weight: 40 } })
    expect(entry.plan.kind).toBe('first')
    expect(entry.sets.map(s => s.weight)).toEqual([45, 45, 45])
    expect(entry.sets.map(s => s.r)).toEqual([12, 12, 12])
  })
})

describe('deload load floor through nextPrescription', () => {
  it('holds when the step cannot go lower', () => {
    const cfg = { ...DOUBLE, reps: 5, repsMin: 3, weight: 2.5, inc: 2.5, prog: 'linear' }
    const S = state(repeat(DELOAD_AFTER.linear, i => ({
      date: day(i),
      entries: [{ id: LIFT, target: cfg, sets: [{ weight: 2.5, r: 0, done: false }] }],
    })))
    expect(nextPrescription(S, cfg)).toMatchObject({ kind: 'hold', weight: 2.5 })
  })

  it('deloads by ~10% when the load can fall by at least one step', () => {
    const cfg = { ...DOUBLE, reps: 5, repsMin: 3, weight: 100, inc: 2.5, prog: 'linear' }
    const S = state(repeat(DELOAD_AFTER.linear, i => ({
      date: day(i),
      entries: [{ id: LIFT, target: cfg, sets: [{ weight: 100, r: 0, done: false }] }],
    })))
    expect(nextPrescription(S, cfg)).toMatchObject({ kind: 'deload', weight: 90 })
  })
})
