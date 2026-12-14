import { describe, it, expect } from 'vitest'
import { diffRoutineWithWorkout, syncRoutineFromWorkout, toTitleCase } from './routine-sync.js'

describe('diffRoutineWithWorkout', () => {
  const ex1 = { id: '0025', name: 'Barbell Bench Press', sets: 3, reps: 8, weight: 60, mode: 'reps' }
  const ex2 = { id: '0026', name: 'Barbell Incline Bench Press', sets: 3, reps: 10, weight: 50, mode: 'reps' }
  const ex3 = { id: '0027', name: 'Cable Flyes', sets: 3, reps: 12, weight: 15, mode: 'reps' }

  const makeEntry = (cfg, doneSetsCount, opts = {}) => {
    const { warmups = 0, targetOverrides = {}, setsOverrides = null, group = undefined } = opts
    const target = { ...cfg, ...targetOverrides }
    let sets = []
    if (setsOverrides) {
      sets = setsOverrides
    } else {
      for (let i = 0; i < warmups; i++) {
        sets.push({ weight: (target.weight || 20) * 0.5, r: target.reps || 10, done: true, phase: 'warmup' })
      }
      for (let i = 0; i < doneSetsCount; i++) {
        sets.push({ weight: target.weight || 50, r: target.reps || 8, done: true, phase: 'work' })
      }
      const remaining = Math.max(0, (target.sets || 3) - doneSetsCount)
      for (let i = 0; i < remaining; i++) {
        sets.push({ weight: target.weight || 50, r: target.reps || 8, done: false, phase: 'work' })
      }
    }
    const entry = { id: cfg.id, target, sets }
    if (group !== undefined) entry.group = group
    if ('notes' in opts) {
      if (opts.notes !== undefined) entry.notes = opts.notes
    } else if (cfg.notes !== undefined) {
      entry.notes = cfg.notes
    }
    return entry
  }

  describe('guards and edge cases', () => {
    it('returns hasDiff: false and no changes when routine is null or missing', () => {
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry(ex1, 3)] }
      const res = diffRoutineWithWorkout(null, session)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
      })
    })

    it('returns hasDiff: false and no changes when activeWorkout is null', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const res = diffRoutineWithWorkout(routine, null)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
      })
    })

    it('returns hasDiff: false when activeWorkout is a freestyle session (no routineId)', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const freeSession = { id: 's1', routineId: null, entries: [makeEntry(ex1, 4)] }
      const res = diffRoutineWithWorkout(routine, freeSession)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })

    it('returns hasDiff: false when both routine.ex and session entries are empty', () => {
      const routine = { id: 'r1', name: 'Empty', ex: [] }
      const session = { id: 's1', routineId: 'r1', entries: [] }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
      })
    })
  })

  describe('identical workouts', () => {
    it('returns hasDiff: false when exercises, order, supersets, and work set counts match exactly', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }, { ...ex2 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3), makeEntry(ex2, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })
  })

  describe('added exercises', () => {
    it('detects added exercises as an added change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3), makeEntry(ex2, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'added', ids: ['0026'] })
    })
  })

  describe('removed exercises', () => {
    it('detects removed exercises as a removed change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }, { ...ex2 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'removed', ids: ['0026'] })
    })
  })

  describe('replaced exercises', () => {
    it('detects in-place exercise replacement as a replaced change, old id then new', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }, { ...ex2 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3), makeEntry(ex3, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'replaced', ids: ['0026', '0027'] })
    })
  })

  describe('reordered exercises', () => {
    it('detects changed exercise sequence as a reordered change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }, { ...ex2 }, { ...ex3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex2, 3), makeEntry(ex1, 3), makeEntry(ex3, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'reordered', ids: [] })
    })
  })

  describe('superset groupings', () => {
    it('detects newly paired supersets in session', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }, { ...ex2 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { group: 'sg-1' }), makeEntry(ex2, 3, { group: 'sg-1' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'superset', ids: ['0025', '0026'] })
    })

    it('detects unpaired supersets in session', () => {
      const routine = {
        id: 'r1',
        name: 'Push',
        ex: [{ ...ex1, group: 'sg-1' }, { ...ex2, group: 'sg-1' }],
      }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3), makeEntry(ex2, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'unlinkedSuperset', ids: ['0025', '0026'] })
    })

    it('preserves superset without false diff when an exercise within it was replaced', () => {
      const routine = {
        id: 'r1',
        name: 'Push',
        ex: [{ ...ex1, group: 'sg-1' }, { ...ex2, group: 'sg-1' }],
      }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { group: 'sg-1' }), makeEntry(ex3, 3, { group: 'sg-1' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'replaced', ids: ['0026', '0027'] })
      expect(res.changes.filter(c => c.kind === 'superset' || c.kind === 'unlinkedSuperset')).toHaveLength(0)
    })
  })

  describe('work set counts & zero-set preservation', () => {
    it('detects increased work sets and updates target set count', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 4)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'sets', ids: ['0025'], from: 3, to: 4 })
    })

    it('detects decreased work sets and updates target set count', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 2)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'sets', ids: ['0025'], from: 3, to: 2 })
    })

    it('ignores warm-up sets when calculating performed work sets count', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { warmups: 2 })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })

    it('preserves planned target sets for skipped exercises (zero work sets performed)', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 0)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })

    it('preserves target sets for skipped exercise alongside another exercise that changed', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }, { ...ex2, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 4), makeEntry(ex2, 0)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toEqual([{ kind: 'sets', ids: ['0025'], from: 3, to: 4 }])
    })

    it('preserves target sets when an added exercise has zero performed sets', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, sets: 3 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3), makeEntry(ex2, 0, { targetOverrides: { sets: 4 } })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'added', ids: ['0026'] })
    })
  })

  describe('configuration parameters & load safety', () => {
    it('preserves exercise configuration (mode, reps, sec, min, speed, bodyweight, prog) and does not overwrite baseline weight with session loads', () => {
      const timedEx = { id: 'timed-1', name: 'Plank', sets: 3, mode: 'time', sec: 60, weight: 10, prog: 'double', inc: 5 }
      const routine = { id: 'r1', name: 'Core', ex: [{ ...timedEx }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [{
          id: timedEx.id,
          target: { ...timedEx },
          sets: [
            { sec: 75, weight: 20, done: true, phase: 'work' },
            { sec: 80, weight: 25, done: true, phase: 'work' },
            { sec: 80, weight: 25, done: true, phase: 'work' },
          ],
        }],
      }
      const S = { routines: [routine], workouts: [session] }
      expect(syncRoutineFromWorkout(S, 's1')).toBe(true)
      expect(S.routines[0].ex[0]).toMatchObject({ mode: 'time', sec: 60, prog: 'double', inc: 5, weight: 10 })
    })
  })

  describe('exercise notes diffing & routine projection', () => {
    it('detects added note as a noteUpdated change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: 'Seat height 5, pin 8' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'noteUpdated', ids: ['0025'] })
    })

    it('detects modified note as a noteUpdated change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, notes: 'Seat height 4' }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: 'Seat height 5' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'noteUpdated', ids: ['0025'] })
    })

    it('detects cleared note as a noteRemoved change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, notes: 'Seat height 5' }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: undefined })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'noteRemoved', ids: ['0025'] })
    })

    it('treats whitespace-only note as cleared and removes note', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, notes: 'Seat height 5' }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: '    ' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'noteRemoved', ids: ['0025'] })
    })

    it('produces no diff when notes match identically (including trimming)', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, notes: 'Seat height 5' }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: '  Seat height 5  ' })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })

    it('produces no diff when neither routine nor session has a note', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3)],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
    })

    it('reports an added exercise with a note without a duplicate note tag', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [
          makeEntry(ex1, 3),
          makeEntry(ex2, 3, { notes: 'Incline bench at 30°' }),
        ],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.changes).toContainEqual({ kind: 'added', ids: ['0026'] })
      expect(res.changes.filter(c => c.kind === 'noteUpdated' || c.kind === 'noteRemoved')).toHaveLength(0)
    })

    it('matches multiple instances of the same exercise ID by position/unmatched index', () => {
      const routine = {
        id: 'r1',
        name: 'Push',
        ex: [
          { ...ex1, notes: 'Flat bench cue' },
          { ...ex1, notes: 'Close-grip bench cue' },
        ],
      }

      const unchangedSession = {
        id: 's1',
        routineId: 'r1',
        entries: [
          makeEntry(ex1, 3, { notes: 'Flat bench cue' }),
          makeEntry(ex1, 3, { notes: 'Close-grip bench cue' }),
        ],
      }
      const resUnchanged = diffRoutineWithWorkout(routine, unchangedSession)
      expect(resUnchanged.hasDiff).toBe(false)
      expect(resUnchanged.changes).toEqual([])

      const modifiedSecondSession = {
        id: 's1',
        routineId: 'r1',
        entries: [
          makeEntry(ex1, 3, { notes: 'Flat bench cue' }),
          makeEntry(ex1, 3, { notes: 'Close-grip bench cue (elbows tucked)' }),
        ],
      }
      const resModified = diffRoutineWithWorkout(routine, modifiedSecondSession)
      expect(resModified.hasDiff).toBe(true)
      expect(resModified.changes).toEqual([{ kind: 'noteUpdated', ids: ['0025'] }])

      const clearedFirstSession = {
        id: 's1',
        routineId: 'r1',
        entries: [
          makeEntry(ex1, 3, { notes: undefined }),
          makeEntry(ex1, 3, { notes: 'Close-grip bench cue' }),
        ],
      }
      const resCleared = diffRoutineWithWorkout(routine, clearedFirstSession)
      expect(resCleared.hasDiff).toBe(true)
      expect(resCleared.changes).toEqual([{ kind: 'noteRemoved', ids: ['0025'] }])
    })
  })
  describe('Rest duration', () => {
    it('keeps each exercise\'s Rest duration, and adds none where it had none, without reporting a change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, rest: 180 }, { ...ex2 }] }
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry({ ...ex1, rest: 180 }, 3), makeEntry(ex2, 3)] }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      const S = { routines: [routine], workouts: [session] }
      expect(syncRoutineFromWorkout(S, 's1')).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual([ex1.id, ex2.id])
      expect(S.routines[0].ex[0].rest).toBe(180)
      expect(S.routines[0].ex[1]).not.toHaveProperty('rest')
    })

    it('inserts a newly trained exercise with its own Rest duration, keeping the untouched row', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, rest: 180 }] }
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry({ ...ex3, rest: 90 }, 3)] }
      const S = { routines: [routine], workouts: [session] }
      expect(syncRoutineFromWorkout(S, 's1')).toBe(true)
      expect(S.routines[0].ex.map(e => e.id)).toEqual([ex1.id, ex3.id])
      expect(S.routines[0].ex[0].rest).toBe(180)
      expect(S.routines[0].ex[1].rest).toBe(90)
    })
  })
})

