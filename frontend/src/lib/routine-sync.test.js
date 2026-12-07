import { describe, it, expect } from 'vitest'
import { diffRoutineWithWorkout, syncRoutineFromWorkout } from './routine-sync.js'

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
    it('returns hasDiff: false and empty syncedEx when routine is null or missing', () => {
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry(ex1, 3)] }
      const res = diffRoutineWithWorkout(null, session)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
        syncedEx: [],
      })
    })

    it('returns hasDiff: false and routine.ex when activeWorkout is null', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const res = diffRoutineWithWorkout(routine, null)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
        syncedEx: [{ ...ex1 }],
      })
    })

    it('returns hasDiff: false when activeWorkout is a freestyle session (no routineId)', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const freeSession = { id: 's1', routineId: null, entries: [makeEntry(ex1, 4)] }
      const res = diffRoutineWithWorkout(routine, freeSession)
      expect(res.hasDiff).toBe(false)
      expect(res.changes).toEqual([])
      expect(res.syncedEx).toEqual([{ ...ex1 }])
    })

    it('returns hasDiff: false when both routine.ex and session entries are empty', () => {
      const routine = { id: 'r1', name: 'Empty', ex: [] }
      const session = { id: 's1', routineId: 'r1', entries: [] }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res).toEqual({
        hasDiff: false,
        changes: [],
        syncedEx: [],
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
      expect(res.syncedEx).toHaveLength(2)
      expect(res.syncedEx[0].sets).toBe(3)
      expect(res.syncedEx[1].sets).toBe(3)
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
      expect(res.syncedEx).toHaveLength(2)
      expect(res.syncedEx[1].id).toBe(ex2.id)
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
      expect(res.syncedEx).toHaveLength(1)
      expect(res.syncedEx[0].id).toBe(ex1.id)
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
      expect(res.syncedEx).toHaveLength(2)
      expect(res.syncedEx[0].id).toBe(ex1.id)
      expect(res.syncedEx[1].id).toBe(ex3.id)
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
      expect(res.syncedEx.map(e => e.id)).toEqual([ex2.id, ex1.id, ex3.id])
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
      expect(res.syncedEx[0].group).toBe('sg-1')
      expect(res.syncedEx[1].group).toBe('sg-1')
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
      expect(res.syncedEx[0].group).toBeUndefined()
      expect(res.syncedEx[1].group).toBeUndefined()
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
      expect(res.syncedEx[0].group).toBe('sg-1')
      expect(res.syncedEx[1].group).toBe('sg-1')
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
      expect(res.syncedEx[0].sets).toBe(4)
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
      expect(res.syncedEx[0].sets).toBe(2)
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
      expect(res.syncedEx[0].sets).toBe(3)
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
      expect(res.syncedEx).toHaveLength(1)
      expect(res.syncedEx[0].sets).toBe(3)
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
      expect(res.syncedEx[0].sets).toBe(4)
      expect(res.syncedEx[1].sets).toBe(3)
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
      expect(res.syncedEx[1].sets).toBe(4)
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
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.syncedEx[0].mode).toBe('time')
      expect(res.syncedEx[0].sec).toBe(60)
      expect(res.syncedEx[0].prog).toBe('double')
      expect(res.syncedEx[0].inc).toBe(5)
      expect(res.syncedEx[0].weight).toBe(10)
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
      expect(res.syncedEx[0].notes).toBe('Seat height 5, pin 8')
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
      expect(res.syncedEx[0].notes).toBe('Seat height 5')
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
      expect(res.syncedEx[0].notes).toBeUndefined()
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
      expect(res.syncedEx[0].notes).toBeUndefined()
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
      expect(res.syncedEx[0].notes).toBe('Seat height 5')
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
      expect(res.syncedEx[0].notes).toBeUndefined()
    })

    it('preserves note on newly added exercise in syncedEx without duplicate note tag', () => {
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
      expect(res.syncedEx).toHaveLength(2)
      expect(res.syncedEx[1].notes).toBe('Incline bench at 30°')
    })

    it('trims note and clamps to 500 characters on syncedEx', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1 }] }
      const longNote = 'A'.repeat(600)
      const session = {
        id: 's1',
        routineId: 'r1',
        entries: [makeEntry(ex1, 3, { notes: `  ${longNote}  ` })],
      }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(true)
      expect(res.syncedEx[0].notes).toHaveLength(500)
      expect(res.syncedEx[0].notes).toBe('A'.repeat(500))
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
      expect(resModified.syncedEx[0].notes).toBe('Flat bench cue')
      expect(resModified.syncedEx[1].notes).toBe('Close-grip bench cue (elbows tucked)')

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
      expect(resCleared.syncedEx[0].notes).toBeUndefined()
      expect(resCleared.syncedEx[1].notes).toBe('Close-grip bench cue')
    })
  })
  describe('Rest duration', () => {
    it('keeps each exercise\'s Rest duration, and adds none where it had none, without reporting a change', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, rest: 180 }, { ...ex2 }] }
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry({ ...ex1, rest: 180 }, 3), makeEntry(ex2, 3)] }
      const res = diffRoutineWithWorkout(routine, session)
      expect(res.hasDiff).toBe(false)
      expect(res.syncedEx[0].rest).toBe(180)
      expect(res.syncedEx[1]).not.toHaveProperty('rest')
    })

    it('writes a replacement\'s own Rest duration back to the Routine', () => {
      const routine = { id: 'r1', name: 'Push', ex: [{ ...ex1, rest: 180 }] }
      const session = { id: 's1', routineId: 'r1', entries: [makeEntry({ ...ex3, rest: 90 }, 3)] }
      const S = { routines: [routine] }
      expect(syncRoutineFromWorkout(S, 'r1', diffRoutineWithWorkout(routine, session).syncedEx)).toBe(true)
      expect(S.routines[0].ex[0]).toMatchObject({ id: ex3.id, rest: 90 })
    })
  })
})
