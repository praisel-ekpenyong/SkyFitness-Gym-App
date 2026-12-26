import { describe, it, expect } from 'vitest'
import {
  pickTargetFields,
  REST_CHOICES,
  ownRest,
  defaultConfig,
  cleanNote,
  cleanTarget,
  freestyleConfig,
  seedForReplacement,
  buildSets,
} from './target-config.ts'
import { isBodyweight } from './set-row.ts'
import { EXDB } from './exercises.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const CARDIO = EXDB.find(e => e.bodyPart === 'cardio').id
const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight').id
const BW = EXDB.find(e => e.eq === 'body weight').id

const emptyS = { workouts: [], exWeights: {} }

describe('pickTargetFields', () => {
  it('keeps only the fields carried by the given mode and drops nullish or transient keys', () => {
    const raw = {
      id: LIFT,
      sets: 3,
      mode: 'reps',
      reps: 10,
      repsMin: 8,
      repsMax: 12,
      side: true,
      weight: 60,
      prog: 'linear',
      inc: 2.5,
      sec: 45,
      min: 20,
      speed: 8,
      rest: 90,
      group: 'g1',
      notes: 'Focus',
      rowId: 'r1',
      name: 'Bench',
      name: 1,
      bodyweight: undefined,
    }
    expect(pickTargetFields(raw, 'reps')).toEqual({
      id: LIFT,
      sets: 3,
      mode: 'reps',
      reps: 10,
      repsMin: 8,
      repsMax: 12,
      side: true,
      weight: 60,
      prog: 'linear',
      inc: 2.5,
      rest: 90,
      group: 'g1',
      notes: 'Focus',
    })
    expect(pickTargetFields(raw, 'time')).toEqual({
      id: LIFT,
      sets: 3,
      mode: 'reps',
      weight: 60,
      prog: 'linear',
      inc: 2.5,
      sec: 45,
      rest: 90,
      group: 'g1',
      notes: 'Focus',
    })
    expect(pickTargetFields(raw, 'cardio')).toEqual({
      id: LIFT,
      sets: 3,
      mode: 'reps',
      min: 20,
      speed: 8,
      rest: 90,
      group: 'g1',
      notes: 'Focus',
    })
  })
})

describe('REST_CHOICES and ownRest', () => {
  it('exposes the standard rest choices in seconds', () => {
    expect(REST_CHOICES.length).toBeGreaterThan(0)
    expect(Object.isFrozen(REST_CHOICES)).toBe(true)
  })

  it('returns positive finite rest values and null otherwise', () => {
    expect(ownRest({ rest: 90 })).toBe(90)
    expect(ownRest({ rest: 0 })).toBeNull()
    expect(ownRest({ rest: -30 })).toBeNull()
    expect(ownRest({ rest: Number.NaN })).toBeNull()
    expect(ownRest({ rest: null })).toBeNull()
    expect(ownRest({})).toBeNull()
    expect(ownRest(null)).toBeNull()
  })
})

describe('defaultConfig', () => {
  it('gives each mode a sensible starting point', () => {
    expect(defaultConfig(LIFT, builtIns)).toEqual({ sets: 3, reps: 10, weight: 0, mode: 'reps' })
    expect(defaultConfig(CARDIO, builtIns)).toEqual({ sets: 1, min: 20, speed: 8 })
    expect(defaultConfig(LIFT, builtIns, 'time')).toEqual({ sets: 3, sec: 45, weight: 0, mode: 'time' })
  })

  it('stores no bodyweight flag that only repeats the catalogue (Default decides)', () => {
    expect(defaultConfig(BW, builtIns)).toEqual({ sets: 3, reps: 10, weight: 0, mode: 'reps' })
    expect(defaultConfig(BW, builtIns, 'time')).toEqual({ sets: 3, sec: 45, weight: 0, mode: 'time' })
    expect('bodyweight' in defaultConfig(LIFT, builtIns)).toBe(false)
  })

  it('still reads a body-weight exercise as body weight through the catalogue', () => {
    expect(isBodyweight({ id: BW, ...defaultConfig(BW, builtIns) }, builtIns)).toBe(true)
    expect(isBodyweight({ id: LIFT, ...defaultConfig(LIFT, builtIns) }, builtIns)).toBe(false)
  })
})

