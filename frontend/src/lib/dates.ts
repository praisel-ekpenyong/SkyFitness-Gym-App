import { dateLocale, t } from './i18n.ts'

import type { Workout, ActiveWorkout, WeighIn } from './types.ts'

export const todayISO = (): string => {
  const d = new Date()
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')
}

export const isoOf = (d: Date): string =>
  String(d.getFullYear()).padStart(4, '0') + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0')

export const DAY_MS = 86400000

export const DAYN = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday']
const DAYS = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa']

const MONDAY_FIRST = [1, 2, 3, 4, 5, 6, 0]
export const DAYS_MONDAY_FIRST = MONDAY_FIRST.map(i => DAYS[i])
export const DAYS_MONDAY_FIRST_SHORT = MONDAY_FIRST.map(i => DAYN[i].slice(0, 3))
export const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
export const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function parseDay(d: string): Date {
  return d ? new Date(d + 'T12:00:00') : new Date(NaN)
}

export function fmtDate(iso: string, long?: boolean): string {
  const d = parseDay(iso)
  return d.toLocaleDateString(dateLocale(), long ? { weekday: 'short', day: 'numeric', month: 'short' } : { day: 'numeric', month: 'short' })
}

export function sinceMonth(iso: string): string {
  const d = parseDay(iso)
  return monthKey(iso) === monthKey(todayISO()) ? t('since {0}', fmtDate(iso)) : t('since {0}', t(MONTHS_LONG[d.getMonth()]))
}

export const mondayIndexOf = (d: Date): number => (d.getDay() + 6) % 7

export function assertClock(now: unknown, name: string = 'now') {
  if (!Number.isFinite(now)) throw new TypeError(`${name} must be a finite millisecond timestamp, got ${String(now)}`)
}

export function weekKey(d: string): string {
  const dt = parseDay(d)
  const day = mondayIndexOf(dt)
  dt.setDate(dt.getDate() - day + 3)
  const jan4 = new Date(dt.getFullYear(), 0, 4)
  const week = 1 + Math.round(((dt.getTime() - jan4.getTime()) / DAY_MS - 3 + mondayIndexOf(jan4)) / 7)
  return dt.getFullYear() + '-' + week
}

export function mondayOf(d: string): string {
  const dt = parseDay(d)
  dt.setDate(dt.getDate() - mondayIndexOf(dt))
  return isoOf(dt)
}

export function monthKey(value: string | Workout | ActiveWorkout | WeighIn | null | undefined): string {
  const raw = value && typeof value === 'object' ? value.date ?? value : value
  return String(raw || '').slice(0, 7)
}

export function monthName(key: string, thisYear: string): string {
  const [year, month] = key.split('-')
  const name = t(MONTHS_LONG[Number(month) - 1])
  return year === thisYear ? name : t('{0} {1}', name, year)
}

export function byMonth<Row extends { date: string }>(rows: readonly Row[]): [string, Row[]][] {
  const months = new Map<string, Row[]>()
  for (const row of rows) {
    const key = monthKey(row.date)
    months.set(key, [...months.get(key) ?? [], row])
  }
  return [...months]
}

export const localTZ = (): string => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC' } catch { return 'UTC' } }

export function workoutTimestamp(w: Workout | ActiveWorkout | WeighIn | null | undefined): number {
  if (!w || typeof w !== 'object') return NaN
  const ts = ('start' in w ? w.start : undefined) ?? ('t' in w ? w.t : undefined)
  if (typeof ts === 'number' || typeof ts === 'string') {
    const n = Number(ts)
    if (Number.isFinite(n)) return n
  }
  if (typeof w.date !== 'string') return NaN
  const t = parseDay(w.date).getTime()
  return Number.isFinite(t) ? t : NaN
}

const dayText = (date: unknown): string => (typeof date === 'string' || typeof date === 'number' ? String(date) : '')

export function compareWorkouts(a: Partial<Workout> | Partial<ActiveWorkout> | Partial<WeighIn> | { date?: string; start?: number } | null | undefined, b: Partial<Workout> | Partial<ActiveWorkout> | Partial<WeighIn> | { date?: string; start?: number } | null | undefined): number {
  const da = dayText(a?.date)
  const db = dayText(b?.date)
  if (da !== db) return da < db ? -1 : 1
  const ta = workoutTimestamp(a as Workout | ActiveWorkout | WeighIn | null | undefined)
  const tb = workoutTimestamp(b as Workout | ActiveWorkout | WeighIn | null | undefined)
  const na = Number.isFinite(ta) ? ta : 0
  const nb = Number.isFinite(tb) ? tb : 0
  if (na !== nb) return na < nb ? -1 : 1
  return 0
}