describe('diffRoutineWithWorkout: which changes are reported', () => {
  const rowOf = (id, extra = {}) => ({ id, sets: 3, reps: 8, weight: 20, mode: 'reps', ...extra })
  const entryOf = (id, done = 3, extra = {}) => ({
    id,
    target: rowOf(id),
    sets: Array.from({ length: done }, () => ({ weight: 20, r: 8, done: true, phase: 'work' })),
    ...extra,
  })
  const diff = (ex, entries) => diffRoutineWithWorkout({ id: 'r1', ex }, { id: 's1', routineId: 'r1', entries })

  it('reports only the removal when a middle exercise is dropped', () => {
    const res = diff([rowOf('A'), rowOf('B'), rowOf('C')], [entryOf('A'), entryOf('C')])
    expect(res.changes).toEqual([{ kind: 'removed', ids: ['B'] }])
  })

  it('reports only the addition when an exercise is inserted in the middle', () => {
    const res = diff([rowOf('A'), rowOf('C')], [entryOf('A'), entryOf('B'), entryOf('C')])
    expect(res.changes).toEqual([{ kind: 'added', ids: ['B'] }])
  })

  it('pairs each stretch of dropped and new exercises between kept ones, when the counts differ', () => {
    const res = diff(
      [rowOf('R1'), rowOf('R2'), rowOf('A'), rowOf('R3')],
      [entryOf('W1'), entryOf('A'), entryOf('W2')],
    )
    expect(res.changes).toEqual([
      { kind: 'replaced', ids: ['R1', 'W1'] },
      { kind: 'replaced', ids: ['R3', 'W2'] },
      { kind: 'removed', ids: ['R2'] },
    ])
  })

  it('pairs new exercises with dropped ones in the stretch they sit in', () => {
    const res = diff(
      [rowOf('R1'), rowOf('A'), rowOf('R2')],
      [entryOf('W1'), entryOf('W2'), entryOf('A'), entryOf('W3')],
    )
    expect(res.changes).toEqual([
      { kind: 'replaced', ids: ['R1', 'W1'] },
      { kind: 'replaced', ids: ['R2', 'W3'] },
      { kind: 'added', ids: ['W2'] },
    ])
  })

  it('replaces one for one only where a dropped exercise and a new one share a place', () => {
    const res = diff([rowOf('R'), rowOf('A'), rowOf('B')], [entryOf('A'), entryOf('B'), entryOf('W')])
    expect(res.changes).toEqual([
      { kind: 'added', ids: ['W'] },
      { kind: 'removed', ids: ['R'] },
    ])
  })

  it('compares a repeated exercise with the slot it kept, not the first slot of that exercise', () => {
    const res = diff(
      [rowOf('X', { sets: 3 }), rowOf('Y'), rowOf('X', { sets: 5 })],
      [entryOf('Y'), entryOf('W'), entryOf('X', 5)],
    )
    expect(res.changes.filter(c => c.kind === 'sets')).toEqual([])
  })

  it('compares two repeats of an exercise with their own slots when each slot is taken once', () => {
    const res = diff(
      [rowOf('A'), rowOf('X', { sets: 3 }), rowOf('X', { sets: 5 })],
      [entryOf('X', 3), entryOf('X', 5), entryOf('A')],
    )
    expect(res.changes.filter(c => c.kind === 'sets')).toEqual([])
  })

  it('compares repeats by slot when the counts differ', () => {
    const res = diff(
      [rowOf('X', { sets: 3 }), rowOf('X', { sets: 5 }), rowOf('Z')],
      [entryOf('X', 3), entryOf('X', 4)],
    )
    expect(res.changes.filter(c => c.kind === 'sets')).toEqual([{ kind: 'sets', ids: ['X'], from: 5, to: 4 }])
  })
})