describe('freestyleConfig', () => {
  it('inherits the last target and completed set count for a newly added exercise', () => {
    const S = {
      exWeights: {},
      workouts: [{
        date: '2026-01-01',
        entries: [{
          id: LIFT,
          target: { mode: 'reps', sets: 4, reps: 8, weight: 60, prog: 'linear' },
          sets: [
            { weight: 60, r: 8, done: true },
            { weight: 62.5, r: 7, done: true },
            { weight: 62.5, r: 6, done: true },
            { weight: 62.5, r: 5, done: true },
          ],
        }],
      }],
    }
    const cfg = freestyleConfig(S, { id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 0 })

    expect(cfg).toEqual({ id: LIFT, mode: 'reps', sets: 4, reps: 8, weight: 60, prog: 'linear' })
    expect(buildSets(S, cfg)).toEqual([
      { weight: 62.5, r: 8, done: false },
      { weight: 62.5, r: 7, done: false },
      { weight: 62.5, r: 6, done: false },
      { weight: 62.5, r: 5, done: false },
    ])
  })

  it('leaves the note of the last workout behind', () => {
    const S = /** @type {any} */ ({
      exWeights: {},
      workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, target: { sets: 1, reps: 8, weight: 60, notes: 'shoulder hurt' }, notes: 'shoulder hurt', sets: [{ weight: 60, r: 8, done: true }] }] }],
    })
    const cfg = freestyleConfig(S, { id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 0 })
    expect(cfg).toMatchObject({ reps: 8, weight: 60 })
    expect(cfg).not.toHaveProperty('notes')
  })

  it('inherits the target for timed and cardio exercises too', () => {
    const timed = {
      exWeights: {},
      workouts: [{
        date: '2026-01-02',
        entries: [{
          id: LIFT,
          target: { mode: 'time', sets: 2, sec: 60, weight: 15 },
          sets: [{ sec: 55, weight: 15, done: true }, { sec: 60, weight: 17.5, done: true }],
        }],
      }],
    }
    const cardio = {
      exWeights: {},
      workouts: [{
        date: '2026-01-03',
        entries: [{
          id: CARDIO,
          target: { sets: 2, min: 30, speed: 7 },
          sets: [{ min: 28, speed: 7, done: true }, { min: 30, speed: 7.5, done: true }],
        }],
      }],
    }

    const timedCfg = freestyleConfig(timed, { id: LIFT, mode: 'time', sets: 3, sec: 45, weight: 0 })
    expect(timedCfg).toEqual({ id: LIFT, mode: 'time', sets: 2, sec: 60, weight: 15 })
    expect(buildSets(timed, timedCfg)).toEqual([
      { sec: 55, weight: 15, done: false },
      { sec: 60, weight: 17.5, done: false },
    ])

    const cardioCfg = freestyleConfig(cardio, { id: CARDIO, sets: 1, min: 20, speed: 8 })
    expect(cardioCfg).toEqual({ id: CARDIO, sets: 2, min: 30, speed: 7 })
    expect(buildSets(cardio, cardioCfg)).toEqual([
      { min: 28, speed: 7, done: false },
      { min: 30, speed: 7.5, done: false },
    ])
  })

  it('inherits from the stream Previous session, not a newer different-shape Workout elsewhere', () => {
    const S = {
      workouts: [
        {
          date: '2026-01-01', routineId: 'a', unit: 'kg',
          entries: [{ id: LIFT, target: { mode: 'reps', sets: 3, reps: 10, weight: 50 }, sets: [{ weight: 50, r: 10, done: true }, { weight: 50, r: 10, done: true }, { weight: 50, r: 10, done: true }] }],
        },
        {
          date: '2026-01-02', routineId: 'b', unit: 'kg',
          entries: [{ id: LIFT, target: { mode: 'reps', sets: 4, reps: 8, weight: 60 }, sets: [{ weight: 60, r: 8, done: true }, { weight: 60, r: 8, done: true }, { weight: 60, r: 8, done: true }, { weight: 60, r: 8, done: true }] }],
        },
      ],
    }
    expect(freestyleConfig(S, { id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 0 }))
      .toEqual({ id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 50 })
  })

  it('keeps the supplied defaults when there is no completed matching workout', () => {
    const cfg = freestyleConfig(emptyS, { id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 50 })
    expect(cfg).toEqual({ id: LIFT, mode: 'reps', sets: 3, reps: 10, weight: 50 })
  })
})

