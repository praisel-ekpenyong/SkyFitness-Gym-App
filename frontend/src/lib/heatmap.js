import { isoOf, mondayIndexOf } from './dates.js'
import { summarizeWorkouts } from './workout-summary.js'

/** @typedef {import('./types.ts').Profile} Profile */
/** @typedef {{ workouts: number, tonnage: number, minutes: number }} DayActivity */

/**
 * @param {Profile} S
 * @returns {Record<string, DayActivity>}
 */
export function dailyActivity(S) {
  /** @type {Record<string, import('./types.ts').Workout[]>} */
  const byDay = {}
  for (const w of S.workouts || []) (byDay[w.date] = byDay[w.date] || []).push(w)
  /** @type {Record<string, DayActivity>} */
  const agg = {}
  for (const [d, ws] of Object.entries(byDay)) {
    const sum = summarizeWorkouts(S, ws)
    agg[d] = { workouts: sum.workouts, tonnage: sum.tonnage, minutes: Math.round(sum.durationMs / 60000) }
  }
  return agg
}

/**
 * @param {Record<string, DayActivity>} agg
 * @returns {{ p25: number, p50: number, p75: number }}
 */
export function heatThresholds(agg) {
  const mins = Object.values(agg).map(a => a.minutes).filter(v => v > 0).toSorted((a, b) => a - b)
  /** @param {number} p @returns {number} */
  const q = p => (mins.length ? mins[Math.min(mins.length - 1, Math.floor(p * mins.length))] : 0)
  return { p25: q(0.25), p50: q(0.5), p75: q(0.75) }
}

/**
 * @param {DayActivity | null | undefined} a
 * @param {{ p25: number, p50: number, p75: number }} thresholds
 * @returns {number}
 */
export const heatLevel = (a, { p25, p50, p75 }) =>
  !a ? 0 : !a.minutes ? 1 : a.minutes >= p75 ? 4 : a.minutes >= p50 ? 3 : a.minutes >= p25 ? 2 : 1

/**
 * @param {Date} today
 * @returns {Array<{ key: string, month: number | null, days: Array<{ key: string, today: boolean, future: boolean }> }>}
 */
export function heatGrid(today) {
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
