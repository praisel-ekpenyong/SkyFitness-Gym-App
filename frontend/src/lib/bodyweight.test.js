import { describe, expect, it } from 'vitest'
import { DEF } from './profile/index.ts'
import { normalizeWeight } from './units.ts'
import {
  currentBodyweightKg,
  deleteWeighIn,
  deltaTowardGoal,
  latestWeighIn,
  mergeWeighIns,
  recordWeighIn,
  sessionBodyweight,
  startingWeight,
  weighInOn,
  weighIns,
  weighInsNewestFirst,
  weighInsPreview,
} from './bodyweight.ts'


describe('recordWeighIn (sheet write rule: upsert)', () => {
  it('inserts out of order and keeps the log chronological', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80, t: 1 }] }
    recordWeighIn(S, { date: '2026-01-05', weight: 81, t: 2 })
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-05', '2026-01-10'])
  })

  it('overwrites the same day by default', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80, t: 1 }] }
    recordWeighIn(S, { date: '2026-01-10', weight: 79.5, t: 2 })
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 79.5, t: 2 }])
  })

  it('keeps the existing timestamp when overwriting without one', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80, t: 5 }] }
    recordWeighIn(S, { date: '2026-01-10', weight: 79 })
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 79, t: 5 }])
  })

  it('leaves an existing day alone with {overwrite:false}', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80, t: 1 }] }
    recordWeighIn(S, { date: '2026-01-10', weight: 79.5, t: 2 }, { overwrite: false })
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 80, t: 1 }])
  })

  it('rounds to 1 decimal and normalizes a missing log', () => {
    const S = {}
    recordWeighIn(S, { date: '2026-01-10', weight: 80.06, t: 1 })
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 80.1, t: 1 }])
  })
})

describe('mergeWeighIns (import write rule: existing days win)', () => {
  it('skips days already logged and reports added/skipped', () => {
    const S = { bodyweight: [{ date: '2026-01-01', weight: 80, t: 1 }] }
    const res = mergeWeighIns(S, [
      { date: '2026-01-01', weight: 81, t: 2 },
      { date: '2026-01-02', weight: 79, t: 3 },
    ])
    expect(res).toEqual({ added: 1, skipped: 1 })
    expect(S.bodyweight).toEqual([
      { date: '2026-01-01', weight: 80, t: 1 },
      { date: '2026-01-02', weight: 79, t: 3 },
    ])
  })

  it('sorts once for an out-of-order batch and dedupes within it', () => {
    const S = { bodyweight: [] }
    const res = mergeWeighIns(S, [
      { date: '2026-01-03', weight: 79 },
      { date: '2026-01-01', weight: 81 },
      { date: '2026-01-01', weight: 80 },
    ])
    expect(res).toEqual({ added: 2, skipped: 1 })
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-01', '2026-01-03'])
    expect(S.bodyweight[0].weight).toBe(81)
  })

  it('normalizes a missing log instead of throwing', () => {
    const S = {}
    expect(() => mergeWeighIns(S, [{ date: '2026-01-02', weight: 79 }])).not.toThrow()
    expect(S.bodyweight).toEqual([{ date: '2026-01-02', weight: 79 }])
  })
})

describe('weighInsPreview — the merge dry-run', () => {
  it('counts exactly what mergeWeighIns would add and skip', () => {
    const mergeState = { bodyweight: [{ date: '2026-01-01', weight: 80 }] }
    const entries = [{ date: '2026-01-01', weight: 81 }, { date: '2026-01-02', weight: 79 }]
    expect(weighInsPreview(mergeState, entries)).toEqual(mergeWeighIns({ bodyweight: [...mergeState.bodyweight] }, entries))
  })

  it('matches the batch dedupe: a repeated day counts once (existing days win)', () => {
    const S = { bodyweight: [] }
    const res = weighInsPreview(S, [
      { date: '2026-01-03', weight: 79 },
      { date: '2026-01-01', weight: 81 },
      { date: '2026-01-01', weight: 80 },
    ])
    expect(res).toEqual({ added: 2, skipped: 1 })
  })

  it('skips junk rows with no day, the way the merge will', () => {
    const S = { bodyweight: [{ date: '2026-01-01', weight: 80 }] }
    expect(weighInsPreview(S, [{ weight: 70 }, { date: '2026-01-02', weight: 71 }])).toEqual({ added: 1, skipped: 1 })
  })

  it('reads only — never normalizes, sorts or writes the log', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80 }, { date: '2026-01-01', weight: 81 }] }
    weighInsPreview(S, [{ date: '2026-01-02', weight: 79 }])
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 80 }, { date: '2026-01-01', weight: 81 }])
    const bare = {}
    expect(weighInsPreview(bare, [{ date: '2026-01-02', weight: 79 }])).toEqual({ added: 1, skipped: 0 })
    expect(bare).toEqual({})
  })
})