describe('buildSets', () => {
  it('builds reps sets from the plan when there is no history', () => {
    expect(buildSets(emptyS, { id: LIFT, sets: 3, reps: 8, weight: 50 }))
      .toEqual([{ weight: 50, r: 8, done: false }, { weight: 50, r: 8, done: false }, { weight: 50, r: 8, done: false }])
  })

  it('builds timed sets, carrying the planned duration and load', () => {
    expect(buildSets(emptyS, { id: LIFT, mode: 'time', sets: 2, sec: 60, weight: 20 }))
      .toEqual([{ sec: 60, weight: 20, done: false }, { sec: 60, weight: 20, done: false }])
  })

  it('builds cardio sets unchanged', () => {
    expect(buildSets(emptyS, { id: CARDIO, sets: 1, min: 25, speed: 9 }))
      .toEqual([{ min: 25, speed: 9, done: false }])
  })

  it('carries last time\'s numbers forward within the same mode', () => {
    const S = { exWeights: {}, workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, target: { mode: 'time' }, sets: [{ sec: 70, weight: 10, done: true }] }] }] }
    expect(buildSets(S, { id: LIFT, mode: 'time', sets: 2, sec: 45, weight: 0 }))
      .toEqual([{ sec: 70, weight: 10, done: false }, { sec: 70, weight: 10, done: false }])
  })

  it('does not seed a duration from a rep count when an exercise switches to time', () => {
    const S = { exWeights: {}, workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, sets: [{ weight: 60, r: 10, done: true }] }] }] }
    expect(buildSets(S, { id: LIFT, mode: 'time', sets: 1, sec: 45, weight: 0 }))
      .toEqual([{ sec: 45, weight: 0, done: false }])
  })

  it('does not seed reps from a timed set when an exercise switches back', () => {
    const S = { exWeights: {}, workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, target: { mode: 'time' }, sets: [{ sec: 70, weight: 10, done: true }] }] }] }
    expect(buildSets(S, { id: LIFT, mode: 'reps', sets: 1, reps: 8, weight: 40 }))
      .toEqual([{ weight: 10, r: 8, done: false }])
  })

  it('still prefers the confirmed working weight for reps sets', () => {
    const S = {
      workouts: [
        { date: '2025-12-01', entries: [{ id: LIFT, sets: [{ weight: 75, r: 5, done: true }] }] },
        { date: '2026-01-01', entries: [{ id: LIFT, sets: [{ weight: 60, r: 10, done: true }] }] },
      ],
    }
    expect(buildSets(S, { id: LIFT, sets: 1, reps: 8, weight: 50 })).toEqual([{ weight: 75, r: 10, done: false }])
  })

  it('can preserve each last set weight for freestyle instead of using the working-weight hint', () => {
    const S = {
      exWeights: { [LIFT]: { weight: 75 } },
      workouts: [{
        date: '2026-01-01',
        entries: [{
          id: LIFT,
          sets: [
            { weight: 60, r: 10, done: true }, { weight: 62.5, r: 8, done: true },
          ],
        }],
      }],
    }
    expect(buildSets(S, { id: LIFT, sets: 2, reps: 8, weight: 50 }, { preferLast: true }))
      .toEqual([{ weight: 60, r: 10, done: false }, { weight: 62.5, r: 8, done: false }])
  })

  it('leaves another Routine\'s heavier lift out of a routine-backed session', () => {
    const S = {
      exWeights: { [LIFT]: { weight: 90 } },
      workouts: [{
        date: '2026-01-01',
        routineId: 'other',
        entries: [{
          id: LIFT,
          target: { sets: 1, weight: 50 },
          sets: [{ weight: 90, r: 10, done: true }],
        }],
      }],
    }
    expect(buildSets(S, { id: LIFT, sets: 1, reps: 8, weight: 50 }, { routineId: 'r1' }))
      .toEqual([{ weight: 50, r: 8, done: false }])
  })

  it('reads the working-weight hint only when the session has no Routine behind it', () => {
    const S = {
      workouts: [
        { date: '2025-12-01', routineId: 'other', entries: [{ id: LIFT, sets: [{ weight: 75, r: 5, done: true }] }] },
        {
          date: '2026-01-01',
          routineId: 'other',
          entries: [{
            id: LIFT,
            target: { sets: 1, weight: 50 },
            sets: [{ weight: 60, r: 10, done: true }],
          }],
        },
      ],
    }
    expect(buildSets(S, { id: LIFT, sets: 1, reps: 8, weight: 50 }))
      .toEqual([{ weight: 75, r: 10, done: false }])
    expect(buildSets(S, { id: LIFT, sets: 1, reps: 8, weight: 50 }, { routineId: 'r1' }))
      .toEqual([{ weight: 50, r: 8, done: false }])
  })

  it('carries the Routine\'s own working weight onto a new stream, at the plan\'s top reps', () => {
    const S = {
      exWeights: {},
      workouts: [{
        date: '2026-01-01',
        routineId: 'r1',
        entries: [{
          id: LIFT,
          target: { sets: 1, reps: 8, weight: 50 },
          sets: [{ weight: 60, r: 10, done: true }],
        }],
      }],
    }
    expect(buildSets(S, { id: LIFT, sets: 1, reps: 12, weight: 50 }, { routineId: 'r1', seedWeightOnly: true }))
      .toEqual([{ weight: 60, r: 12, done: false }])
  })

  it('seeds the working weight from the Previous session in another Routine at the slot target reps, not the same-Routine seed', () => {
    const cfg = { id: LIFT, sets: 4, reps: 8, weight: 95, mode: 'reps' }
    const rows = (w, r, n) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
    const S = {
      unit: 'kg',
      workouts: [
        { id: 'w-push', date: '2026-11-02', routineId: 'r1', unit: 'kg', entries: [{ id: LIFT, target: { sets: 4, reps: 8, weight: 95, mode: 'reps' }, sets: rows(95, 8, 4) }] },
        { id: 'w-pull', date: '2026-11-04', routineId: 'other', unit: 'kg', entries: [{ id: LIFT, target: { sets: 4, reps: 8, weight: 60, mode: 'reps' }, sets: rows(60, 5, 4) }] },
      ],
    }
    expect(buildSets(S, cfg, { routineId: 'r1', at: { entries: [cfg], index: 0 } }))
      .toEqual(Array.from({ length: 4 }, () => ({ weight: 60, r: 8, done: false })))
  })

  it('seeds timed rows from the Previous session in another Routine when the slot has a stream there', () => {
    const cfg = { id: LIFT, mode: 'time', sets: 2, sec: 45, weight: 5 }
    const holds = (sec, weight) => [{ sec, weight, done: true }, { sec, weight, done: true }]
    const S = {
      unit: 'kg',
      workouts: [
        { id: 'w-push', date: '2026-11-02', routineId: 'r1', unit: 'kg', entries: [{ id: LIFT, target: { mode: 'time', sets: 2, sec: 45, weight: 10 }, sets: holds(30, 10) }] },
        { id: 'w-pull', date: '2026-11-04', routineId: 'other', unit: 'kg', entries: [{ id: LIFT, target: { mode: 'time', sets: 2, sec: 45, weight: 20 }, sets: holds(70, 20) }] },
      ],
    }
    expect(buildSets(S, cfg, { routineId: 'r1', at: { entries: [cfg], index: 0 } }))
      .toEqual([{ sec: 70, weight: 20, done: false }, { sec: 70, weight: 20, done: false }])
  })

  it('keeps the lone-slot row merge for a slot with no stream entry, seeding from every Entry of the latest Workout', () => {
    const cfg = { id: LIFT, sets: 6, reps: 5, weight: 100, mode: 'reps' }
    const logged = (w, r) => ({ id: LIFT, target: { sets: 3, reps: r, weight: w, mode: 'reps' }, sets: Array.from({ length: 3 }, () => ({ weight: w, r, done: true })) })
    const S = { unit: 'kg', workouts: [{ id: 'w1', date: '2026-01-01', routineId: 'r1', unit: 'kg', entries: [logged(50, 8), logged(30, 12)] }] }
    expect(buildSets(S, cfg, { routineId: 'r1', at: { entries: [cfg], index: 0 } }).map(s => [s.weight, s.r]))
      .toEqual([[50, 8], [50, 8], [50, 8], [30, 12], [30, 12], [30, 12]])
  })

  it('carries the Routine\'s working weight onto a new timed stream but not the old duration', () => {
    const S = {
      exWeights: {},
      workouts: [{
        date: '2026-01-01',
        routineId: 'r1',
        entries: [{
          id: LIFT,
          target: { mode: 'time', sets: 1, sec: 45, weight: 20 },
          sets: [{ sec: 30, weight: 20, done: true }],
        }],
      }],
    }
    expect(buildSets(S, { id: LIFT, mode: 'time', sets: 1, sec: 60, weight: 20 }, { routineId: 'r1', seedWeightOnly: true }))
      .toEqual([{ sec: 60, weight: 20, done: false }])
  })
})

