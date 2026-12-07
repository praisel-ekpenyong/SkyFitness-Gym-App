import { describe, it, expect } from 'vitest'
import { isEntryIndex, setsDone, workSetsDone, hasWork, isExerciseDone, sessionProgress } from './session-progress.js'
import { EXDB } from './exercises.js'

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && e.eq !== 'body weight').id

describe('isEntryIndex', () => {
  it('accepts whole numbers within the entries array bounds', () => {
    const entries = [{ id: 'a' }, { id: 'b' }]
    expect(isEntryIndex(entries, 0)).toBe(true)
    expect(isEntryIndex(entries, 1)).toBe(true)
  })

  it('rejects out-of-bounds, non-integer, and non-array inputs', () => {
    const entries = [{ id: 'a' }]
    expect(isEntryIndex(entries, -1)).toBe(false)
    expect(isEntryIndex(entries, 1)).toBe(false)
    expect(isEntryIndex(entries, 0.5)).toBe(false)
    expect(isEntryIndex(entries, '0')).toBe(false)
    expect(isEntryIndex(entries, null)).toBe(false)
    expect(isEntryIndex(null, 0)).toBe(false)
    expect(isEntryIndex(undefined, 0)).toBe(false)
    expect(isEntryIndex({}, 0)).toBe(false)
  })
})

describe('setsDone', () => {
  it('counts every performed set including warm-ups', () => {
    const w = {
      entries: [{
        id: LIFT,
        sets: [
          { phase: 'warmup', weight: 20, r: 5, done: true },
          { phase: 'warmup', weight: 30, r: 5, done: false },
          { phase: 'work', weight: 60, r: 5, done: true },
          { phase: 'work', weight: 60, r: 5, done: 1 },
          { phase: 'work', weight: 60, r: 5, done: false },
        ],
      }],
    }
    expect(setsDone(w)).toBe(3)
  })

  it('returns 0 for nullish or empty workouts', () => {
    expect(setsDone(null)).toBe(0)
    expect(setsDone(undefined)).toBe(0)
    expect(setsDone({ entries: [] })).toBe(0)
  })
})

describe('workSetsDone', () => {
  it('counts only work phases in work-set totals', () => {
    const w = {
      unit: 'kg',
      entries: [{
        id: LIFT,
        unit: 'kg',
        sets: [
          { phase: 'warmup', unit: 'kg', weight: 20, r: 5, done: true },
          { phase: 'warmup', unit: 'kg', weight: 30, r: 5, done: true },
          { phase: 'work', unit: 'kg', weight: 60, r: 5, done: true },
        ],
      }],
    }
    expect(workSetsDone(w)).toBe(1)
  })

  it('does not count a phase-only warm-up', () => {
    const imported = { weight: 40, r: 10, done: true, phase: 'warmup' }
    const work = { weight: 100, r: 5, done: true }
    expect(workSetsDone({ entries: [{ sets: [imported, work] }] })).toBe(1)
  })
})

describe('hasWork', () => {
  const warmup = { done: false, phase: 'warmup' }

  it('ignores warm-up rows, so prep alone never counts as work left', () => {
    expect(hasWork([{ sets: [warmup, { done: true }, { done: true }] }], 0)).toBe(false)
  })

  it('counts an undone work row', () => {
    expect(hasWork([{ sets: [{ done: true }, { done: false }] }], 0)).toBe(true)
  })

  it('reads an entry with no rows as no work left', () => {
    expect(hasWork([{ sets: [] }], 0)).toBe(false)
  })

  it('reads a missing entry as no work left', () => {
    expect(hasWork([], 3)).toBe(false)
    expect(hasWork([undefined], 0)).toBe(false)
    expect(hasWork(null)).toBe(false)
    expect(hasWork(undefined)).toBe(false)
  })

  it('accepts a single entry directly without requiring an entries array and index', () => {
    expect(hasWork({ sets: [{ done: false }] })).toBe(true)
    expect(hasWork({ sets: [{ done: true }] })).toBe(false)
    expect(hasWork({ sets: [warmup, { done: true }] })).toBe(false)
  })
})

describe('isExerciseDone', () => {
  const warmupDone = { done: true, phase: 'warmup' }
  const warmupUndone = { done: false, phase: 'warmup' }

  it('returns false for nullish entries', () => {
    expect(isExerciseDone(null)).toBe(false)
    expect(isExerciseDone(undefined)).toBe(false)
  })

  it('counts an entry with no work rows as done — nothing left to do', () => {
    expect(isExerciseDone({ sets: [] })).toBe(true)
    expect(isExerciseDone({ sets: [warmupDone, warmupDone] })).toBe(true)
    expect(isExerciseDone({ sets: [warmupUndone] })).toBe(true)
  })

  it('returns false when work sets remain undone', () => {
    expect(isExerciseDone({ sets: [{ done: true }, { done: false }] })).toBe(false)
    expect(isExerciseDone({ sets: [warmupDone, { done: false }] })).toBe(false)
  })

  it('returns true when all work sets are done, even with unticked warm-up sets', () => {
    expect(isExerciseDone({ sets: [{ done: true }, { done: true }] })).toBe(true)
    expect(isExerciseDone({ sets: [warmupUndone, { done: true }] })).toBe(true)
    expect(isExerciseDone({ sets: [warmupDone, { done: true }] })).toBe(true)
  })
})

describe('sessionProgress', () => {
  const warmupUnticked = { weight: 40, r: 5, done: false, phase: 'warmup' }
  const work = done => ({ weight: 100, r: 8, done })
  const probeSession = () => ({ entries: [{ id: '0025', sets: [warmupUnticked, work(true), work(true)] }] })

  it('counts work sets only, so an unticked warm-up finishes the session', () => {
    expect(sessionProgress(probeSession())).toEqual({
      done: 2, total: 2, remaining: 0, exDone: 1, exTotal: 1, allDone: true,
    })
  })

  it('leaves the session unfinished while a work set is unticked', () => {
    const A = { entries: [{ id: '0025', sets: [warmupUnticked, work(true), work(false)] }] }
    const p = sessionProgress(A)
    expect(p.remaining).toBe(1)
    expect(p.exDone).toBe(0)
    expect(p.allDone).toBe(false)
  })

  it('ticking or adding warm-up rows never moves done or total', () => {
    const base = { entries: [{ id: 'x', sets: [work(false)] }] }
    const warmed = { entries: [{ id: 'x', sets: [{ ...work(true), phase: 'warmup' }, work(false)] }] }
    expect(sessionProgress(warmed)).toEqual(sessionProgress(base))
  })

  it('an entry left with only warm-up rows counts as done, so it cannot block finishing', () => {
    const A = {
      entries: [
        { id: 'a', sets: [work(true)] },
        { id: 'b', sets: [{ ...work(true), phase: 'warmup' }] },
      ],
    }
    const p = sessionProgress(A)
    expect(p.exDone).toBe(2)
    expect(p.allDone).toBe(true)
  })

  it('reads an empty or missing session as zero progress, not done', () => {
    expect(sessionProgress(null)).toEqual({ done: 0, total: 0, remaining: 0, exDone: 0, exTotal: 0, allDone: false })
    expect(sessionProgress({ entries: [] }).allDone).toBe(false)
  })
})