describe('deleteWeighIn / latestWeighIn', () => {
  it('removes exactly the day asked for', () => {
    const S = { bodyweight: [{ date: '2026-01-01', weight: 80 }, { date: '2026-01-02', weight: 79 }] }
    expect(deleteWeighIn(S, '2026-01-01')).toBe(1)
    expect(S.bodyweight).toEqual([{ date: '2026-01-02', weight: 79 }])
    expect(deleteWeighIn(S, '2026-01-09')).toBe(0)
  })

  it('reads the chronologically latest entry even when stored out of order', () => {
    const S = { bodyweight: [{ date: '2026-01-10', weight: 80 }, { date: '2026-01-05', weight: 81 }] }
    expect(latestWeighIn(S)).toEqual({ date: '2026-01-10', weight: 80 })
    expect(latestWeighIn({ bodyweight: [] })).toBeNull()
    expect(latestWeighIn({})).toBeNull()
  })

})

describe('the Body-weight log read in the Profile unit (ADR 0031)', () => {
  it('returns the stored log itself when every Weigh-in is already in the Profile unit', () => {
    const log = [{ date: '2026-01-01', weight: 80 }, { date: '2026-01-02', weight: 79, unit: 'kg' }]
    expect(weighIns({ unit: 'kg', bodyweight: log })).toBe(log)
    expect(weighIns({})).toEqual([])
  })

  it('converts a Weigh-in stamped in another unit, without writing the stored log', () => {
    const log = Object.freeze([Object.freeze({ date: '2026-01-01', weight: 80, t: 1, unit: 'kg' }), Object.freeze({ date: '2026-01-02', weight: 178 })])
    const read = weighIns({ unit: 'lb', bodyweight: log })
    expect(read).toEqual([{ date: '2026-01-01', weight: 176.4, t: 1, unit: 'lb' }, { date: '2026-01-02', weight: 178 }])
    expect(read[1]).toBe(log[1])
    expect(weighIns({ unit: 'lb', bodyweight: log })).toBe(read)
  })

  it('reads the latest Weigh-in in the Profile unit', () => {
    const S = { unit: 'lb', bodyweight: [{ date: '2026-01-01', weight: 80, unit: 'kg' }, { date: '2026-01-02', weight: 177 }] }
    expect(latestWeighIn(S).weight).toBe(177)
    expect(latestWeighIn({ unit: 'lb', bodyweight: [{ date: '2026-01-03', weight: 80, unit: 'kg' }] }).weight).toBe(176.4)
  })

  it('reads the current body weight in kg from a stamped Weigh-in', () => {
    expect(currentBodyweightKg({ unit: 'lb', bodyweight: [{ date: '2026-01-10', weight: 80, unit: 'kg' }] })).toBe(80)
  })

  it('drops the stamp when a day is overwritten, since the new value is in the Profile unit', () => {
    const S = { unit: 'lb', bodyweight: [{ date: '2026-01-10', weight: 80, t: 1, unit: 'kg' }] }
    recordWeighIn(S, { date: '2026-01-10', weight: 175 })
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 175, t: 1 }])
  })

  it('reads a Session body weight from its own stamp, else the Workout stamp', () => {
    expect(sessionBodyweight({ unit: 'lb' }, { bw: 80, unit: 'kg' })).toBe(176.4)
    expect(sessionBodyweight({ unit: 'kg' }, { bw: 176.4, bwUnit: 'lb', unit: 'kg' })).toBe(80)
    expect(sessionBodyweight({ unit: 'kg' }, { bw: 80 })).toBe(80)
    expect(sessionBodyweight({ unit: 'kg' }, { bw: null })).toBe(null)
    expect(sessionBodyweight({ unit: 'kg' }, null)).toBe(null)
  })
})