describe('seedForReplacement', () => {
  it('pre-populates defaultConfig when no history exists and preserves setsCount', () => {
    const S = { workouts: [], exWeights: {} }
    const res = seedForReplacement(S, LIFT, null, 4, null)
    expect(res).toEqual({
      ...defaultConfig(LIFT, builtIns),
      sets: 4,
    })
  })

  it('falls back to base.sets if setsCount is nullish', () => {
    const S = { workouts: [], exWeights: {} }
    const base = defaultConfig(LIFT, builtIns)
    expect(seedForReplacement(S, LIFT, null, null, null).sets).toBe(base.sets)
    expect(seedForReplacement(S, LIFT, null, undefined, null).sets).toBe(base.sets)
  })

  it('uses lastEntryFor when no routineId provided', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: LIFT, target: { reps: 8, weight: 60, sets: 5 }, sets: [{ weight: 60, r: 8, done: true }] },
          ],
        },
      ],
      exWeights: {},
    }
    const res = seedForReplacement(S, LIFT, null, 3, null)
    expect(res.reps).toBe(8)
    expect(res.weight).toBe(60)
    expect(res.sets).toBe(3)
  })

  it('seeds a Routine replacement from that Routine only, not a heavier Routine or Best (ADR 0011)', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'routine-a',
          entries: [
            { id: LIFT, target: { reps: 8, weight: 60 }, sets: [{ weight: 60, r: 8, done: true }] },
          ],
        },
        {
          date: '2026-10-02',
          routineId: 'routine-b',
          entries: [
            { id: LIFT, target: { reps: 5, weight: 100 }, sets: [{ weight: 100, r: 5, done: true }] },
          ],
        },
      ],
      exWeights: {},
    }
    const res = seedForReplacement(S, LIFT, 'routine-a', 3, null)
    expect(res.reps).toBe(8)
    expect(res.weight).toBe(60)
    expect(res.sets).toBe(3)
  })

  it('seeds a Routine replacement with no history in that Routine from the default config, not another Routine', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'other-routine',
          entries: [
            { id: LIFT, target: { reps: 6, weight: 90 }, sets: [{ weight: 90, r: 6, done: true }] },
          ],
        },
      ],
      exWeights: {},
    }
    const res = seedForReplacement(S, LIFT, 'routine-a', 3, null)
    expect(res).toEqual({ ...defaultConfig(LIFT, builtIns), sets: 3 })
  })

  it('overrides weight with Best when Best > 0 and not bodyweight', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: LIFT, target: { reps: 10, weight: 50 }, sets: [{ weight: 50, r: 10, done: true }] },
          ],
        },
        { date: '2026-10-05', entries: [{ id: LIFT, sets: [{ weight: 85, r: 3, done: true }] }] },
      ],
    }
    const res = seedForReplacement(S, LIFT, null, 3, null)
    expect(res.reps).toBe(10)
    expect(res.weight).toBe(85)
  })

  it('does NOT override weight with Best for bodyweight exercises', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: BW, target: { reps: 15, weight: 0 }, sets: [{ weight: 0, r: 15, done: true }] },
          ],
        },
      ],
      exWeights: {
        [BW]: { weight: 20, date: '2026-10-05' },
      },
    }
    const res = seedForReplacement(S, BW, null, 3, null)
    expect(res).not.toHaveProperty('bodyweight')
    expect(isBodyweight({ ...res, id: BW }, builtIns)).toBe(true)
    expect(res.weight).toBe(0)
  })

  it('strips notes from past target history per ADR 0015', () => {
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: LIFT, target: { reps: 8, weight: 60, sets: 5, notes: 'Pin 4' }, sets: [{ weight: 60, r: 8, done: true }] },
          ],
        },
      ],
      exWeights: {},
    }
    const res = seedForReplacement(S, LIFT, null, 3, null)
    expect(res.notes).toBeUndefined()
  })

  it('seeds each duplicate slot in a Routine from its own past Target, not the first slot\'s', () => {
    const S = {
      routines: [
        {
          id: 'r1',
          name: 'Push',
          ex: [
            { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
            { id: LIFT, sets: 3, reps: 10, weight: 60, mode: 'reps' },
          ],
        },
      ],
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'r1',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
            { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 10, done: true }] },
          ],
        },
      ],
    }
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 0 })).toEqual({ sets: 3, reps: 5, weight: 100, mode: 'reps' })
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 1 })).toEqual({ sets: 3, reps: 10, weight: 60, mode: 'reps' })
  })

  it('tells duplicate slots of one shape apart by Target weight', () => {
    const S = {
      routines: [
        {
          id: 'r1',
          name: 'Push',
          ex: [
            { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
            { id: LIFT, sets: 3, reps: 5, weight: 60, mode: 'reps' },
          ],
        },
      ],
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'r1',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
            { id: LIFT, target: { sets: 3, reps: 5, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 5, done: true }] },
          ],
        },
      ],
    }
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 0 }).weight).toBe(100)
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 1 }).weight).toBe(60)
  })

  it('seeds from an unclaimed Entry when replacing another exercise into a second slot, else defaultConfig', () => {
    const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id
    const base = defaultConfig(LIFT, builtIns)
    const S = {
      routines: [
        {
          id: 'r1',
          name: 'Push',
          ex: [
            { id: LIFT, sets: 3, reps: 5, weight: 100, mode: 'reps' },
            { id: OTHER, sets: 3, reps: 8, weight: 40, mode: 'reps' },
          ],
        },
      ],
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'r1',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
            { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 10, done: true }] },
          ],
        },
      ],
    }
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 1 })).toEqual({ sets: 3, reps: 10, weight: 60, mode: 'reps' })

    S.workouts = [{ ...S.workouts[0], entries: S.workouts[0].entries.slice(0, 1) }]
    expect(seedForReplacement(S, LIFT, 'r1', 4, { entries: S.routines[0].ex, index: 1 })).toEqual({ ...base, sets: 4 })
  })

  it('keeps lone-slot Routine behaviour unchanged when replacing at an index', () => {
    const S = {
      routines: [
        { id: 'r1', name: 'Push', ex: [{ id: LIFT, sets: 3, reps: 8, weight: 60, mode: 'reps' }] },
      ],
      workouts: [
        {
          date: '2026-10-01',
          routineId: 'r1',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 8, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 8, done: true }] },
          ],
        },
      ],
    }
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 0 })).toEqual({ sets: 3, reps: 8, weight: 60, mode: 'reps' })
  })

  it('seeds a replacement candidate from its Previous session in another Routine', () => {
    const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id
    const S = {
      routines: [
        { id: 'r1', name: 'Push', ex: [{ id: OTHER, sets: 3, reps: 8, weight: 40, mode: 'reps' }] },
        { id: 'r2', name: 'Pull', ex: [{ id: LIFT, sets: 3, reps: 8, weight: 60, mode: 'reps' }] },
      ],
      workouts: [
        { date: '2026-10-01', routineId: 'r1', unit: 'kg', entries: [{ id: LIFT, target: { sets: 3, reps: 8, weight: 95, mode: 'reps' }, sets: [{ weight: 95, r: 8, done: true }] }] },
        { date: '2026-10-02', routineId: 'r2', unit: 'kg', entries: [{ id: LIFT, target: { sets: 3, reps: 8, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 8, done: true }] }] },
      ],
    }
    expect(seedForReplacement(S, LIFT, 'r1', 3, { entries: S.routines[0].ex, index: 0 }))
      .toEqual({ sets: 3, reps: 8, weight: 60, mode: 'reps' })
  })

  it('is slot-aware in Freestyle and skips Best for duplicate slots', () => {
    const base = defaultConfig(LIFT, builtIns)
    const S = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
            { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: [{ weight: 60, r: 10, done: true }] },
          ],
        },
      ],
      active: {
        routineId: null,
        entries: [
          { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [] },
          { id: LIFT, target: { sets: 3, reps: 10, weight: 60, mode: 'reps' }, sets: [] },
        ],
      },
    }
    expect(seedForReplacement(S, LIFT, null, 3, { entries: S.active.entries, index: 1 })).toEqual({ sets: 3, reps: 10, weight: 60, mode: 'reps' })

    const noOwnHistory = {
      workouts: [
        {
          date: '2026-10-01',
          entries: [
            { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [{ weight: 100, r: 5, done: true }] },
          ],
        },
      ],
      active: {
        routineId: null,
        entries: [
          { id: LIFT, target: { sets: 3, reps: 5, weight: 100, mode: 'reps' }, sets: [] },
          { id: LIFT, target: { sets: 3, reps: 12, weight: 40, mode: 'reps' }, sets: [] },
        ],
      },
    }
    expect(seedForReplacement(noOwnHistory, LIFT, null, 3, { entries: noOwnHistory.active.entries, index: 1 })).toEqual({ ...base, sets: 3 })
  })
})

