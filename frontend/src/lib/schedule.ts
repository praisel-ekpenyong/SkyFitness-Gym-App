import { assertClock, isoOf, mondayOf, parseDay, weekKey } from './dates.ts'
import { hasWorkSet } from './set-row.ts'

import type { Profile, Routine, Workout } from './types.ts'

export const REST = 'rest'

export const isDayKey = (v: unknown): v is string => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isoOf(parseDay(v)) === v

function requireDayKey(iso: unknown): asserts iso is string {
  if (!isDayKey(iso)) throw new TypeError(`iso must be a local YYYY-MM-DD day key, got ${String(iso)}`)
}

function routineIndex(S: Profile | null | undefined) {
  const index: Map<string, Routine> = new Map()
  for (const r of Array.isArray(S?.routines) ? S.routines : []) {
    if (r && typeof r.id === 'string' && !index.has(r.id)) index.set(r.id, r)
  }
  return index
}

type OverrideKind = 'routine' | 'rest'
interface OverrideReading { kind: OverrideKind, routineId: string | null, applied: boolean }
interface RoutineReading { routine: Routine | null, weeklyRoutine: Routine | null, override: OverrideReading | null }

function overrideOf(S: Profile | null | undefined, iso: string, index: Map<string, Routine>): OverrideReading | null {
  const dayPlan = S?.dayPlan
  if (!dayPlan || typeof dayPlan !== 'object' || !Object.prototype.hasOwnProperty.call(dayPlan, iso)) return null
  const declared = dayPlan[iso]
  if (declared === REST) return { kind: 'rest', routineId: null, applied: true }
  const id = typeof declared === 'string' ? declared : null
  return { kind: 'routine', routineId: id, applied: !!id && index.has(id) }
}

function routineIdOf(override: OverrideReading | null, weekdayId: string | null): string | null {
  if (override === null) return weekdayId
  if (override.kind === 'rest') return null
  return override.applied ? override.routineId : weekdayId
}

function resolveSchedule(S: Profile | null | undefined, iso: string, index: Map<string, Routine>): RoutineReading {
  const weekdayValue = S?.week && typeof S.week === 'object' ? S.week[parseDay(iso).getDay()] : undefined
  const weekdayId = typeof weekdayValue === 'string' && weekdayValue !== REST && index.has(weekdayValue) ? weekdayValue : null
  const override = overrideOf(S, iso, index)
  const routineId = routineIdOf(override, weekdayId)
  return {
    routine: routineId ? index.get(routineId) ?? null : null,
    weeklyRoutine: weekdayId ? index.get(weekdayId) ?? null : null,
    override,
  }
}

export function routineReading(S: Profile | null | undefined, iso: string): RoutineReading {
  requireDayKey(iso)
  return resolveSchedule(S, iso, routineIndex(S))
}

type DayStatus = 'trained' | 'rescheduled' | 'planned' | 'none'
interface DayReading { iso: string, status: DayStatus, workouts: Workout[], routine: Routine | null, weeklyRoutine: Routine | null, overridden: boolean, swapped: boolean }
interface RangeReading { from: string, to: string, days: DayReading[], planned: number, trained: number }

export const isTrainedWorkout = (w: Workout) => (Array.isArray(w.entries) ? w.entries : []).some(hasWorkSet)

function workoutsByDate(S: Profile | null | undefined) {
  const byDate: Map<string, Workout[]> = new Map()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || !isDayKey(w.date)) continue
    const list = byDate.get(w.date)
    if (list) list.push(w)
    else byDate.set(w.date, [w])
  }
  return byDate
}

function statusOf(trained: boolean, schedule: RoutineReading): DayStatus {
  if (trained) return 'trained'
  if (!schedule.routine) return 'none'
  return schedule.override?.applied ? 'rescheduled' : 'planned'
}

function dayAt(S: Profile | null | undefined, iso: string, index: Map<string, Routine>, byDate: Map<string, Workout[]>): DayReading {
  const workouts = byDate.get(iso) || []
  const schedule = resolveSchedule(S, iso, index)
  return {
    iso,
    status: statusOf(workouts.some(isTrainedWorkout), schedule),
    workouts,
    routine: schedule.routine,
    weeklyRoutine: schedule.weeklyRoutine,
    overridden: !!schedule.override?.applied,
    swapped: !!schedule.override?.applied && schedule.routine?.id !== schedule.weeklyRoutine?.id,
  }
}

