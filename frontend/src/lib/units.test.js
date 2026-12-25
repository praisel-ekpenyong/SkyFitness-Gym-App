import { describe, it, expect } from 'vitest'
import { produce } from 'immer'
import {
  round1,
  sanitizeUnit,
  normalizeWeight,
  resolveSetWeight,
  targetIn,
  setIn,
  readSet,
  entryUnit,
  switchUnit,
  loadIn,
  loadableSet,
  profileUnit,
} from './units.ts'

describe('units module', () => {
  describe('constants & rounding', () => {
    it('reads a pound load in kilograms at the canonical conversion rate', () => {
      const pounds = 100
      expect(normalizeWeight(pounds, 'lb', 'kg')).toBe(45.4)
    })

    it('rounds numbers to 1 decimal place', () => {
      expect(round1(45.359237)).toBe(45.4)
      expect(round1(100)).toBe(100)
      expect(round1(100.04)).toBe(100)
      expect(round1(100.06)).toBe(100.1)
      expect(round1(0)).toBe(0)
    })
  })

  describe('sanitizeUnit', () => {
    it('normalizes kilograms variants to kg', () => {
      expect(sanitizeUnit('kg')).toBe('kg')
      expect(sanitizeUnit('KG')).toBe('kg')
      expect(sanitizeUnit('  Kg  ')).toBe('kg')
      expect(sanitizeUnit('kilogram')).toBe('kg')
      expect(sanitizeUnit('kilograms')).toBe('kg')
    })

    it('normalizes pounds variants and aliases to lb', () => {
      expect(sanitizeUnit('lb')).toBe('lb')
      expect(sanitizeUnit('LB')).toBe('lb')
      expect(sanitizeUnit('lbs')).toBe('lb')
      expect(sanitizeUnit('LBS')).toBe('lb')
      expect(sanitizeUnit('  lbs  ')).toBe('lb')
      expect(sanitizeUnit('pound')).toBe('lb')
      expect(sanitizeUnit('pounds')).toBe('lb')
    })

    it('falls back to kg on nullish, empty, or unknown strings', () => {
      expect(sanitizeUnit(null)).toBe('kg')
      expect(sanitizeUnit(undefined)).toBe('kg')
      expect(sanitizeUnit('')).toBe('kg')
      expect(sanitizeUnit('stones')).toBe('kg')
    })
  })

  describe('normalizeWeight', () => {
    it('returns load unchanged when units match', () => {
      expect(normalizeWeight(80, 'kg', 'kg')).toBe(80)
      expect(normalizeWeight(175, 'lb', 'lb')).toBe(175)
      expect(normalizeWeight(175, 'lbs', 'lb')).toBe(175)
    })

    it('converts pounds to kilograms with 1-decimal rounding', () => {
      expect(normalizeWeight(100, 'lb', 'kg')).toBe(45.4)
      expect(normalizeWeight(220.462, 'lb', 'kg')).toBe(100)
      expect(normalizeWeight(150, 'lbs', 'kg')).toBe(68)
    })

    it('converts kilograms to pounds with 1-decimal rounding', () => {
      expect(normalizeWeight(100, 'kg', 'lb')).toBe(220.5)
      expect(normalizeWeight(80, 'kg', 'lb')).toBe(176.4)
      expect(normalizeWeight(45.359237, 'kg', 'lb')).toBe(100)
    })

    it('handles zero, negative, and non-numeric values safely', () => {
      expect(normalizeWeight(0, 'lb', 'kg')).toBe(0)
      expect(normalizeWeight(null, 'lb', 'kg')).toBe(0)
      expect(normalizeWeight(undefined, 'lb', 'kg')).toBe(0)
      expect(normalizeWeight(NaN, 'lb', 'kg')).toBe(0)
      expect(normalizeWeight('not-a-number', 'lb', 'kg')).toBe(0)
    })
  })

  describe('resolveSetWeight', () => {
    it('resolves load from set directly when units match', () => {
      expect(resolveSetWeight({ weight: 80, unit: 'kg' }, null, null, 'kg')).toBe(80)
      expect(resolveSetWeight({ weight: 175, unit: 'lb' }, null, null, 'lb')).toBe(175)
    })

    it('converts set.unit to targetUnit', () => {
      expect(resolveSetWeight({ weight: 100, unit: 'lb' }, null, null, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 80, unit: 'kg' }, null, null, 'lb')).toBe(176.4)
    })

    it('follows unit cascade: set > entry > workout > targetUnit', () => {
      expect(resolveSetWeight({ weight: 100, unit: 'lb' }, { unit: 'kg' }, { unit: 'kg' }, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 100 }, { unit: 'lb' }, { unit: 'kg' }, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 100 }, {}, { unit: 'lb' }, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 100 }, null, null, 'kg')).toBe(100)
    })

    it('normalizes alias unit strings in cascade', () => {
      expect(resolveSetWeight({ weight: 100, unit: 'LBS' }, null, null, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 100 }, { unit: 'lbs' }, null, 'kg')).toBe(45.4)
      expect(resolveSetWeight({ weight: 100 }, null, { unit: 'pounds' }, 'kg')).toBe(45.4)
    })

    it('handles non-numeric and null set safely', () => {
      expect(resolveSetWeight(null, null, null, 'kg')).toBe(0)
      expect(resolveSetWeight({}, null, null, 'kg')).toBe(0)
      expect(resolveSetWeight({ weight: null }, null, null, 'kg')).toBe(0)
      expect(resolveSetWeight({ weight: undefined }, null, null, 'kg')).toBe(0)
      expect(resolveSetWeight({ weight: NaN }, null, null, 'kg')).toBe(0)
    })

    it('reads an assisted (negative) load as no load, in either Profile unit', () => {
      expect(resolveSetWeight({ weight: -20 }, null, null, 'kg')).toBe(0)
      expect(resolveSetWeight({ weight: -20, unit: 'lb' }, null, null, 'lb')).toBe(0)
      expect(resolveSetWeight({ weight: 0 }, null, null, 'kg')).toBe(0)
    })
  })
})

