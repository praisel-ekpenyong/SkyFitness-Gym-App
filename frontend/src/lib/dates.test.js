import { describe, it, expect, beforeEach, afterEach } from 'vitest'
import { workoutTimestamp, parseDay, compareWorkouts, monthKey, monthName, byMonth, assertClock, localTZ, todayISO, isoOf } from './dates.ts'

describe('dates: date-only workoutTimestamp and parseDay', () => {
  const origTZ = process.env.TZ

  beforeEach(() => {
    process.env.TZ = 'America/Los_Angeles'
  })

  afterEach(() => {
    if (origTZ === undefined) {
      delete process.env.TZ
    } else {
      process.env.TZ = origTZ
    }
  })

  it('parses a date-only workout at local noon, not UTC midnight', () => {
    const d = '2026-03-10'
    const expected = new Date('2026-03-10T12:00:00').getTime()
    const utcMidnight = Date.UTC(2026, 2, 10, 0, 0, 0)
    expect(workoutTimestamp({ date: d })).toBe(expected)
    expect(workoutTimestamp({ date: d })).not.toBe(utcMidnight)
  })

  it('orders Workouts by date, then start, then t for a same-day Workout with only t', () => {
    const byStart = { date: '2026-01-01', start: 2000 }
    const byT = { date: '2026-01-01', t: 3000 }
    const earlyT = { date: '2026-01-01', t: 1000 }
    const earlierDay = { date: '2025-12-31', start: 9999 }
    expect(compareWorkouts(earlierDay, earlyT)).toBeLessThan(0)
    expect(compareWorkouts(earlyT, byStart)).toBeLessThan(0)
    expect(compareWorkouts(byStart, byT)).toBeLessThan(0)
    expect(compareWorkouts(byT, byStart)).toBeGreaterThan(0)
    expect(compareWorkouts(byStart, { date: '2026-01-01', start: 2000 })).toBe(0)
  })

  it('parseDay parses a day key into a Date at local noon', () => {
    const dt = parseDay('2026-03-10')
    expect(dt.getHours()).toBe(12)
    expect(dt.getMinutes()).toBe(0)
    expect(dt.getDate()).toBe(10)
    expect(dt.getTime()).toBe(new Date('2026-03-10T12:00:00').getTime())
    expect(Number.isNaN(parseDay('').getTime())).toBe(true)
    expect(Number.isNaN(parseDay(null).getTime())).toBe(true)
  })

  it('names the clock that was not a finite timestamp in the refusal', () => {
    expect(() => assertClock(NaN)).toThrow(TypeError)
    expect(() => assertClock(NaN)).toThrow(/now must be a finite millisecond timestamp/)
    expect(() => assertClock('soon', 'streak')).toThrow(/streak must be a finite millisecond timestamp/)
    expect(() => assertClock(0)).not.toThrow()
  })

  it('reads no month from a missing value and the month from a day key or a dated record', () => {
    expect(monthKey(null)).toBe('')
    expect(monthKey(undefined)).toBe('')
    expect(monthKey('')).toBe('')
    expect(monthKey('2026-02-03')).toBe('2026-02')
    expect(monthKey({ date: '2026-02-03' })).toBe('2026-02')
    expect(monthKey(null)).toBe('')
    expect(monthKey(undefined)).toBe('')
  })

  it('orders a missing Workout before a dated one', () => {
    expect(compareWorkouts(null, { date: '2026-01-01' })).toBeLessThan(0)
    expect(compareWorkouts({ date: '2026-01-01' }, null)).toBeGreaterThan(0)
    expect(compareWorkouts(null, undefined)).toBe(0)
    expect(compareWorkouts({}, { date: '2026-01-01' })).toBeLessThan(0)
  })

  it('names this process time zone and stamps today in local time', () => {
    expect(localTZ()).toEqual(expect.any(String))
    expect(localTZ()).not.toBe('')
    expect(localTZ()).toBe(localTZ())
    const before = isoOf(new Date())
    const today = todayISO()
    const after = isoOf(new Date())
    expect([before, after]).toContain(today)
    expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})

describe('months of a log', () => {
  it('names a month, with its year only when it is another year', () => {
    expect(monthName('2026-11', '2026')).toBe('November')
    expect(monthName('2025-11', '2026')).toBe('November 2025')
  })

  it('groups dated rows by month and keeps their order', () => {
    const rows = ['2026-02-03', '2026-02-01', '2026-01-30', '2025-02-10'].map(date => ({ date }))
    expect(byMonth(rows).map(([key, days]) => [key, days.map(d => d.date)])).toEqual([
      ['2026-02', ['2026-02-03', '2026-02-01']],
      ['2026-01', ['2026-01-30']],
      ['2025-02', ['2025-02-10']],
    ])
    expect(byMonth([])).toEqual([])
  })
})
