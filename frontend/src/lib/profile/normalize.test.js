import { describe, expect, it } from 'vitest'
import { normalizeState, freshProfile, SCHEMA_VERSION } from './index.ts'

const NOW = new Date(2026, 0, 15, 12).getTime()

describe('normalizeState at the ingestion edge', () => {
  it('gives a fresh Profile for a missing or corrupt saved blob, not a crash', () => {
    const fresh = freshProfile()
    for (const corrupt of [null, undefined, 'x', 5, []]) {
      expect(normalizeState(corrupt, NOW), JSON.stringify(corrupt)).toEqual(fresh)
    }
  })

  it('gives each fresh Profile its own collections', () => {
    const a = freshProfile()
    a.reminder.time = '99:99'
    a.workouts.push({ id: 'x' })
    expect(freshProfile().reminder.time).toBe('08:00')
    expect(freshProfile().workouts).toEqual([])
  })
})

describe('normalizeState drops malformed rows and junk collections', () => {
  const base = extra => ({ schemaVersion: SCHEMA_VERSION, ...extra })

  it('reads every junk collection as empty, and a junk Active workout as none', () => {
    const S = normalizeState(base({
      workouts: 'no', routines: 'no', bodyweight: 'no', customEx: 'no', favorites: 'no',
      week: 'no', dayPlan: [], reminder: 'no', active: 'junk',
    }), NOW)
    expect(S.workouts).toEqual([])
    expect(S.routines).toEqual([])
    expect(S.bodyweight).toEqual([])
    expect(S.customEx).toEqual([])
    expect(S.favorites).toEqual([])
    expect(S.week).toEqual({})
    expect(S.dayPlan).toEqual({})
    expect(S.reminder).toEqual({ on: false, time: '08:00', tz: null })
    expect(S.active).toBeNull()
    expect(normalizeState(base({ active: {} }), NOW).active).toBeNull()
    expect(normalizeState(base({ active: { entries: 'no' } }), NOW).active).toBeNull()
    expect(normalizeState(base({ active: [] }), NOW).active).toBeNull()
    expect(normalizeState(base({ routines: 5 }), NOW).routines).toEqual([])
  })

  it('sorts workouts into date order on the way in', () => {
    const S = normalizeState(base({
      workouts: [
        { id: 'early', date: '2026-01-01', start: 1, entries: [] },
        { id: 'late', date: '2026-01-03', start: 1, entries: [] },
        { id: 'mid', date: '2026-01-02', start: 1, entries: [] },
      ],
    }), NOW)
    expect(S.workouts.map(w => w.id)).toEqual(['early', 'mid', 'late'])
  })

  it('keeps only well-formed weigh-ins', () => {
    const good = { date: '2026-01-01', weight: 80 }
    const S = normalizeState(base({
      bodyweight: [
        good, null,
        { date: 5, weight: 80 },
        { date: '2026-01-01', weight: 0 },
        { date: '2026-01-01', weight: -1 },
        { date: '2026-01-01', weight: NaN },
        { date: '2026-01-01', weight: Infinity },
        { date: '2026-01-01', weight: '80' },
      ],
    }), NOW)
    expect(S.bodyweight).toEqual([good])
  })

  it('keeps only custom exercises with an id and a name, numeric zero included', () => {
    const S = normalizeState(base({
      customEx: [
        { id: 'c1', name: 'Mine' },
        { id: 0, name: 'Zero id' },
        { id: 5, name: 'Numeric' },
        { id: '', name: 'No id' },
        { id: 'c2', name: '' },
        { id: 'c3' },
        { id: null, name: 'Null id' },
        { id: Infinity, name: 'Infinite' },
        null,
      ],
    }), NOW)
    expect(S.customEx.map(e => e.id)).toEqual(['c1', '0', '5'])
  })

  it('keeps only favorites that are ids, numbers as text', () => {
    const S = normalizeState(base({ favorites: ['a', 5, null, '', 'b', {}] }), NOW)
    expect(S.favorites).toEqual(['a', '5', '', 'b'])
  })

  it('keeps only workouts and entries that can be read', () => {
    const S = normalizeState(base({
      workouts: [
        { id: 'w1', entries: [{ id: 'e1', sets: [] }, { id: '', sets: [] }, { id: 5, sets: [] }, { id: 'e2' }, null] },
        { id: 'w2' },
        { id: 'w3', entries: 'no' },
        null,
      ],
    }), NOW)
    expect(S.workouts).toHaveLength(1)
    expect(S.workouts[0].entries.map(e => e.id)).toEqual(['e1', '5'])
  })

  it('keeps only routines and rows that can be scheduled, and schedule rows naming them', () => {
    const S = normalizeState(base({
      routines: [
        { id: 'r1', ex: [{ id: 'x1' }, { id: '' }, { id: 7 }, null] },
        { id: '', ex: [] },
        { id: 8, ex: [] },
        { id: 'r2' },
        null,
      ],
      week: { 1: 'r1', 2: 'gone', 3: 'rest', 4: 5 },
      dayPlan: { d1: 'r1', d2: 'gone', d3: 'rest', d4: 5 },
    }), NOW)
    expect(S.routines).toHaveLength(1)
    expect(S.routines[0].ex.map(e => e.id)).toEqual(['x1', '7'])
    expect(S.week).toEqual({ 1: 'r1' })
    expect(S.dayPlan).toEqual({ d1: 'r1', d3: 'rest' })
  })
})

