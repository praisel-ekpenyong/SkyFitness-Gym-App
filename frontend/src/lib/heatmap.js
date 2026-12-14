import { isoOf, mondayIndexOf } from './dates.js'
import { summarizeWorkouts } from './workout-summary.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {{ workouts: number, tonnage: number, minutes: number }} DayActivity */

/**
 * @param {Profile} S
 * @returns {Record<string, DayActivity>}
 */
export function dailyActivity(S) {
  /** @type {Record<string, import('./types.js').Workout[]>} */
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
 * @returns {{ t1: number, t2: number, t3: number }}
 */
export function heatThresholds(agg) {
  const mins = Object.values(agg).map(a => a.minutes).filter(v => v > 0).toSorted((a, b) => a - b)
  /** @param {number} p @returns {number} */
  const q = p => (mins.length ? mins[Math.min(mins.length - 1, Math.floor(p * mins.length))] : 0)
  return { t1: q(0.25), t2: q(0.5), t3: q(0.75) }
}

/**
 * @param {DayActivity | null | undefined} a
 * @param {{ t1: number, t2: number, t3: number }} thresholds
 * @returns {number}
 */
export const heatLevel = (a, { t1, t2, t3 }) =>
  !a ? 0 : !a.minutes ? 1 : a.minutes >= t3 ? 4 : a.minutes >= t2 ? 3 : a.minutes >= t1 ? 2 : 1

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