describe('cleanNote', () => {
  it('trims leading and trailing whitespace', () => {
    expect(cleanNote('  hello world  ')).toBe('hello world')
  })

  it('slices strings longer than 500 characters to 500 characters', () => {
    const long = 'x'.repeat(600)
    const res = cleanNote(long)
    expect(res).toHaveLength(500)
    expect(res).toBe('x'.repeat(500))
  })

  it('returns undefined for empty strings and whitespace-only strings', () => {
    expect(cleanNote('')).toBeUndefined()
    expect(cleanNote('   ')).toBeUndefined()
    expect(cleanNote('\n\t  \n')).toBeUndefined()
  })

  it('returns undefined for non-string inputs', () => {
    expect(cleanNote(null)).toBeUndefined()
    expect(cleanNote(undefined)).toBeUndefined()
    expect(cleanNote(123)).toBeUndefined()
    expect(cleanNote({})).toBeUndefined()
    expect(cleanNote([])).toBeUndefined()
  })
})

describe('cleanTarget', () => {
  const BENCH = EXDB.find(e => /barbell bench press/i.test(e.name)).id
  const PUSH_UP = EXDB.find(e => e.name === 'push-up').id
  const clean = (cfg, mode = 'reps', routine = null) => cleanTarget({ id: BENCH, ...cfg }, mode, builtIns, routine)

  it('rounds per-side reps up to even', () => {
    expect(clean({ sets: 3, reps: 9, side: true })).toMatchObject({ reps: 10, side: true })
  })

  it('clamps repsMin to [1, reps] only under double progression', () => {
    expect(clean({ reps: 8, prog: 'double', repsMin: 20 }).repsMin).toBe(8)
    expect(clean({ reps: 8, prog: 'double', repsMin: -3 }).repsMin).toBe(1)
    expect(clean({ reps: 8, prog: 'linear', repsMin: 5 }).repsMin).toBeUndefined()
    expect(clean({ reps: 8, repsMin: 5 }, 'reps', { prog: 'double' }).repsMin).toBe(5)
  })

  it('keeps repsMax only for unloaded bodyweight, raised to at least reps', () => {
    expect(cleanTarget({ id: PUSH_UP, reps: 12, repsMax: 5 }, 'reps', builtIns).repsMax).toBe(12)
    expect(cleanTarget({ id: PUSH_UP, reps: 12, repsMax: 20 }, 'reps', builtIns).repsMax).toBe(20)
    expect(cleanTarget({ id: PUSH_UP, reps: 12, weight: 10, repsMax: 20 }, 'reps', builtIns).repsMax).toBeUndefined()
    expect(clean({ reps: 12, repsMax: 20 }).repsMax).toBeUndefined()
  })

  it('keeps weight and speed non-negative and cleans the note', () => {
    expect(clean({ weight: -5 }).weight).toBe(0)
    expect(clean({ speed: -2 }, 'cardio').speed).toBe(0)
    expect(clean({ notes: '  hi  ' }).notes).toBe('hi')
    expect(clean({ notes: '   ' })).not.toHaveProperty('notes')
  })

  it('carries only the fields of the Mode and never the id', () => {
    const out = clean({ reps: 8, sec: 30 })
    expect(out).not.toHaveProperty('sec')
    expect(out).not.toHaveProperty('id')
  })
})