describe('normalizeState reads Target amounts as it reads set values', () => {
  const row = { id: 'x1', sets: -3, reps: -5, weight: '62,5', inc: '2,5', rest: '1 000' }

  it('turns text into numbers and removes negative or unreadable values, in Routines and finished Workouts', () => {
    const S = normalizeState({
      schemaVersion: SCHEMA_VERSION,
      routines: [{ id: 'r1', name: 'A', ex: [{ ...row }] }],
      workouts: [{ id: 'w1', date: '2026-01-05', entries: [{ id: 'x1', sets: [], target: { ...row, weight: -20 } }] }],
    }, NOW)
    expect(S.routines[0].ex[0]).toEqual({ id: 'x1', weight: 62.5, inc: 2.5, rowId: S.routines[0].ex[0].rowId })
    expect(S.workouts[0].entries[0].target).toEqual({ id: 'x1', inc: 2.5 })
  })
})

describe('normalizeState applies the field rules a plan file import uses', () => {
  it('removes a field of the wrong type, keeps a null one and every weekday row', () => {
    const S = normalizeState({
      schemaVersion: SCHEMA_VERSION,
      routines: [{ id: 'r1', name: 'A', icon: null, prog: 4, ex: [{ id: 'x1', weight: '60', group: 2 }] }],
      customEx: [{ id: 'c1', name: 'Mine', bodyPart: 3, sm: ['abs', 1] }],
      week: { 0: 'r1', 6: 'r1', 7: 'r1' },
    }, NOW)
    expect(S.routines[0]).toEqual({ id: 'r1', name: 'A', icon: null, ex: [{ id: 'x1', weight: 60, rowId: S.routines[0].ex[0].rowId }] })
    expect(S.customEx).toEqual([{ id: 'c1', name: 'Mine', bodyPart: '', sm: ['abs'], eq: 'custom' }])
    expect(S.week).toEqual({ 0: 'r1', 6: 'r1' })
  })

  it('gives a custom exercise with no equipment or body part the ones screens read', () => {
    const S = normalizeState({
      schemaVersion: SCHEMA_VERSION,
      customEx: [{ id: 'c1', name: 'Bare' }, { id: 'c2', name: 'Nulls', bodyPart: null, eq: null }],
    }, NOW)
    expect(S.customEx).toEqual([
      { id: 'c1', name: 'Bare', bodyPart: '', eq: 'custom' },
      { id: 'c2', name: 'Nulls', bodyPart: '', eq: 'custom' },
    ])
  })

  it('keeps every valid field value', () => {
    const target = {
      id: 'x1', rowId: 'row-1', name: 'Shown', group: 'sg-1', prog: 'double', mode: 'time', notes: 'slow', side: true, bodyweight: false,
      sets: 3, reps: 8, repsMin: 6, repsMax: 12, weight: 20, sec: 30, min: 15, speed: 9, inc: 2.5, rest: 90,
    }
    const custom = { id: 'c1', name: 'Mine', bodyPart: 'back', tg: 'lats', sm: 'biceps', desc: 'Slow', eq: 'custom' }
    const routine = { id: 'r1', name: 'A', icon: 'barbell', prog: 'linear', ex: [target] }
    const S = normalizeState({ schemaVersion: SCHEMA_VERSION, routines: [routine], customEx: [custom] }, NOW)
    expect(S.routines).toEqual([routine])
    expect(S.customEx).toEqual([custom])
  })

  it('removes an amount that is not a number', () => {
    const S = normalizeState({ schemaVersion: SCHEMA_VERSION, routines: [{ id: 'r1', ex: [{ id: 'x1', rowId: 'row-1', sets: 'abc' }] }] }, NOW)
    expect(S.routines[0].ex).toEqual([{ id: 'x1', rowId: 'row-1' }])
  })
})
