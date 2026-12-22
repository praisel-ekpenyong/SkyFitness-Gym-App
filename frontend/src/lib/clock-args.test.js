import { describe, it, expect } from 'vitest'
import { normalizeState } from './profile/index.ts'
import { streakReading, weekReading } from './schedule.ts'
import { act } from './active-workout.ts'
import { effortSummary, effortWeeks, effortHistogram } from './effort.ts'
import { assertClock, mondayIndexOf, DAYS_MONDAY_FIRST, DAYS_MONDAY_FIRST_SHORT } from './dates.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

describe('clock arguments fail loudly', () => {
  const bad = [undefined, null, NaN, '2026-01-01', new Date(0)]
  const S = { workouts: [] }
  const cases = {
    normalizeState: now => normalizeState({}, now),
    streakReading: now => streakReading(S, now),
    weekReading: now => weekReading(S, now),
    effortSummary: now => effortSummary(S, 7, now),
    effortWeeks: now => effortWeeks(S, 7, now),
    effortHistogram: now => effortHistogram(S, 7, now),
  }
  for (const [name, call] of Object.entries(cases)) {
    it(`${name} throws a TypeError on a non-finite clock`, () => {
      for (const b of bad) expect(() => call(b)).toThrow(TypeError)
    })
    it(`${name} accepts a millisecond timestamp`, () => {
      expect(() => call(Date.UTC(2026, 0, 5))).not.toThrow()
    })
  }
  it('assertClock names the parameter', () => {
    expect(() => assertClock(undefined, 'end')).toThrow(/end/)
  })
  it('finishing an Active workout stamps a finite end clock', () => {
    const profile = { schemaVersion: SCHEMA_VERSION, routines: [], week: {}, workouts: [], customEx: [], unit: 'kg', restSec: 90 }
    act(profile, { type: 'begin' })
    const { ok, result } = act(profile, { type: 'finish' })
    expect(ok).toBe(true)
    expect(Number.isFinite(result.workout.end)).toBe(true)
  })
})

describe('mondayIndexOf', () => {
  it('is Monday-first', () => {
    expect(mondayIndexOf(new Date(2026, 0, 5, 12))).toBe(0)
    expect(mondayIndexOf(new Date(2026, 0, 11, 12))).toBe(6)
  })
})

describe('Monday-first labels', () => {
  it('lists weekday labels Monday first', () => {
    expect(DAYS_MONDAY_FIRST).toEqual(['Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa', 'Su'])
    expect(DAYS_MONDAY_FIRST_SHORT).toEqual(['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'])
  })
})
