import { describe, expect, it } from 'vitest'
import { prefillOf, previousWorkoutOf, readWorkout, replacementOf, streamOf, targetInStream } from './progression-stream.ts'
import { catalogueOf } from './catalogue.ts'
import { EXDB } from './exercises.ts'

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id
const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id

const work = (w, r) => ({ weight: w, r, done: true })
const rowsOf = (w, r) => [work(w, r), work(w, r), work(w, r)]

const push = { id: 'r1', name: 'Push', ex: [
  { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
  { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' },
] }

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
  it('has no workouts for a profile that has logged none', () => {
    expect(streamOf({ unit: 'kg' }, { target: CFG_TOP })).toEqual({ workouts: [], latest: null })
  })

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
          prescribed: { kind: 'hold', weight: 220, reps: 5 },
          sets: rowsOf(220, 5),
        }],
      }],
    }
    const { latest } = streamOf(S, { target: { ...CFG_TOP, weight: 99.8 } })
    expect(latest.sets[0].weight).toBe(100)
    expect(latest.logged[0].weight).toBe(99.8)
    expect(latest.target.weight).toBe(100)
    expect(latest.prescribed.weight).toBe(100)
    expect(latest.reading.weight).toBe(100)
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
describe('what is in a Target\'s stream', () => {
  const holds = (sec, n = 2) => Array.from({ length: n }, () => ({ sec, done: true }))
  const one = entry => ({ unit: 'kg', workouts: [{ id: 'w1', date: '2026-01-01', unit: 'kg', entries: [entry] }] })

  it('leaves out a session of the exercise logged in another Mode', () => {
    const S = one({ id: LIFT, target: { sets: 3, sec: 30, mode: 'time' }, sets: holds(30, 3) })
    expect(streamOf(S, { target: CFG_TOP }).workouts).toEqual([])
  })
  it('leaves out a hold logged at another time, even for a bodyweight exercise', () => {
    const S = one({ id: LIFT, target: { sets: 2, sec: 30, mode: 'time' }, sets: holds(30) })
    expect(streamOf(S, { target: { id: LIFT, sets: 2, sec: 45, mode: 'time', bodyweight: true } }).workouts).toEqual([])
  })
  it('keeps a bodyweight session at another rep count when the Target names no weight', () => {
    const S = one({ id: LIFT, target: { sets: 3, reps: 8, mode: 'reps', bodyweight: true }, sets: rowsOf(0, 8) })
    expect(streamOf(S, { target: { id: LIFT, sets: 3, reps: 10, mode: 'reps', bodyweight: true } }).workouts).toHaveLength(1)
  })
  it('gives each duplicate slot, in order, an Entry that no slot\'s weight claims', () => {
    const slots = [CFG_TOP, { ...CFG_TOP, weight: 80 }]
    const logged = w => ({ id: LIFT, target: { sets: 3, reps: 5, weight: w, mode: 'reps' }, sets: rowsOf(w, 5) })
    const S = { unit: 'kg', workouts: [{ id: 'w1', date: '2026-01-01', unit: 'kg', entries: [logged(90), logged(95)] }] }
    expect(streamOf(S, { target: slots[1], at: { entries: slots, index: 1 } }).latest.target.weight).toBe(95)
  })
})

describe('readWorkout: what is not a Hit', () => {
  const builtIns = catalogueOf([])
  const read = (target, sets) => readWorkout({ id: LIFT, target, sets }, null, null, 'kg', builtIns, null)
  const holds = (sec, n) => Array.from({ length: n }, () => ({ sec, done: true }))

  it('a hold session without a Target time, with a planned set missing, or with no sets', () => {
    expect(read({ mode: 'time', sets: 2 }, holds(50, 2)).hit).toBe(false)
    expect(read({ mode: 'time', sets: 3, sec: 45 }, holds(50, 2)).hit).toBe(false)
    expect(read({ mode: 'time', sec: 45 }, []).hit).toBe(false)
  })
  it('a reps session with no sets', () => {
    expect(read({ mode: 'reps', reps: 5 }, []).hit).toBe(false)
  })
})