describe('the Body-weight log write rule: every write replaces the log array', () => {
  it('reads a Weigh-in recorded after an earlier converting read, while another entry carries a foreign unit stamp', () => {
    const S = { unit: 'lb', bodyweight: [{ date: '2026-01-01', weight: 80, unit: 'kg' }] }
    expect(weighIns(S).map(b => b.date)).toEqual(['2026-01-01'])
    recordWeighIn(S, { date: '2026-01-02', weight: 177 })
    expect(weighIns(S)).toEqual([
      { date: '2026-01-01', weight: 176.4, unit: 'lb' },
      { date: '2026-01-02', weight: 177 },
    ])
  })

  it('replaces the log array on a record write and returns the entry it stored', () => {
    const log = [{ date: '2026-01-10', weight: 80 }]
    const S = { unit: 'kg', bodyweight: log }
    const written = recordWeighIn(S, { date: '2026-01-05', weight: 81, t: 2 })
    expect(S.bodyweight).not.toBe(log)
    expect(log).toEqual([{ date: '2026-01-10', weight: 80 }])
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-05', '2026-01-10'])
    expect(written).toBe(S.bodyweight[0])
    expect(weighIns(S)).toBe(S.bodyweight)
  })

  it('replaces the log array on a same-day overwrite too', () => {
    const log = [{ date: '2026-01-10', weight: 80, t: 1 }]
    const S = { unit: 'lb', bodyweight: log }
    recordWeighIn(S, { date: '2026-01-10', weight: 175 })
    expect(S.bodyweight).not.toBe(log)
    expect(log).toEqual([{ date: '2026-01-10', weight: 80, t: 1 }])
    expect(S.bodyweight).toEqual([{ date: '2026-01-10', weight: 175, t: 1 }])
  })

  it('reads a merged Weigh-in after an earlier converting read, while another entry carries a foreign unit stamp', () => {
    const S = { unit: 'lb', bodyweight: [{ date: '2026-01-01', weight: 80, unit: 'kg' }] }
    expect(weighIns(S).map(b => b.date)).toEqual(['2026-01-01'])
    mergeWeighIns(S, [{ date: '2026-01-02', weight: 177 }])
    expect(weighIns(S).map(b => b.date)).toEqual(['2026-01-01', '2026-01-02'])
  })

  it('replaces the log array on a merge write and keeps the added and skipped counts', () => {
    const log = [{ date: '2026-01-01', weight: 80, t: 1 }]
    const S = { bodyweight: log }
    const res = mergeWeighIns(S, [{ date: '2026-01-01', weight: 81, t: 2 }, { date: '2026-01-02', weight: 79, t: 3 }])
    expect(res).toEqual({ added: 1, skipped: 1 })
    expect(S.bodyweight).not.toBe(log)
    expect(log).toEqual([{ date: '2026-01-01', weight: 80, t: 1 }])
    expect(S.bodyweight).toEqual([
      { date: '2026-01-01', weight: 80, t: 1 },
      { date: '2026-01-02', weight: 79, t: 3 },
    ])
  })
})

describe('canonical-kg reading', () => {
  it('passes kg through and converts a pound profile', () => {
    expect(currentBodyweightKg({ unit: 'kg', bodyweight: [{ date: '2026-01-10', weight: 80 }] })).toBe(80)
    expect(currentBodyweightKg({ unit: 'lb', bodyweight: [{ date: '2026-01-10', weight: 220.462262 }] })).toBeCloseTo(100, 6)
    expect(currentBodyweightKg({ unit: 'kg', bodyweight: [] })).toBeNull()
    expect(currentBodyweightKg({ unit: 'kg', bodyweight: [{ date: '2026-01-10', weight: 0 }] })).toBeNull()
    expect(currentBodyweightKg({ unit: 'kg', bodyweight: [{ date: '2026-01-09', weight: 78 }, { date: '2026-01-10', weight: 0 }] }), 'skips a broken latest Weigh-in').toBe(78)
    expect(currentBodyweightKg({ unit: 'kg', bodyweight: [{ date: '2026-01-10', weight: '80' }] }), 'reads a numeric string').toBe(80)
  })

  it('round-trips 80 kg across units at 1-decimal policy', () => {
    const asLb = normalizeWeight(80, 'kg', 'lb')
    expect(asLb).toBe(176.4)
    expect(normalizeWeight(asLb, 'lb', 'kg')).toBe(80)
  })

  it('rounds a pound weigh-in to one decimal in kg so it agrees with logged Sets', () => {
    const profile = { bodyweight: [{ weight: 180, unit: 'lb', date: '2026-03-10' }], unit: 'kg' }
    expect(currentBodyweightKg(profile)).toBe(81.6)
    expect(currentBodyweightKg(profile)).toBe(normalizeWeight(180, 'lb', 'kg'))
  })
})