describe('targetIn increment conversion: a plate step, not a measured load (ADR 0028)', () => {
  it.each([
    [2.5, 'kg', 'lb', 5], [1.25, 'kg', 'lb', 2.5], [5, 'kg', 'lb', 10], [10, 'kg', 'lb', 22.5],
    [5, 'lb', 'kg', 2.5], [10, 'lb', 'kg', 5], [2.5, 'lb', 'kg', 1.25],
  ])('%s %s -> %s is %s', (inc, from, to, want) => expect(targetIn({ id: 'bench', inc }, from, to).inc).toBe(want))

  it('never goes below one plate step, and leaves the same unit and a non-load alone', () => {
    expect(targetIn({ id: 'bench', inc: 0.5 }, 'kg', 'lb').inc).toBe(2.5)
    expect(targetIn({ id: 'bench', inc: 0.5 }, 'lb', 'kg').inc).toBe(1.25)
    expect(targetIn({ id: 'bench', inc: 2.5 }, 'kg', 'kg').inc).toBe(2.5)
    expect(targetIn({ id: 'bench', inc: undefined }, 'kg', 'lb').inc).toBe(undefined)
  })
})

describe('targetIn: a Target (ExCfg) in another unit', () => {
  it('converts weight and the load step, rounded to one the bar can hold', () => {
    const cfg = { id: 'bench', sets: 3, reps: 5, weight: 60, inc: 2.5 }
    expect(targetIn(cfg, 'kg', 'lb')).toEqual({ id: 'bench', sets: 3, reps: 5, weight: 130, inc: 5 })
    expect(cfg.weight).toBe(60)
  })

  it('keeps a time-Mode step, which is seconds, and converts its weight', () => {
    const cfg = { id: 'plank', mode: 'time', sec: 45, weight: 10, inc: 5 }
    expect(targetIn(cfg, 'kg', 'lb')).toEqual({ id: 'plank', mode: 'time', sec: 45, weight: 22.5, inc: 5 })
  })

  it('converts a negative (assisted) weight and leaves absent or zero loads alone', () => {
    expect(targetIn({ id: 'dip', weight: -20 }, 'kg', 'lb').weight).toBe(-45)
    expect(targetIn({ id: 'dip', weight: 0 }, 'kg', 'lb')).toEqual({ id: 'dip', weight: 0 })
    expect(targetIn({ id: 'row', reps: 8 }, 'kg', 'lb')).toEqual({ id: 'row', reps: 8 })
  })

  it('returns the same object when nothing changes', () => {
    const cfg = { id: 'bench', weight: 60 }
    expect(targetIn(cfg, 'kg', 'kg')).toBe(cfg)
    expect(targetIn(cfg, 'kgs', 'KG')).toBe(cfg)
    expect(targetIn(null, 'kg', 'lb')).toBe(null)
    const unloaded = { id: 'dip', weight: 0 }
    expect(targetIn(unloaded, 'kg', 'lb')).toBe(unloaded)
  })
})