describe('cleanTarget defaults and cleaning', () => {
  const BENCH = EXDB.find(e => /barbell bench press/i.test(e.name)).id
  const PUSH_UP = EXDB.find(e => e.name === 'push-up').id
  const at = (cfg, mode = 'reps', routine = null) => cleanTarget({ id: BENCH, ...cfg }, mode, builtIns, routine)
  const pw = cfg => cleanTarget({ id: PUSH_UP, ...cfg }, 'reps', builtIns)

  it('fills each mode\'s defaults when the config carries nothing', () => {
    expect(at({})).toEqual({ sets: 3, mode: 'reps', reps: 10, weight: 0 })
    expect(at({}, 'time')).toEqual({ sets: 3, mode: 'time', sec: 45, weight: 0 })
    expect(at({}, 'cardio')).toEqual({ sets: 1, min: 20, speed: 8 })
  })

  it('falls back when a count is blank, null or unreadable, and rounds and clamps the rest', () => {
    expect(at({ sets: '' }).sets).toBe(3)
    expect(at({ sets: null }).sets).toBe(3)
    expect(at({ sets: 'abc' }).sets).toBe(3)
    expect(at({ sets: 2.6 }).sets).toBe(3)
    expect(at({ sets: 0 }).sets).toBe(1)
    expect(at({ sets: -4 }).sets).toBe(1)
    expect(at({ reps: 'x' }).reps).toBe(10)
    expect(at({ min: 'x' }, 'cardio').min).toBe(20)
    expect(at({ sec: null }, 'time').sec).toBe(45)
    expect(at({ speed: 'x' }, 'cardio').speed).toBe(8)
    expect(at({ speed: 0 }, 'cardio').speed).toBe(0)
  })

  it('keeps an unreadable weight at zero and drops a non-positive increment', () => {
    expect(at({ weight: 'abc' }).weight).toBe(0)
    expect(at({ weight: 12.5 }).weight).toBe(12.5)
    expect(at({ inc: 0 })).not.toHaveProperty('inc')
    expect(at({ inc: -1 })).not.toHaveProperty('inc')
    expect(at({ inc: 2.5 }).inc).toBe(2.5)
    expect(at({ prog: '' })).not.toHaveProperty('prog')
    expect(at({ rest: 0 })).not.toHaveProperty('rest')
    expect(at({ rest: 90 }).rest).toBe(90)
  })

  it('defaults the bottom of a rep range to two under the top when none is readable', () => {
    expect(at({ reps: 8, prog: 'double' }).repsMin).toBe(6)
    expect(at({ reps: 8, prog: 'double', repsMin: 0 }).repsMin).toBe(6)
    expect(at({ reps: 8, prog: 'double', repsMin: 'x' }).repsMin).toBe(6)
    expect(at({ reps: 2, prog: 'double' }).repsMin).toBe(1)
  })

  it('drops a rep-range top of zero or none on an unloaded bodyweight exercise', () => {
    expect(pw({ reps: 12, repsMax: 0 })).not.toHaveProperty('repsMax')
    expect(pw({ reps: 12 })).not.toHaveProperty('repsMax')
  })

  it('stores a bodyweight flag only when it differs from the catalogue, and never for cardio', () => {
    expect(pw({ reps: 12, bodyweight: false }).bodyweight).toBe(false)
    expect(pw({ reps: 12, bodyweight: true })).not.toHaveProperty('bodyweight')
    expect(at({ bodyweight: true }).bodyweight).toBe(true)
    expect(cleanTarget({ id: PUSH_UP, bodyweight: false, sets: 2 }, 'cardio', builtIns))
      .not.toHaveProperty('bodyweight')
  })
})

