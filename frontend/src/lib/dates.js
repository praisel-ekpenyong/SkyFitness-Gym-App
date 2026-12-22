import { dateLocale } from './i18n.js'

/** @typedef {import('./types.ts').Workout} Workout */
/** @typedef {import('./types.ts').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.ts').WeighIn} WeighIn */

/** @returns {string} */
export const todayISO = () => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

/**
 * @param {Date} d
 * @returns {string}
 */
export const isoOf = d =>
  d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

export const DAY_MS = 86400000

export const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
export const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]
export const DAYS_MONDAY_FIRST = MONDAY_FIRST.map(i => DAYS[i])
export const DAYS_MONDAY_FIRST_SHORT = MONDAY_FIRST.map(i => DAYN[i].slice(0, 3))
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

/**
 * @param {string} d
 * @returns {Date}
 */
export function parseDay(d) {
  return d ? new Date(d + 'T12:00:00') : new Date(NaN)
}

/**
 * @param {string} iso
 * @param {boolean} long
 * @returns {string}
 */
export function fmtDate(iso, long) {
  const d = parseDay(iso)
  return d.toLocaleDateString(dateLocale(), long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' })
}

/**
 * @param {Date} d
 * @returns {number}
 */
export const mondayIndexOf = d => (d.getDay() + 6) % 7

/**
 * @param {*} now
 * @param {string} name
 */
export function assertClock(now, name = 'now') {
  if (!Number.isFinite(now)) throw new TypeError(`${name} must be a finite millisecond timestamp, got ${String(now)}`)
}

/**
 * @param {string} d
 * @returns {string}
 */
export function weekKey(d) {
  const dt = parseDay(d)
  const day = mondayIndexOf(dt)
  dt.setDate(dt.getDate() - day + 3)
  const jan4 = new Date(dt.getFullYear(), 0, 4)
  const week = 1 + Math.round(((dt.getTime() - jan4.getTime()) / DAY_MS - 3 + mondayIndexOf(jan4)) / 7)
  return dt.getFullYear() + '-' + week
}

/**
 * @param {string} d
 * @returns {string}
 */
export function mondayOf(d) {
  const dt = parseDay(d)
  dt.setDate(dt.getDate() - mondayIndexOf(dt))
  return isoOf(dt)
}

/**
 * @param {string | Workout | ActiveWorkout | WeighIn | null | undefined} value
 * @returns {string}
 */
export function monthKey(value) {
  const raw = value && typeof value === 'object' ? value.date ?? value : value
  return String(raw || '').slice(0, 7)
}

/** @returns {string} */
export const localTZ = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

/**
 * @param {Workout | ActiveWorkout | WeighIn | null | undefined} w
 * @returns {number}
 */
export function workoutTimestamp(w) {
  if (!w) return NaN
  const ts = ('start' in w ? w.start : undefined) ?? ('t' in w ? w.t : undefined)
  if (ts != null) {
    const n = Number(ts)
    if (Number.isFinite(n)) return n
  }
  if (!w.date) return NaN
  const t = parseDay(w.date).getTime()
  return Number.isFinite(t) ? t : NaN
}

/**
 * @param {Partial<Workout> | Partial<ActiveWorkout> | Partial<WeighIn> | { date?: string, start?: number } | null | undefined} a
 * @param {Partial<Workout> | Partial<ActiveWorkout> | Partial<WeighIn> | { date?: string, start?: number } | null | undefined} b
 * @returns {number}
 */
export function compareWorkouts(a, b) {
  const da = String(a?.date ?? '')
  const db = String(b?.date ?? '')
  if (da !== db) return da < db ? -1 : 1
  const ta = workoutTimestamp(/** @type {Workout | ActiveWorkout | WeighIn | null | undefined} */ (a))
  const tb = workoutTimestamp(/** @type {Workout | ActiveWorkout | WeighIn | null | undefined} */ (b))
  const na = Number.isFinite(ta) ? ta : 0
  const nb = Number.isFinite(tb) ? tb : 0
  if (na !== nb) return na < nb ? -1 : 1
  return 0
}