describe('diffRoutineWithWorkout: a workout from another routine', () => {
  const routine = { id: 'r1', name: 'Push', ex: [{ id: 'A', sets: 3 }, { id: 'B', sets: 4 }] }

  it('reports no diff for a workout from another routine', () => {
    const res = diffRoutineWithWorkout(routine, {
      id: 's1',
      routineId: 'r-other',
      entries: [{ id: 'Z', target: { id: 'Z' }, sets: [{ weight: 1, r: 1, done: true, phase: 'work' }] }],
    })
    expect(res.hasDiff).toBe(false)
    expect(res.changes).toEqual([])
  })
})

describe('syncRoutineFromWorkout: applying a finished Workout', () => {
  const done = n => Array.from({ length: n }, () => ({ weight: 20, r: 8, done: true, phase: 'work' }))
  const sync = (ex, entries) => {
    const S = { routines: [{ id: 'r1', ex }], workouts: [{ id: 'w1', routineId: 'r1', entries }] }
    expect(syncRoutineFromWorkout(S, 'w1')).toBe(true)
    return S.routines[0].ex
  }
  const strip = ex => ex.map(({ rowId, ...rest }) => rest)

  it('carries neither a group nor a note the finished entry dropped, even if its target had them', () => {
    const ex = sync(
      [{ id: 'A', sets: 3, group: 'old', notes: 'old note' }],
      [{ id: 'A', target: { id: 'A', sets: 3, group: 'old', notes: 'old note' }, sets: done(3) }],
    )
    expect(strip(ex)).toStrictEqual([{ id: 'A', sets: 3 }])
  })

  it('drops a lone superset tag from the synced rows', () => {
    const ex = sync(
      [{ id: 'A', sets: 3 }, { id: 'B', sets: 3 }],
      [
        { id: 'A', group: 'g1', target: { id: 'A', sets: 3 }, sets: done(3) },
        { id: 'B', target: { id: 'B', sets: 3 }, sets: done(3) },
      ],
    )
    expect(ex.map(e => e.group)).toEqual([undefined, undefined])
  })

  it('keeps the Routine as it is now for a trained exercise, apart from performed sets and notes', () => {
    const ex = sync(
      [{ id: 'A', sets: 3, reps: 8, weight: 12, mode: 'time', sec: 60, prog: 'double', inc: 5 }],
      [{
        id: 'A',
        target: { id: 'A', sets: 3, reps: 8, weight: 10, mode: 'time', sec: 60, prog: 'double', inc: 5 },
        sets: [
          { sec: 75, weight: 20, done: true, phase: 'work' },
          { sec: 80, weight: 25, done: true, phase: 'work' },
        ],
      }],
    )
    expect(ex[0]).toMatchObject({ sets: 2, weight: 12, sec: 60, prog: 'double', inc: 5 })
  })

  it('trims a synced note and clamps it to 500 characters', () => {
    const ex = sync(
      [{ id: 'A', sets: 3 }],
      [{ id: 'A', target: { id: 'A', sets: 3 }, notes: `  ${'A'.repeat(600)}  `, sets: done(3) }],
    )
    expect(ex[0].notes).toHaveLength(500)
    expect(ex[0].notes).toBe('A'.repeat(500))
  })

  it('carries a note on an exercise inserted from the session', () => {
    const ex = sync(
      [{ id: 'A', sets: 3 }],
      [
        { id: 'A', target: { id: 'A', sets: 3 }, sets: done(3) },
        { id: 'B', target: { id: 'B', sets: 3 }, notes: 'Incline bench at 30°', sets: done(3) },
      ],
    )
    expect(ex.map(e => e.id)).toEqual(['A', 'B'])
    expect(ex[1].notes).toBe('Incline bench at 30°')
  })

  it('reorders trained exercises around an untouched one kept in its slot', () => {
    const ex = sync(
      [{ id: 'A', sets: 3 }, { id: 'X', sets: 3 }, { id: 'B', sets: 3 }],
      [
        { id: 'B', target: { id: 'B', sets: 3 }, sets: done(3) },
        { id: 'A', target: { id: 'A', sets: 3 }, sets: done(3) },
      ],
    )
    expect(ex.map(e => e.id)).toEqual(['B', 'X', 'A'])
  })

  it('matches two repeats of one exercise to their own slots when syncing notes', () => {
    const ex = sync(
      [{ id: 'A', sets: 3, notes: 'Flat bench cue' }, { id: 'A', sets: 3, notes: 'Close-grip bench cue' }],
      [
        { id: 'A', target: { id: 'A', sets: 3 }, notes: 'Flat bench cue', sets: done(3) },
        { id: 'A', target: { id: 'A', sets: 3 }, notes: 'Close-grip bench cue (elbows tucked)', sets: done(3) },
      ],
    )
    expect(ex.map(e => e.notes)).toEqual(['Flat bench cue', 'Close-grip bench cue (elbows tucked)'])
  })
})