export function rangeReading(S: Profile | null | undefined, from: string, to: string): RangeReading {
  requireDayKey(from)
  requireDayKey(to)
  if (from > to) throw new RangeError(`from must not be after to: ${from} > ${to}`)
  const index = routineIndex(S)
  const byDate = workoutsByDate(S)
  const days: DayReading[] = []
  const cur = parseDay(from)
  for (;;) {
    const iso = isoOf(cur)
    if (iso > to) break
    days.push(dayAt(S, iso, index, byDate))
    cur.setDate(cur.getDate() + 1)
  }
  return {
    from,
    to,
    days,
    planned: days.filter(d => d.routine !== null).length,
    trained: days.filter(d => d.status === 'trained').length,
  }
}

export type WeekState = 'counted' | 'broke' | 'missed' | 'open'
interface WeekMark { key: string, monday: string, state: WeekState, run: number }
interface StreakReading { current: number, best: number, thisWeekCounted: boolean, weeks: WeekMark[] }
interface WeekReading { from: string, to: string, days: DayReading[], planned: number, trained: number, today: DayReading, streak: StreakReading }

function countedMondays(S: Profile | null | undefined) {
  const mondays: Set<string> = new Set()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || !isDayKey(w.date) || !isTrainedWorkout(w)) continue
    mondays.add(mondayOf(w.date))
  }
  return mondays
}

export function streakReading(S: Profile | null | undefined, now: number): StreakReading {
  assertClock(now)
  const counted = countedMondays(S)
  const first = [...counted].toSorted()[0]
  const currentMonday = mondayOf(isoOf(new Date(now)))
  const weeks: WeekMark[] = []
  let run = 0
  if (first) {
    const cur = parseDay(first)
    for (;;) {
      const monday = isoOf(cur)
      if (monday > currentMonday) break
      let state: WeekState
      if (counted.has(monday)) {
        state = 'counted'
        run++
      } else if (monday === currentMonday) {
        state = 'open'
      } else if (run > 0) {
        state = 'broke'
        run = 0
      } else {
        state = 'missed'
      }
      weeks.push({ key: weekKey(monday), monday, state, run })
      cur.setDate(cur.getDate() + 7)
    }
  }
  return {
    current: weeks.at(-1)?.run ?? 0,
    best: weeks.reduce((best, w) => Math.max(best, w.run), 0),
    thisWeekCounted: weeks.at(-1)?.state === 'counted',
    weeks,
  }
}

export function weekReading(S: Profile | null | undefined, now: number): WeekReading {
  assertClock(now)
  const from = mondayOf(isoOf(new Date(now)))
  const monday = parseDay(from)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  const range = rangeReading(S, from, isoOf(sunday))
  const todayIso = isoOf(new Date(now))
  const today = range.days.find(d => d.iso === todayIso) ?? range.days[0]
  return { ...range, today, streak: streakReading(S, now) }
}

export const isWeekday = (day: unknown): day is number => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6

export const routineIdsOf = (s: Profile | null | undefined): ReadonlySet<string> =>
  new Set((s?.routines || []).flatMap(r => (r ? [r.id] : [])))

export const isDayOverride = (id: unknown, routineIds: ReadonlySet<string>): id is string =>
  id === REST || (typeof id === 'string' && routineIds.has(id))

export const isWeekEntry = (day: string, id: unknown, routineIds: ReadonlySet<string>): boolean =>
  String(Number(day)) === day && isWeekday(Number(day)) && typeof id === 'string' && routineIds.has(id)

export const isSchedulable = (s: Profile | null | undefined, v: unknown): v is string =>
  isDayOverride(v, routineIdsOf(s))

export function setDayOverride(s: Profile, iso: string, v: string | null | undefined) {
  if (!v) { clearDayOverride(s, iso); return }
  if (!isSchedulable(s, v)) throw new Error(`Unknown routine for day override: ${v}`)
  s.dayPlan ??= {}
  s.dayPlan[iso] = v
}

function clearDayOverride(s: Profile | null | undefined, iso: string) {
  if (s?.dayPlan) delete s.dayPlan[iso]
}

export function assignWeekday(s: Profile, day: number, v: string | null | undefined) {
  if (!isWeekday(day)) throw new Error(`Weekday out of range: ${day}`)
  s.week ??= {}
  if (!v) { delete s.week[day]; return }
  if (v === REST) throw new Error(`Cannot assign rest to weekday ${day}: clear it with a falsy value`)
  if (!isWeekEntry(String(day), v, routineIdsOf(s))) throw new Error(`Unknown routine for weekday ${day}: ${v}`)
  s.week[day] = v
}

export function detachRoutine(s: Profile | null | undefined, routineId: string) {
  if (!routineId) return
  if (s?.week) Object.keys(s.week).forEach(k => { if (s.week[k] === routineId) delete s.week[k] })
  if (s?.dayPlan) Object.keys(s.dayPlan).forEach(k => { if (s.dayPlan[k] === routineId) delete s.dayPlan[k] })
}
