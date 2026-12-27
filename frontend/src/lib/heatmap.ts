import { isoOf, mondayIndexOf } from './dates.ts'
import { summarizeWorkouts } from './workout-summary.ts'
import type { Profile, Workout } from './types.ts'

interface DayActivity { workouts: number, tonnage: number, minutes: number }

export function dailyActivity(S: Profile): Record<string, DayActivity> {
  const byDay: Record<string, Workout[]> = {}
  for (const w of S.workouts || []) (byDay[w.date] = byDay[w.date] || []).push(w)
  const agg: Record<string, DayActivity> = {}
  for (const [d, ws] of Object.entries(byDay)) {
    const sum = summarizeWorkouts(S, ws)
    agg[d] = { workouts: sum.workouts, tonnage: sum.tonnage, minutes: Math.round(sum.durationMs / 60000) }
  }
  return agg
}

export function heatThresholds(agg: Record<string, DayActivity>): { p25: number, p50: number, p75: number } {
  const mins = Object.values(agg).map(a => a.minutes).filter(v => v > 0).toSorted((a, b) => a - b)
  const q = (p: number): number => (mins.length ? mins[Math.min(mins.length - 1, Math.floor(p * mins.length))] : 0)
  return { p25: q(0.25), p50: q(0.5), p75: q(0.75) }
}

export const heatLevel = (a: DayActivity | null | undefined, { p25, p50, p75 }: { p25: number, p50: number, p75: number }): number =>
  !a ? 0 : !a.minutes ? 1 : a.minutes >= p75 ? 4 : a.minutes >= p50 ? 3 : a.minutes >= p25 ? 2 : 1

interface DaySpot { day: string, x: number, y: number }

export function nearestDay(spots: DaySpot[], x: number, y: number, reach: number): string | null {
  let best = null, bestAway = reach
  for (const spot of spots) {
    const away = Math.hypot(spot.x - x, spot.y - y)
    if (away <= bestAway) { best = spot.day; bestAway = away }
  }
  return best
}

export function dayAfterKey(key: string, days: string[], from: string): string | null {
  const at = days.indexOf(from)
  if (key === 'Home') return days.at(0) ?? null
  if (key === 'End') return days.at(-1) ?? null
  if (key === 'ArrowLeft' || key === 'ArrowUp') return days[Math.max(0, at - 1)] ?? null
  if (key === 'ArrowRight' || key === 'ArrowDown') return days[Math.min(days.length - 1, at + 1)] ?? null
  return null
}

export function heatGrid(today: Date): Array<{ key: string, month: number | null, days: Array<{ key: string, today: boolean, future: boolean }> }> {
  const day0 = new Date(today); day0.setHours(12, 0, 0, 0)
  const end = new Date(day0); end.setDate(day0.getDate() - mondayIndexOf(day0))
  const start = new Date(end); start.setDate(end.getDate() - 52 * 7)
  const todayKey = isoOf(day0)
  const weeks = []
  let lastMonth = -1
  for (let wk = 0; wk <= 52; wk++) {
    const colStart = new Date(start); colStart.setDate(start.getDate() + wk * 7)
    const mo = colStart.getMonth()
    const showM = mo !== lastMonth && colStart.getDate() <= 7 && wk < 51
    const month = showM ? mo : null
    if (colStart.getDate() <= 7) lastMonth = mo
    const days = []
    for (let d = 0; d < 7; d++) {
      const day = new Date(colStart); day.setDate(colStart.getDate() + d)
      const key = isoOf(day)
      days.push({ key, today: key === todayKey, future: day > day0 })
    }
    weeks.push({ key: days[0].key, month, days })
  }
  return weeks
}