describe('loadIn: a planned load in another unit, one the lifter can put on', () => {
  it.each([
    [115, 'kg', 'lb', 255], [60, 'kg', 'lb', 130], [20, 'kg', 'lb', 45], [14, 'kg', 'lb', 30], [1, 'kg', 'lb', 2.5], [-20, 'kg', 'lb', -45],
    [135, 'lb', 'kg', 60], [225, 'lb', 'kg', 102.5], [25, 'lb', 'kg', 11.25], [0, 'kg', 'lb', 0], [253.5, 'lb', 'lb', 253.5],
  ])('%s %s -> %s is %s', (/** @type {any} */ weight, /** @type {any} */ from, /** @type {any} */ to, want) => expect(loadIn(weight, from, to)).toBe(want))

  it('rounds a row logged in the other unit, by its own stamp, and leaves the rest alone', () => {
    expect(loadableSet({ done: true, weight: 115, r: 8 }, 'kg', 'lb')).toEqual({ done: true, weight: 255, r: 8 })
    const own = /** @type {any} */ ({ weight: 253.5, r: 8, unit: 'lb' })
    expect(loadableSet(own, 'kg', 'lb')).toBe(own)
    const empty = { done: true, weight: 0, r: 8 }
    expect(loadableSet(empty, 'kg', 'lb')).toBe(empty)
  })
})

describe('setIn: one logged row in another unit', () => {
  it('converts the load from the row stamp, else the given unit', () => {
    expect(setIn({ weight: 100, r: 5, done: true }, 'kg', 'lb')).toEqual({ weight: 220.5, r: 5, done: true })
    expect(setIn({ weight: 100, r: 5, unit: 'lb' }, 'kg', 'kg')).toEqual({ weight: 45.4, r: 5, unit: 'kg' })
  })

  it('returns the same row when there is no load or no change', () => {
    const cardio = { min: 20, speed: 8, done: true }
    const kg = { weight: 60, r: 5 }
    expect(setIn(cardio, 'kg', 'lb')).toBe(cardio)
    expect(setIn(kg, 'kg', 'kg')).toBe(kg)
  })
})

describe('profileUnit: the Profile unit, kg when it has none', () => {
  it('reads the Profile unit, else kg for a partial or missing Profile', () => {
    expect(profileUnit({ unit: 'lb' })).toBe('lb')
    expect(profileUnit({})).toBe('kg')
    expect(profileUnit(null)).toBe('kg')
  })
})

describe('entryUnit: the unit an Entry is logged in', () => {
  it('reads the Entry stamp, else the Workout stamp, else the fallback', () => {
    expect(entryUnit({ unit: 'lb' }, { unit: 'kg' }, 'kg')).toBe('lb')
    expect(entryUnit({}, { unit: 'lb' }, 'kg')).toBe('lb')
    expect(entryUnit(null, null, 'kg')).toBe('kg')
  })
})

describe('readSet: one logged row of an Entry, read in the Profile unit', () => {
  it('converts a row stamped in a different unit from its Entry from the row stamp', () => {
    const entry = { unit: 'kg' }
    const workout = { unit: 'kg' }
    expect(readSet({ weight: 100, r: 5, unit: 'lb' }, entry, workout, 'kg')).toEqual({ weight: 45.4, r: 5, unit: 'kg' })
  })

  it('converts an unstamped row from its Entry, then its Workout', () => {
    expect(readSet({ weight: 100, r: 5 }, { unit: 'kg' }, { unit: 'lb' }, 'lb')).toEqual({ weight: 220.5, r: 5 })
    expect(readSet({ weight: 100, r: 5 }, {}, { unit: 'lb' }, 'kg')).toEqual({ weight: 45.4, r: 5 })
  })

  it('agrees with resolveSetWeight on the load', () => {
    const set = { weight: 100, r: 5, unit: 'lb' }
    const entry = { unit: 'kg' }
    expect(readSet(set, entry, null, 'kg').weight).toBe(resolveSetWeight(set, entry, null, 'kg'))
  })
})