describe('slot matching edges', () => {
  const logged = (id, w, r, extra = {}) => ({ id, target: { sets: 3, reps: r, weight: w, mode: 'reps', ...extra }, sets: rowsOf(w, r) })
  const session = (entries, routineId = 'r1') => ({ id: 'w1', date: '2026-01-01', routineId, unit: 'kg', entries })
  const slotA = { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' }
  const slotB = { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' }

  it('a slot of another exercise never competes for the Entries', () => {
    const slots = [{ id: OTHER, sets: 3, reps: 5, weight: 90, mode: 'reps' }, CFG_TOP]
    const S = { unit: 'kg', workouts: [session([logged(LIFT, 90, 5)])] }
    expect(streamOf(S, { target: CFG_TOP, at: { entries: slots, index: 1 } }).workouts).toHaveLength(1)
  })

  it('a never-trained duplicate slot takes the Entry no other slot\'s stream holds, wherever it sits', () => {
    const entries = [logged(LIFT, 70, 8), logged(LIFT, 90, 5), logged(OTHER, 60, 10)]
    const S = { unit: 'kg', workouts: [session(entries)] }
    const read = prefillOf(S, { target: slotB, routineId: 'r1', at: { entries: [slotA, slotB], index: 1 } })
    expect(read.target).toMatchObject({ reps: 8, weight: 70 })
  })

  it('a never-trained duplicate slot whose own Entry was skipped gets nothing from that Workout', () => {
    const skipped = { ...logged(LIFT, 60, 10), sets: rowsOf(60, 10).map(set => ({ ...set, done: false })) }
    const S = { unit: 'kg', workouts: [session([logged(LIFT, 70, 8), skipped, logged(LIFT, 90, 5)])] }
    expect(prefillOf(S, { target: slotB, routineId: 'r1', at: { entries: [slotA, slotB], index: 1 } })).toBeNull()
  })

  it('an earlier never-trained slot takes the unclaimed Entry first', () => {
    const slotC = { id: LIFT, sets: 3, reps: 12, weight: 40, mode: 'reps' }
    const slots = [slotA, slotC, slotB]
    const S = { unit: 'kg', workouts: [session([logged(LIFT, 100, 5), logged(LIFT, 70, 8)])] }
    expect(prefillOf(S, { target: slotC, routineId: 'r1', at: { entries: slots, index: 1 } }).target).toMatchObject({ reps: 8 })
    expect(prefillOf(S, { target: slotB, routineId: 'r1', at: { entries: slots, index: 2 } })).toBeNull()
  })

  it('a lone slot pre-fills from the Entry in its own Mode', () => {
    const hold = { id: LIFT, target: { sets: 3, sec: 30, mode: 'time' }, sets: [1, 2, 3].map(() => ({ sec: 30, done: true })) }
    const S = { unit: 'kg', workouts: [session([hold, logged(LIFT, 90, 5)], null)] }
    expect(prefillOf(S, { target: CFG_TOP }).sets.map(s => s.r)).toEqual([5, 5, 5])
  })

  it('a lone slot with no Entry in its stream reads the Target of the first performed Entry', () => {
    const S = { unit: 'kg', workouts: [session([logged(LIFT, 50, 8), logged(LIFT, 30, 12)], null)] }
    const read = prefillOf(S, { target: CFG_TOP })
    expect(read.target).toMatchObject({ reps: 8, weight: 50 })
    expect(read.sets.map(s => s.weight)).toEqual([50, 50, 50, 30, 30, 30])
  })

  it('a replacement reads the new exercise\'s own Entries, not the shape of the one it replaces', () => {
    const replaced = { id: OTHER, sets: 3, reps: 8, weight: 40, mode: 'reps' }
    const S = { unit: 'kg', workouts: [session([logged(LIFT, 60, 5), logged(LIFT, 40, 8)])] }
    expect(replacementOf(S, { exId: LIFT, routineId: 'r1', at: { entries: [replaced], index: 0 } }).target).toMatchObject({ reps: 5 })
  })
})

describe('prefillOf picks the latest session', () => {
  const at = (date, start, w) => ({ id: `w-${date}-${start}-${w}`, date, start, unit: 'kg', entries: [{ id: LIFT, target: { sets: 3, reps: 5, weight: w, mode: 'reps' }, sets: rowsOf(w, 5) }] })
  const latest = workouts => prefillOf({ unit: 'kg', workouts }, { target: CFG_TOP })

  it('by date, whatever the order of the log', () => {
    expect(latest([at('2026-01-05', 0, 100), at('2026-01-01', 0, 90)]).date).toBe('2026-01-05')
  })
  it('by start time on the same day', () => {
    expect(latest([at('2026-01-01', 1000, 90), at('2026-01-01', 2000, 100)]).target.weight).toBe(100)
    expect(latest([at('2026-01-01', 2000, 100), at('2026-01-01', 1000, 90)]).target.weight).toBe(100)
  })
  it('and the later one in the log when two start together', () => {
    expect(latest([at('2026-01-01', 1000, 90), at('2026-01-01', 1000, 100)]).target.weight).toBe(100)
  })
  it('by t on the same day for a Workout with only t', () => {
    const byT = { id: 'w-t', date: '2026-01-01', t: 2000, unit: 'kg', entries: [{ id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: rowsOf(100, 5) }] }
    const byStart = { id: 'w-start', date: '2026-01-01', start: 1000, unit: 'kg', entries: [{ id: LIFT, target: { sets: 3, reps: 5, weight: 90, mode: 'reps' }, sets: rowsOf(90, 5) }] }
    expect(latest([byStart, byT]).target.weight).toBe(100)
    expect(latest([byT, byStart]).target.weight).toBe(100)
  })
})

describe('previousWorkoutOf', () => {
  const benchSlot = { id: LIFT, sets: 4, reps: 8, weight: 95, mode: 'reps' }
  const pushDay = { id: 'push', name: 'Push Day', ex: [benchSlot] }
  const pullDay = { id: 'pull', name: 'Pull Day', ex: [{ id: LIFT, sets: 3, reps: 5, weight: 60, mode: 'reps' }] }
  const rows4 = (w, r) => [work(w, r), work(w, r), work(w, r), work(w, r)]
  const benchWorkout = (id, date, routineId, target, sets) => ({
    id, date, routineId, unit: 'kg',
    entries: [{ id: LIFT, target, sets }],
  })
  const pushNov2 = benchWorkout('w-push-2', '2026-11-02', 'push', { sets: 4, reps: 8, weight: 95, mode: 'reps' }, rows4(95, 8))

  it('Run A: reads the latest Workout in the slot stream, not a newer different-stream Workout elsewhere', () => {
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 3, reps: 5, weight: 60, mode: 'reps' }, rowsOf(60, 5))
    const S = { unit: 'kg', routines: [pushDay, pullDay], workouts: [pushNov2, pullNov4] }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(previous.workout.id).toBe('w-push-2')
    expect(previous.date).toBe('2026-11-02')
    expect(previous.sets.map(s => [s.weight, s.r])).toEqual([[95, 8], [95, 8], [95, 8], [95, 8]])
    expect(previous.otherRoutineName).toBeNull()
  })

  it('Run B: reads a newer same-stream Workout in another Routine and names that Routine', () => {
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 4, reps: 8, weight: 60, mode: 'reps' }, rows4(60, 5))
    const S = { unit: 'kg', routines: [pushDay, pullDay], workouts: [pushNov2, pullNov4] }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(previous.workout.id).toBe('w-pull-4')
    expect(previous.date).toBe('2026-11-04')
    expect(previous.sets.map(s => s.weight)).toEqual([60, 60, 60, 60])
    expect(previous.otherRoutineName).toBe('Pull Day')
  })

  it('names the same latest stream Workout as the Prescription when its Work sets are all unticked', () => {
    const unticked = rows4(60, 5).map(set => ({ ...set, done: false }))
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 4, reps: 8, weight: 60, mode: 'reps' }, unticked)
    const S = { unit: 'kg', routines: [pushDay, pullDay], workouts: [pushNov2, pullNov4] }
    const at = { entries: pushDay.ex, index: 0 }
    expect(streamOf(S, { target: benchSlot, at }).latest.date).toBe('2026-11-04')
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at })
    expect(previous.workout.id).toBe('w-pull-4')
    expect(previous.date).toBe('2026-11-04')
  })

  it('keeps the Routine label from the Workout name after that Routine is deleted, and a labelled fallback when it has no name', () => {
    const named = { ...benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 4, reps: 8, weight: 60, mode: 'reps' }, rows4(60, 5)), name: 'Pull Day' }
    const S = { unit: 'kg', routines: [pushDay], workouts: [named] }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(previous.otherRoutineName).toBe('Pull Day')

    const unnamed = { ...named }
    delete unnamed.name
    const fallback = previousWorkoutOf({ unit: 'kg', routines: [pushDay], workouts: [unnamed] }, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(fallback.otherRoutineName).toBe('another routine')
  })

  it('shows the latest Workout anywhere, labelled, for an exercise new to this Routine', () => {
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 3, reps: 5, weight: 60, mode: 'reps' }, rowsOf(60, 5))
    const S = { unit: 'kg', routines: [pushDay, pullDay], workouts: [pullNov4] }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(previous.workout.id).toBe('w-pull-4')
    expect(previous.otherRoutineName).toBe('Pull Day')
  })

  it('falls back to the same-Routine seed Workout for a baseline before the latest anywhere', () => {
    const newSlot = { id: LIFT, sets: 3, reps: 12, weight: 50, mode: 'reps' }
    const routine = { id: 'push', name: 'Push Day', ex: [newSlot] }
    const seedNov2 = benchWorkout('w-push-2', '2026-11-02', 'push', { sets: 3, reps: 5, weight: 70, mode: 'reps' }, rowsOf(70, 5))
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 3, reps: 5, weight: 60, mode: 'reps' }, rowsOf(60, 5))
    const S = { unit: 'kg', routines: [routine, pullDay], workouts: [seedNov2, pullNov4] }
    const previous = previousWorkoutOf(S, { target: newSlot, routineId: 'push', at: { entries: routine.ex, index: 0 } })
    expect(previous.workout.id).toBe('w-push-2')
    expect(previous.otherRoutineName).toBeNull()
  })

  it('shows each duplicate slot only its own Entry sets from the latest Workout', () => {
    const both = {
      id: 'w-pull-4', date: '2026-11-04', routineId: 'pull', unit: 'kg',
      entries: [
        { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: rowsOf(100, 5) },
        { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: rowsOf(60, 10) },
      ],
    }
    const S = { unit: 'kg', routines: [push, pullDay], workouts: [pushSession('2026-11-02'), both] }
    const top = previousWorkoutOf(S, { target: CFG_TOP, routineId: 'r1', at: { entries: push.ex, index: 0 } })
    const volume = previousWorkoutOf(S, { target: CFG_VOLUME, routineId: 'r1', at: { entries: push.ex, index: 1 } })
    expect(top.sets.map(s => s.weight)).toEqual([100, 100, 100])
    expect(top.otherRoutineName).toBe('Pull Day')
    expect(volume.sets.map(s => s.weight)).toEqual([60, 60, 60])
    expect(volume.sets.map(s => s.r)).toEqual([10, 10, 10])
  })

  it('names the Workout Routine in Freestyle, and Freestyle when the Workout had no Routine', () => {
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 4, reps: 8, weight: 60, mode: 'reps' }, rows4(60, 5))
    const freeNov3 = benchWorkout('w-free-3', '2026-11-03', null, { sets: 4, reps: 8, weight: 80, mode: 'reps' }, rows4(80, 8))
    const S = { unit: 'kg', routines: [pushDay, pullDay], workouts: [freeNov3, pullNov4] }
    const at = { entries: [benchSlot], index: 0 }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: null, at })
    expect(previous.workout.id).toBe('w-pull-4')
    expect(previous.otherRoutineName).toBe('Pull Day')

    const onlyFree = previousWorkoutOf({ unit: 'kg', routines: [pushDay], workouts: [freeNov3] }, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(onlyFree.otherRoutineName).toBe('Freestyle')
  })

  it('reads the Previous Workout sets in the Profile unit', () => {
    const S = {
      unit: 'kg',
      routines: [pushDay],
      workouts: [{
        id: 'w-lb', date: '2026-11-02', routineId: 'push', unit: 'lb',
        entries: [{ id: LIFT, target: { sets: 4, reps: 8, weight: 220, mode: 'reps' }, sets: rows4(220, 8) }],
      }],
    }
    const previous = previousWorkoutOf(S, { target: benchSlot, routineId: 'push', at: { entries: pushDay.ex, index: 0 } })
    expect(previous.sets[0].weight).toBe(100)
    expect(previous.logged[0].weight).toBe(99.8)
    expect(previous.target.weight).toBe(100)
  })

  it('keeps the lone-slot row merge for rows while the line shows only one Entry', () => {
    const logged = (w, r) => ({ id: LIFT, target: { sets: 3, reps: r, weight: w, mode: 'reps' }, sets: rowsOf(w, r) })
    const session = { id: 'w1', date: '2026-01-01', routineId: 'r1', unit: 'kg', entries: [logged(50, 8), logged(30, 12)] }
    const S = { unit: 'kg', workouts: [session] }
    const previous = previousWorkoutOf(S, { target: CFG_TOP, routineId: 'r1' })
    expect(previous.sets.map(s => s.weight)).toEqual([50, 50, 50])
    expect(prefillOf(S, { target: CFG_TOP, routineId: 'r1' }).sets.map(s => s.weight)).toEqual([50, 50, 50, 30, 30, 30])
  })

  it('reads a replacement exercise through the same stream rule across Routines', () => {
    const routine = {
      id: 'push',
      name: 'Push Day',
      ex: [
        { id: OTHER, sets: 3, reps: 8, weight: 40, mode: 'reps' },
      ],
    }
    const pullNov4 = benchWorkout('w-pull-4', '2026-11-04', 'pull', { sets: 3, reps: 8, weight: 60, mode: 'reps' }, rowsOf(60, 8))
    const pushNov2 = benchWorkout('w-push-2', '2026-11-02', 'push', { sets: 3, reps: 8, weight: 95, mode: 'reps' }, rowsOf(95, 8))
    const S = { unit: 'kg', routines: [routine, pullDay], workouts: [pushNov2, pullNov4] }
    const read = replacementOf(S, { exId: LIFT, routineId: 'push', at: { entries: routine.ex, index: 0 } })
    expect(read.date).toBe('2026-11-04')
    expect(read.sets.map(s => s.weight)).toEqual([60, 60, 60])
  })
})