describe('deltaTowardGoal (pure classifier)', () => {
  it('stays neutral without a delta or without a goal', () => {
    expect(deltaTowardGoal(80, 70, 0)).toBe('neutral')
    expect(deltaTowardGoal(80, 70, null)).toBe('neutral')
    expect(deltaTowardGoal(80, 70, NaN)).toBe('neutral')
    expect(deltaTowardGoal(null, 70, 1)).toBe('neutral')
    expect(deltaTowardGoal(undefined, 70, -1)).toBe('neutral')
  })

  it('judges movement against a gain goal', () => {
    expect(deltaTowardGoal(80, 70, 1)).toBe('toward')
    expect(deltaTowardGoal(80, 70, -1)).toBe('away')
  })

  it('judges movement against a loss goal', () => {
    expect(deltaTowardGoal(70, 80, -1)).toBe('toward')
    expect(deltaTowardGoal(70, 80, 1)).toBe('away')
  })
})

describe('the Body-weight log on a sparse or damaged Profile', () => {
  const kg = (date, weight) => ({ date, weight })

  it('keeps the log chronological however out of order the days arrive', () => {
    const S = {}
    for (const d of ['03', '01', '05', '02', '04']) recordWeighIn(S, { date: `2026-01-${d}`, weight: 80 })
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-01', '2026-01-02', '2026-01-03', '2026-01-04', '2026-01-05'])
    const M = { bodyweight: [kg('2026-02-03', 80)] }
    mergeWeighIns(M, ['05', '01', '04', '02'].map(d => kg(`2026-02-${d}`, 81)))
    expect(M.bodyweight.map(b => b.date)).toEqual(['2026-02-01', '2026-02-02', '2026-02-03', '2026-02-04', '2026-02-05'])
  })

  it('returns the entry it stored for the day, not the first in the log', () => {
    const S = { bodyweight: [kg('2026-01-01', 80)] }
    expect(recordWeighIn(S, { date: '2026-01-10', weight: 79 })).toEqual({ date: '2026-01-10', weight: 79 })
  })

  it('overwriting one day leaves the other days as they were', () => {
    const S = { bodyweight: [kg('2026-01-01', 80), kg('2026-01-02', 81)] }
    recordWeighIn(S, { date: '2026-01-02', weight: 79 })
    expect(S.bodyweight).toEqual([kg('2026-01-01', 80), kg('2026-01-02', 79)])
  })

  it('stores no timestamp key when none was given', () => {
    const S = {}
    recordWeighIn(S, { date: '2026-01-10', weight: 79 })
    mergeWeighIns(S, [kg('2026-01-11', 78)])
    expect(S.bodyweight.map(b => Object.keys(b))).toEqual([['date', 'weight'], ['date', 'weight']])
  })

  it('skips a missing row in an import batch', () => {
    const S = { bodyweight: [] }
    expect(mergeWeighIns(S, [null, kg('2026-01-10', 80)])).toEqual({ added: 1, skipped: 1 })
  })

  it('deleting from a Profile with no log, or no Profile, removes nothing', () => {
    expect(deleteWeighIn({}, '2026-01-10')).toBe(0)
    expect(deleteWeighIn(null, '2026-01-10')).toBe(0)
  })

  it('reads no Weigh-ins from a missing Profile, and skips a missing row in the log', () => {
    expect(weighIns(null)).toEqual([])
    const log = [null, kg('2026-01-10', 80)]
    expect(weighIns({ bodyweight: log })).toBe(log)
  })

  it('reads the current body weight from the latest usable Weigh-in, skipping broken rows', () => {
    expect(currentBodyweightKg(null)).toBeNull()
    expect(currentBodyweightKg({ bodyweight: [null, kg('2026-01-10', 80), { date: '2026-01-11', weight: 'x' }] })).toBe(80)
  })

  it('reads a Session body weight in a Profile-less read, and none from zero or garbage', () => {
    expect(sessionBodyweight(null, { bw: 80 })).toBe(80)
    for (const bw of [0, -5, 'abc', Infinity]) expect(sessionBodyweight({ unit: 'kg' }, { bw })).toBeNull()
  })

  it('treats any move away from a goal already reached as away', () => {
    expect(deltaTowardGoal(80, 80, 1)).toBe('away')
    expect(deltaTowardGoal(80, 80, -1)).toBe('toward')
  })
})