describe('syncRoutineFromWorkout: row ids', () => {
  it('keeps a row id it has, and gives a fresh one to a row without a usable id', () => {
    const done = n => Array.from({ length: n }, () => ({ weight: 20, r: 8, done: true, phase: 'work' }))
    const S = {
      routines: [{ id: 'r1', ex: [{ id: 'A', rowId: 'row-1' }, { id: 'B' }, { id: 'C', rowId: '' }, { id: 'D', rowId: 7 }] }],
      workouts: [{
        id: 'w1', routineId: 'r1',
        entries: ['A', 'B', 'C', 'D'].map(id => ({ id, target: { id, sets: 3 }, sets: done(3) })),
      }],
    }
    expect(syncRoutineFromWorkout(S, 'w1')).toBe(true)
    const [kept, none, empty, numeric] = S.routines[0].ex
    expect(kept.rowId).toBe('row-1')
    for (const row of [none, empty, numeric]) {
      expect(row.rowId).toEqual(expect.any(String))
      expect(row.rowId).not.toBe('')
    }
    expect(new Set([none.rowId, empty.rowId, numeric.rowId]).size).toBe(3)
  })
})

describe('toTitleCase', () => {
  it('capitalises each word and leaves the rest of it alone', () => {
    expect(toTitleCase('barbell bench press')).toBe('Barbell Bench Press')
    expect(toTitleCase('EZ-bar curl')).toBe('EZ-bar Curl')
    expect(toTitleCase('a  b')).toBe('A  B')
  })

  it('gives an empty string for nothing', () => {
    expect(toTitleCase('')).toBe('')
    expect(toTitleCase(undefined)).toBe('')
  })
})