describe('pickTargetFields with a field no mode carries', () => {
  it('ignores the unknown field instead of failing', () => {
    expect(pickTargetFields({ sets: 2, reps: 8, somethingElse: 9 }, 'reps')).toEqual({ sets: 2, reps: 8 })
  })
})

describe('buildSets with a supplied previous session', () => {
  const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id
  const historyS = {
    workouts: [{
      date: '2026-01-01',
      entries: [{
        id: LIFT,
        target: { sets: 1, reps: 8, weight: 50, mode: 'reps' },
        sets: [{ weight: 75, r: 5, done: true }],
      }],
    }],
  }
  const cfg = { id: LIFT, sets: 1, reps: 8, weight: 50 }
  const supplied = { sets: [{ weight: 33, r: 9, done: true }] }

  it('seeds reps from the supplied sets but the weight from the confirmed working weight', () => {
    expect(buildSets(historyS, cfg, { last: supplied })).toEqual([{ weight: 75, r: 9, done: false }])
  })

  it('falls back to the plan when a supplied empty previous session says there is none', () => {
    expect(buildSets(historyS, cfg, { last: null })).toEqual([{ weight: 50, r: 8, done: false }])
  })

  it('carries only the weight of a supplied timed set when seeding by weight, and the whole set otherwise', () => {
    const timed = { id: LIFT, mode: 'time', sets: 1, sec: 60, weight: 5 }
    const last = { sets: [{ sec: 30, weight: 20, done: true }] }
    expect(buildSets(historyS, timed, { last, seedWeightOnly: true }))
      .toEqual([{ sec: 60, weight: 20, done: false }])
    expect(buildSets(historyS, timed, { last }))
      .toEqual([{ sec: 30, weight: 20, done: false }])
  })

  it('reads the working-weight hint for a lone slot and for a slot beside another exercise', () => {
    expect(buildSets(historyS, cfg, { last: supplied, at: { entries: [{ id: LIFT }], index: 0 } }))
      .toEqual([{ weight: 75, r: 9, done: false }])
    expect(buildSets(historyS, cfg, { last: supplied, at: { entries: [{ id: OTHER }, { id: LIFT }], index: 1 } }))
      .toEqual([{ weight: 75, r: 9, done: false }])
    expect(buildSets(historyS, cfg, { last: supplied, at: { entries: [null, { id: LIFT }], index: 1 } }))
      .toEqual([{ weight: 75, r: 9, done: false }])
    expect(buildSets(historyS, cfg, { last: supplied, at: { index: 0 } }))
      .toEqual([{ weight: 75, r: 9, done: false }])
  })

  it('keeps the supplied set\'s weight for a duplicate slot instead of the working-weight hint', () => {
    expect(buildSets(historyS, cfg, { last: supplied, at: { entries: [{ id: LIFT }, { id: OTHER }], index: 1 } }))
      .toEqual([{ weight: 33, r: 9, done: false }])
  })
})