describe('bodyweight reads and merges with no entries to add', () => {
  const kg = (date, weight) => ({ date, weight })

  it('merges and previews nothing when no entries are given', () => {
    const S = { bodyweight: [kg('2026-01-02', 79), kg('2026-01-01', 80)] }
    expect(weighInsPreview(S)).toEqual({ added: 0, skipped: 0 })
    expect(mergeWeighIns(S)).toEqual({ added: 0, skipped: 0 })
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-01', '2026-01-02'])
    expect(weighInsPreview({})).toEqual({ added: 0, skipped: 0 })
    expect(mergeWeighIns({})).toEqual({ added: 0, skipped: 0 })
  })

  it('merges and previews nothing when the entry list is null', () => {
    const S = { bodyweight: [kg('2026-01-01', 80)] }
    expect(weighInsPreview(S, null)).toEqual({ added: 0, skipped: 0 })
    expect(mergeWeighIns(S, null)).toEqual({ added: 0, skipped: 0 })
    expect(S.bodyweight).toEqual([kg('2026-01-01', 80)])
  })

  it('reads the first row when a stored log repeats the latest day', () => {
    const S = { bodyweight: [kg('2026-01-10', 80), kg('2026-01-10', 85), kg('2026-01-05', 81), kg('2026-01-05', 82), kg('2026-01-01', 83)] }
    expect(latestWeighIn(S)).toEqual(kg('2026-01-10', 80))
  })
})

describe('reading one day of the log', () => {
  /** @param {import('./types.ts').WeighIn[]} bodyweight */
  const inKg = bodyweight => ({ ...DEF, unit: /** @type {const} */ ('kg'), bodyweight })
  const S = inKg([
    { date: '2026-01-10', weight: 80 },
    { date: '2026-01-04', weight: 82 },
    { date: '2026-01-07', weight: 200, unit: 'lb' },
  ])

  it('finds the weigh-in of a day in the unit of the profile, and nothing on a day without one', () => {
    expect(weighInOn(S, '2026-01-10')?.weight).toBe(80)
    expect(weighInOn(S, '2026-01-07')?.weight).toBeCloseTo(90.7, 1)
    expect(weighInOn(S, '2026-01-08')).toBeNull()
    expect(weighInOn(null, '2026-01-08')).toBeNull()
  })

  it('lists the log newest first, whatever order it was stored in, and leaves the log alone', () => {
    expect(weighInsNewestFirst(S).map(b => b.date)).toEqual(['2026-01-10', '2026-01-07', '2026-01-04'])
    expect(S.bodyweight.map(b => b.date)).toEqual(['2026-01-10', '2026-01-04', '2026-01-07'])
  })

  it.each([
    ['the same day', '2026-01-10', 80],
    ['the last one before it', '2026-01-09', 90.7],
    ['the last one of all for a later day', '2026-02-01', 80],
    ['the first one after it when none came before', '2026-01-01', 82],
  ])('starts a day from the weight of %s', (_, date, weight) => {
    expect(startingWeight(S, date)).toBe(weight)
  })

  it('has no weight to start from with an empty log', () => {
    expect(startingWeight(inKg([]), '2026-01-10')).toBeNull()
  })
})
