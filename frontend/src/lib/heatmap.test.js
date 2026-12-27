import { describe, expect, it } from 'vitest'
import { dailyActivity, dayAfterKey, heatGrid, heatLevel, heatThresholds, nearestDay } from './heatmap.ts'

const set = (weight, reps) => ({ weight, r: reps, done: true })
const workout = (date, start, end, sets) => ({ id: date + start, date, start, end, entries: [{ id: 'bench', sets }] })

describe('dailyActivity', () => {
  it('totals each day count, tonnage and whole minutes', () => {
    const S = { unit: 'kg', workouts: [
      workout('2026-01-05', 0, 90 * 60000, [set(100, 5)]),
      workout('2026-01-05', 0, 30 * 60000, [set(50, 4)]),
      workout('2026-01-06', 0, 45 * 60000, [set(20, 10)]),
    ] }
    expect(dailyActivity(S)).toEqual({
      '2026-01-05': { workouts: 2, tonnage: 700, minutes: 120 },
      '2026-01-06': { workouts: 1, tonnage: 200, minutes: 45 },
    })
  })

  it('rounds a part minute away', () => {
    const S = { unit: 'kg', workouts: [workout('2026-01-05', 0, 89 * 60000 + 40000, [set(10, 1)])] }
    expect(dailyActivity(S)['2026-01-05'].minutes).toBe(90)
  })

  it('reads a Profile with no workouts as no activity', () => {
    expect(dailyActivity({ unit: 'kg' })).toEqual({})
    expect(dailyActivity({ unit: 'kg', workouts: [] })).toEqual({})
  })
})

describe('heatThresholds', () => {
  const agg = Object.fromEntries([50, 10, 80, 30, 70, 20, 60, 40].map((min, i) => [`2026-01-0${i + 1}`, { workouts: 1, tonnage: 0, minutes: min }]))

  it('takes the quartiles of days with activity', () => {
    expect(heatThresholds(agg)).toEqual({ p25: 30, p50: 50, p75: 70 })
  })

  it('puts every threshold on the only active day when there is one', () => {
    expect(heatThresholds({ '2026-01-05': { workouts: 1, tonnage: 0, minutes: 60 } })).toEqual({ p25: 60, p50: 60, p75: 60 })
  })

  it('reads no thresholds when no day has minutes', () => {
    expect(heatThresholds({})).toEqual({ p25: 0, p50: 0, p75: 0 })
    expect(heatThresholds({ '2026-01-05': { workouts: 1, tonnage: 0, minutes: 0 } })).toEqual({ p25: 0, p50: 0, p75: 0 })
  })

  it('ignores days with no minutes when picking the quartiles', () => {
    const withRest = { ...agg, '2025-12-31': { workouts: 1, tonnage: 0, minutes: 0 } }
    expect(heatThresholds(withRest)).toEqual({ p25: 30, p50: 50, p75: 70 })
  })
})

describe('heatLevel', () => {
  const thresholds = { p25: 30, p50: 50, p75: 70 }
  const day = min => ({ workouts: 1, tonnage: 0, minutes: min })

  it('shades by which quartile the minutes reach, boundaries inclusive', () => {
    expect(heatLevel(day(29), thresholds)).toBe(1)
    expect(heatLevel(day(30), thresholds)).toBe(2)
    expect(heatLevel(day(49), thresholds)).toBe(2)
    expect(heatLevel(day(50), thresholds)).toBe(3)
    expect(heatLevel(day(70), thresholds)).toBe(4)
    expect(heatLevel(day(500), thresholds)).toBe(4)
  })

  it('separates a trained day of no recorded minutes from a rest day', () => {
    expect(heatLevel(day(0), thresholds)).toBe(1)
    expect(heatLevel(null, thresholds)).toBe(0)
    expect(heatLevel(undefined, thresholds)).toBe(0)
  })
})

describe('heatGrid', () => {
  const today = new Date(2026, 0, 14, 12, 0, 0)
  const weeks = heatGrid(today)
  const days = weeks.flatMap(w => w.days)

  it('runs 53 Monday-first weeks ending with the current week', () => {
    expect(weeks).toHaveLength(53)
    expect(weeks[0].key).toBe('2025-01-13')
    expect(weeks[52].key).toBe('2026-01-12')
    expect(days).toHaveLength(371)
    expect(days[0].key).toBe('2025-01-13')
    expect(weeks[52].days.map(d => d.key)).toEqual([
      '2026-01-12', '2026-01-13', '2026-01-14', '2026-01-15', '2026-01-16', '2026-01-17', '2026-01-18',
    ])
  })

  it('marks exactly today, in its Wednesday cell of the current week', () => {
    expect(days.filter(d => d.today).map(d => d.key)).toEqual(['2026-01-14'])
    expect(weeks[52].days[2]).toEqual({ key: '2026-01-14', today: true, future: false })
  })

  it('marks only the days after today as future', () => {
    expect(weeks[52].days.map(d => d.future)).toEqual([false, false, false, true, true, true, true])
    expect(days.filter(d => d.future)).toHaveLength(4)
  })

  it('labels the first column of each month, and none in the final two weeks', () => {
    expect(weeks[3].month).toBe(1)
    expect(weeks[46].month).toBe(11)
    expect(weeks[0].month).toBeNull()
    expect(weeks[51].month).toBeNull()
    expect(weeks[52].month).toBeNull()
    expect(weeks.map(w => w.month).filter(m => m != null)).toEqual([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11])
  })
})

describe('nearestDay', () => {
  const spots = [{ day: 'mon', x: 10, y: 10 }, { day: 'wed', x: 10, y: 38 }]

  it('picks the trained day closest to the finger', () => {
    expect(nearestDay(spots, 12, 20, 22)).toBe('mon')
    expect(nearestDay(spots, 12, 30, 22)).toBe('wed')
  })

  it('picks a day exactly at the reach and nothing past it', () => {
    expect(nearestDay(spots, 32, 10, 22)).toBe('mon')
    expect(nearestDay(spots, 33, 10, 22)).toBeNull()
    expect(nearestDay([], 10, 10, 22)).toBeNull()
  })
})

describe('dayAfterKey', () => {
  const days = ['a', 'b', 'c']

  it.each([
    ['ArrowLeft', 'b', 'a'], ['ArrowUp', 'b', 'a'], ['ArrowRight', 'b', 'c'], ['ArrowDown', 'b', 'c'],
    ['Home', 'c', 'a'], ['End', 'a', 'c'], ['ArrowLeft', 'a', 'a'], ['ArrowRight', 'c', 'c'], ['Tab', 'b', null],
  ])('%s from %s gives %s', (key, from, next) => {
    expect(dayAfterKey(key, days, from)).toBe(next)
  })
})
