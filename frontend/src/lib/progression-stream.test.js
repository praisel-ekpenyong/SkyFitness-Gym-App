import { describe, expect, it } from 'vitest'
import { prefillOf, replacementOf, streamOf } from './progression-stream.js'
import { EXDB } from './exercises.js'

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id
const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id

const work = (w, r) => ({ weight: w, r, done: true })
const rowsOf = (w, r) => [work(w, r), work(w, r), work(w, r)]

const push = { id: 'r1', name: 'Push', ex: [
  { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
  { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' },
] }

/** One Workout of the Push Routine, both slots logged against their own Target. */
const pushSession = (date, routineId = 'r1') => ({
  id: 'w-' + date,
  date,
  routineId,
  unit: 'kg',
  entries: [
    { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: rowsOf(100, 5) },
    { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: rowsOf(60, 10) },
  ],
})

const CFG_TOP = { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' }
const CFG_VOLUME = { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' }

describe('streamOf', () => {
  it('reads only the session of the slot its Target shape matches, and returns the latest', () => {
    const S = { unit: 'kg', routines: [push], workouts: [pushSession('2026-01-01'), pushSession('2026-01-02')] }

    const top = streamOf(S, { target: CFG_TOP, routineId: 'r1', at: { entries: push.ex, index: 0 } })
    expect(top.workouts).toHaveLength(2)
    expect(top.latest.date).toBe('2026-01-02')
    expect(top.latest.reading.reps).toEqual([5, 5, 5])
    expect(top.latest.target).toMatchObject({ reps: 5, weight: 100 })
    expect(top.latest.sets.map(s => s.weight)).toEqual([100, 100, 100])

    const volume = streamOf(S, { target: CFG_VOLUME, routineId: 'r1', at: { entries: push.ex, index: 1 } })
    expect(volume.workouts).toHaveLength(2)
    expect(volume.latest.reading.reps).toEqual([10, 10, 10])
    expect(volume.latest.target).toMatchObject({ reps: 10, weight: 60 })
  })

  it('reads one Target across every Routine, because a stream is the Target shape (ADR 0011)', () => {
    const S = {
      unit: 'kg',
      workouts: [
        pushSession('2026-01-01', 'r1'),
        pushSession('2026-01-02', 'r2'),
      ],
    }
    const { workouts, latest } = streamOf(S, { target: CFG_TOP, routineId: 'r1' })
    expect(workouts).toHaveLength(2)
    expect(workouts.map(w => w.date)).toEqual(['2026-01-01', '2026-01-02'])
    expect(latest.date).toBe('2026-01-02')
  })

  it('returns every session in the Profile unit: sets, Target, Prescription record and reading', () => {
    const S = {
      unit: 'kg',
      workouts: [{
        id: 'w-lb', date: '2026-01-01', unit: 'lb',
        entries: [{
          id: LIFT,
          target: { sets: 3, reps: 5, weight: 220, mode: 'reps' },
          plan: { kind: 'hold', weight: 220, reps: 5 },
          sets: rowsOf(220, 5),
        }],
      }],
    }
    const { latest } = streamOf(S, { target: { ...CFG_TOP, weight: 99.8 } })
    expect(latest.sets[0].weight).toBeCloseTo(99.8, 1)
    expect(latest.target.weight).toBeCloseTo(99.8, 1)
    expect(latest.prescriptionRecord.weight).toBeCloseTo(99.8, 1)
    expect(latest.reading.weight).toBeCloseTo(99.8, 1)
  })
})
const solo = { id: 'r-solo', name: 'Solo', ex: [{ id: LIFT, sets: 3, reps: 12, weight: 60, mode: 'reps' }] }

const differentShapeSession = date => ({
  id: 'w-' + date,
  date,
  routineId: 'r-solo',
  unit: 'kg',
  entries: [{
    id: LIFT,
    target: { sets: 3, reps: 5, weight: 100, mode: 'reps' },
    sets: rowsOf(100, 5),
  }],
})

describe('prefillOf', () => {
  it('a lone slot follows the latest Workout of the exercise whatever its shape (ADR 0011)', () => {
    const S = { unit: 'kg', routines: [solo], workouts: [differentShapeSession('2026-01-01')] }
    const read = prefillOf(S, { target: solo.ex[0], routineId: 'r-solo', at: { entries: solo.ex, index: 0 } })
    expect(read.date).toBe('2026-01-01')
    expect(read.target).toMatchObject({ reps: 5, weight: 100 })
    expect(read.sets.map(s => s.weight)).toEqual([100, 100, 100])
  })

  it('returns null when no session gives the slot a performed Work set', () => {
    const S = {
      unit: 'kg',
      routines: [solo],
      workouts: [{
        id: 'w-1',
        date: '2026-01-01',
        routineId: 'r-solo',
        unit: 'kg',
        entries: [{
          id: LIFT,
          target: { sets: 3, reps: 12, weight: 60, mode: 'reps' },
          sets: [{ weight: 60, r: 0, done: false }],
        }],
      }],
    }
    expect(prefillOf(S, { target: solo.ex[0], routineId: 'r-solo', at: { entries: solo.ex, index: 0 } })).toBeNull()
  })
})
describe('prefillOf slot matching', () => {
  it('a duplicate slot reads its own stream however old, ignoring a newer Entry of no slot\'s shape', () => {
    const S = {
      unit: 'kg',
      routines: [push],
      workouts: [
        pushSession('2026-01-01'),
        {
          id: 'w-new',
          date: '2026-01-02',
          routineId: 'r1',
          unit: 'kg',
          entries: [{ id: LIFT, target: { sets: 3, reps: 8, weight: 80, mode: 'reps' }, sets: rowsOf(80, 8) }],
        },
      ],
    }
    const top = prefillOf(S, { target: CFG_TOP, routineId: 'r1', at: { entries: push.ex, index: 0 } })
    expect(top.date).toBe('2026-01-01')
    expect(top.target).toMatchObject({ reps: 5, weight: 100 })

    const volume = prefillOf(S, { target: CFG_VOLUME, routineId: 'r1', at: { entries: push.ex, index: 1 } })
    expect(volume.date).toBe('2026-01-01')
    expect(volume.target).toMatchObject({ reps: 10, weight: 60 })
  })

  it('a duplicate slot whose stream was never trained takes an unclaimed Entry', () => {
    const routine = {
      id: 'r1',
      name: 'Push',
      ex: [
        { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
        { id: LIFT, sets: 3, reps: 8, weight: 80, mode: 'reps' },
      ],
    }
    const target = { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' }
    const S = {
      unit: 'kg',
      routines: [routine],
      workouts: [{
        id: 'w1',
        date: '2026-01-01',
        routineId: 'r1',
        unit: 'kg',
        entries: [
          { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: rowsOf(100, 5) },
          { id: LIFT, target: { sets: 3, reps: 8, weight: 80, mode: 'reps' }, sets: rowsOf(80, 8) },
        ],
      }],
    }
    const read = prefillOf(S, { target, routineId: 'r1', at: { entries: routine.ex, index: 1, replacement: target } })
    expect(read.date).toBe('2026-01-01')
    expect(read.target).toMatchObject({ reps: 8, weight: 80 })
    expect(read.sets.map(s => s.weight)).toEqual([80, 80, 80])
  })
})

describe('replacementOf', () => {
  it('keeps the stream of a slot that already holds the replacement exercise', () => {
    const session = pushSession('2026-01-01')
    // An unclaimed Entry first: only the held Target's shape keeps the slot on its 5/100 stream.
    const unclaimed = { id: LIFT, target: { sets: 3, reps: 8, weight: 80, mode: 'reps' }, sets: rowsOf(80, 8) }
    const S = { unit: 'kg', routines: [push], workouts: [{ ...session, entries: [unclaimed, ...session.entries] }] }
    const read = replacementOf(S, { exId: LIFT, routineId: 'r1', at: { entries: push.ex, index: 0 } })
    expect(read.date).toBe('2026-01-01')
    expect(read.target).toMatchObject({ reps: 5, weight: 100 })
    expect(read.sets.map(s => s.weight)).toEqual([100, 100, 100])
  })

  it("reads a performed Entry outside the other slot's stream, not its history", () => {
    const routine = {
      id: 'r1',
      name: 'Push',
      ex: [
        { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
        { id: OTHER, sets: 3, reps: 8, weight: 40, mode: 'reps' },
      ],
    }
    const S = {
      unit: 'kg',
      routines: [routine],
      workouts: [{
        id: 'w1',
        date: '2026-01-01',
        routineId: 'r1',
        unit: 'kg',
        entries: [
          // The 10/60 Entry is outside the other slot's 5/100 stream, and comes first so a
          // latest-Entry read cannot pass this test.
          { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: rowsOf(60, 10) },
          { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: rowsOf(100, 5) },
        ],
      }],
    }
    const read = replacementOf(S, { exId: LIFT, routineId: 'r1', at: { entries: routine.ex, index: 1 } })
    expect(read.date).toBe('2026-01-01')
    expect(read.target).toMatchObject({ reps: 10, weight: 60 })
    expect(read.sets.map(s => s.weight)).toEqual([60, 60, 60])
  })

  it('returns null when no session gives the replacement slot a performed Work set', () => {
    const S = {
      unit: 'kg',
      routines: [solo],
      workouts: [{
        id: 'w-1',
        date: '2026-01-01',
        routineId: 'r-solo',
        unit: 'kg',
        entries: [{
          id: LIFT,
          target: { sets: 3, reps: 12, weight: 60, mode: 'reps' },
          sets: [{ weight: 60, r: 0, done: false }],
        }],
      }],
    }
    expect(replacementOf(S, { exId: LIFT, routineId: 'r-solo', at: { entries: solo.ex, index: 0 } })).toBeNull()
  })
})