describe('seedForReplacement best weight', () => {
  const OTHER = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight' && e.id !== LIFT).id

  it('does not seed a bodyweight exercise with its best weight', () => {
    const S = {
      workouts: [{
        date: '2026-10-01',
        entries: [{
          id: BW,
          target: { reps: 15, weight: 0, sets: 3 },
          sets: [{ weight: 20, r: 15, done: true }],
        }],
      }],
    }
    const res = seedForReplacement(S, BW, null, 3, null)
    expect(res.weight).toBe(0)
    expect(res.reps).toBe(15)
  })

  it('seeds the best weight when replacing into a slot beside a different exercise', () => {
    const S = {
      workouts: [{
        date: '2026-10-01',
        entries: [{
          id: LIFT,
          target: { reps: 10, weight: 50, sets: 3 },
          sets: [{ weight: 85, r: 3, done: true }],
        }],
      }],
      active: {
        routineId: null,
        entries: [
          { id: OTHER, target: { sets: 3, reps: 8, weight: 40 }, sets: [] },
          { id: LIFT, target: { sets: 3, reps: 12, weight: 40 }, sets: [] },
        ],
      },
    }
    expect(seedForReplacement(S, LIFT, null, 3, { entries: S.active.entries, index: 1 }).weight).toBe(85)
  })
})