describe('streamOf orders the log', () => {
  const logged = (id, date, start, w) => ({
    id, date, start, unit: 'kg',
    entries: [{ id: LIFT, target: { sets: 3, reps: 5, weight: w, mode: 'reps' }, sets: rowsOf(w, 5) }],
  })

  it('sorts by date and start, keeping log order on a tie', () => {
    const S = {
      unit: 'kg',
      workouts: [
        logged('w-new', '2026-01-02', 0, 100),
        logged('w-tie-a', '2026-01-01', 1000, 90),
        logged('w-tie-b', '2026-01-01', 1000, 95),
      ],
    }
    const { workouts, latest } = streamOf(S, { target: CFG_TOP })
    expect(workouts.map(w => w.sets[0].weight)).toEqual([90, 95, 100])
    expect(latest.sets[0].weight).toBe(100)
  })
})

describe('previousWorkoutOf edge inputs', () => {
  const benchWorkout = (id, date, start, w, sets) => ({
    id, date, start, routineId: 'r1', unit: 'kg',
    entries: [{ id: LIFT, target: { sets: 3, reps: 5, weight: w, mode: 'reps' }, sets: sets ?? rowsOf(w, 5) }],
  })

  it('reads no previous session with no Profile, no Target or no log', () => {
    expect(previousWorkoutOf(null, { target: CFG_TOP })).toBeNull()
    expect(previousWorkoutOf({ unit: 'kg', workouts: [] }, {})).toBeNull()
    expect(previousWorkoutOf({ unit: 'kg' }, { target: CFG_TOP })).toBeNull()
  })

  it('picks the latest stream Workout whatever the log order, and the later log entry on a tie', () => {
    const newer = benchWorkout('w-new', '2026-01-05', 0, 100)
    const older = benchWorkout('w-old', '2026-01-01', 0, 90)
    expect(previousWorkoutOf({ unit: 'kg', workouts: [newer, older] }, { target: CFG_TOP }).workout.id).toBe('w-new')

    const tieA = benchWorkout('w-a', '2026-01-01', 1000, 90)
    const tieB = benchWorkout('w-b', '2026-01-01', 1000, 100)
    expect(previousWorkoutOf({ unit: 'kg', workouts: [tieA, tieB] }, { target: CFG_TOP }).sets[0].weight).toBe(100)
  })

  it('skips a newer stream Workout whose Entry holds no Work sets', () => {
    const older = benchWorkout('w-old', '2026-01-01', 0, 90)
    const empty = benchWorkout('w-empty', '2026-01-05', 0, 100, [])
    const previous = previousWorkoutOf({ unit: 'kg', workouts: [older, empty] }, { target: CFG_TOP })
    expect(previous.workout.id).toBe('w-old')
    expect(previous.sets.map(s => s.weight)).toEqual([90, 90, 90])
  })

  it('skips a missing Workout in the log', () => {
    const valid = benchWorkout('w-valid', '2026-01-01', 0, 90)
    expect(previousWorkoutOf({ unit: 'kg', workouts: [null, valid] }, { target: CFG_TOP }).workout.id).toBe('w-valid')
  })

  it('shows only the first performed Entry of the latest Workout anywhere for a new slot', () => {
    const newSlot = { id: LIFT, sets: 3, reps: 5, weight: 60, mode: 'reps' }
    const elsewhere = {
      id: 'w-pull', date: '2026-01-04', routineId: 'pull', name: 'Pull Day', unit: 'kg',
      entries: [
        { id: LIFT, target: { sets: 3, reps: 8, weight: 50, mode: 'reps' }, sets: rowsOf(50, 8) },
        { id: LIFT, target: { sets: 3, reps: 12, weight: 30, mode: 'reps' }, sets: rowsOf(30, 12) },
      ],
    }
    const S = {
      unit: 'kg',
      routines: [
        { id: 'push', name: 'Push Day', ex: [newSlot] },
        { id: 'pull', name: 'Pull Day', ex: [] },
      ],
      workouts: [elsewhere],
    }
    const previous = previousWorkoutOf(S, { target: newSlot, routineId: 'push', at: { entries: [newSlot], index: 0 } })
    expect(previous.sets.map(s => s.weight)).toEqual([50, 50, 50])
    expect(previous.otherRoutineName).toBe('Pull Day')
  })
})

describe('targetInStream edge inputs', () => {
  const builtIns = catalogueOf([])

  it('is false for a missing Target', () => {
    expect(targetInStream(CFG_TOP, null, builtIns)).toBe(false)
  })

  it('reads a Target with no id under the exercise it is tested for', () => {
    const cardio = EXDB.find(e => e.bodyPart === 'cardio').id
    expect(targetInStream({ id: cardio, sets: 1 }, { sets: 1 }, builtIns)).toBe(true)
  })
})