describe('switchUnit: the Settings switch (ADR 0031)', () => {
  const profile = () => ({
    unit: 'kg',
    targetW: 75,
    routines: [{ id: 'push', name: 'Push', ex: [
      { id: 'bench', sets: 3, reps: 5, weight: 60, inc: 2.5 },
      { id: 'plank', mode: 'time', sets: 3, sec: 45, inc: 5 },
      { id: 'dip', sets: 3, reps: 8, weight: -20, bodyweight: true },
    ] }],
    workouts: [
      { id: 'w1', date: '2026-11-01', unit: 'kg', bw: 80, entries: [{ id: 'bench', sets: [{ weight: 60, r: 5, done: true }] }] },
      { id: 'w2', date: '2026-11-03', bw: 81, entries: [{ id: 'bench', sets: [{ weight: 62.5, r: 5, done: true }] }] },
      { id: 'w3', date: '2026-11-05', unit: 'lb', entries: [{ id: 'bench', sets: [{ weight: 135, r: 5, done: true }] }] },
    ],
    bodyweight: [{ date: '2026-11-01', weight: 80, t: 1 }, { date: '2026-11-02', weight: 176, t: 2, unit: 'lb' }],
    active: null,
  })

  it('converts the plan and the Goal weight in place', () => {
    const S = profile()
    expect(switchUnit(S, 'lb')).toBe(true)
    expect(S.unit).toBe('lb')
    expect(S.targetW).toBe(165.3)
    expect(S.routines[0].ex).toEqual([
      { id: 'bench', sets: 3, reps: 5, weight: 130, switchedFrom: 60, inc: 5 },
      { id: 'plank', mode: 'time', sets: 3, sec: 45, inc: 5 },
      { id: 'dip', sets: 3, reps: 8, weight: -45, switchedFrom: -20, bodyweight: true },
    ])
  })

  it('never rewrites a logged number, and stamps unstamped logs with the outgoing unit', () => {
    const S = profile()
    switchUnit(S, 'lb')
    expect(S.workouts.map(w => w.unit)).toEqual(['kg', 'kg', 'lb'])
    expect(S.workouts.map(w => w.bw ?? null)).toEqual([80, 81, null])
    expect(S.workouts.map(w => w.entries[0].sets[0].weight)).toEqual([60, 62.5, 135])
    expect(S.bodyweight).toEqual([{ date: '2026-11-01', weight: 80, t: 1, unit: 'kg' }, { date: '2026-11-02', weight: 176, t: 2, unit: 'lb' }])
  })

  it('round-trips a kg plan exactly', () => {
    const S = profile()
    switchUnit(S, 'lb')
    switchUnit(S, 'kg')
    expect(S.unit).toBe('kg')
    expect(S.targetW).toBe(75)
    expect(S.routines[0].ex.map((/** @type {any} */ { switchedFrom, ...row }) => row)).toEqual(profile().routines[0].ex)
  })

  it('gives back a weight that does not convert evenly, unless the lifter changed it', () => {
    const S = /** @type {any} */ ({ unit: 'kg', routines: [{ id: 'r', ex: [{ id: 'fly', weight: 39 }, { id: 'curl', weight: 14 }] }], workouts: [], bodyweight: [] })
    switchUnit(S, 'lb')
    expect(S.routines[0].ex.map(e => e.weight)).toEqual([85, 30])
    S.routines[0].ex[1].weight = 35
    switchUnit(S, 'kg')
    expect(S.routines[0].ex.map(e => e.weight)).toEqual([39, 16.25])
  })

  it('leaves a missing Goal weight missing', () => {
    const S = { ...profile(), targetW: null }
    switchUnit(S, 'lb')
    expect(S.targetW).toBe(null)
  })

  it('refuses while a workout is active, and changes nothing', () => {
    const S = { ...profile(), active: { id: 'a', unit: 'kg', entries: [] } }
    const before = structuredClone(S)
    expect(switchUnit(S, 'lb')).toBe(false)
    expect(S).toEqual(before)
  })

  it('does nothing when the unit is already in force', () => {
    const S = profile()
    const before = structuredClone(S)
    expect(switchUnit(S, 'kg')).toBe(false)
    expect(S).toEqual(before)
  })

  it('skips a missing Routine row or one with no exercises while switching', () => {
    const S = { unit: 'kg', routines: [null, { id: 'r', ex: [{ id: 'bench', weight: 100 }] }, {}], workouts: [], bodyweight: [] }
    expect(switchUnit(S, 'lb')).toBe(true)
    expect(S.routines[0]).toBeNull()
    expect(S.routines[1].ex[0].weight).toBe(220)
    expect(S.unit).toBe('lb')
  })

  it('reads a Profile with no unit as kg and tolerates missing collections', () => {
    const S = { routines: [{ id: 'r', ex: [{ id: 'bench', weight: 100 }] }] }
    expect(switchUnit(S, 'lb')).toBe(true)
    expect(S.routines[0].ex[0].weight).toBe(220)
    expect(S.unit).toBe('lb')
  })

  it('works on an immer draft, leaving untouched branches shared', () => {
    const base = profile()
    base.workouts[1].unit = 'kg'
    const next = produce(base, d => { switchUnit(d, 'lb') })
    expect(next.unit).toBe('lb')
    expect(next.routines[0].ex[0].weight).toBe(130)
    expect(next.workouts).toBe(base.workouts)
    expect(base.routines[0].ex[0].weight).toBe(60)
  })
})
