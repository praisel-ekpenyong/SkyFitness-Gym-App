
/** @typedef {import('./types.js').Profile} Profile */

import { assertClock, isoOf, mondayOf, parseDay, weekKey } from './dates.js'
import { hasWorkSet } from './set-row.js'

export const REST = 'rest'

/**
 * @param {unknown} v
 * @returns {v is string}
 */
const isDayKey = v => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && isoOf(parseDay(v)) === v

/**
 * @param {unknown} iso
 * @returns {asserts iso is string}
 */
function requireDayKey(iso) {
  if (!isDayKey(iso)) throw new TypeError(`iso must be a local YYYY-MM-DD day key, got ${String(iso)}`)
}

/**
 * The Profile's Routines by id, first one wins. Anything without a string id is not schedulable.
 * @param {Profile | null | undefined} S
 */
function routineIndex(S) {
  /** @type {Map<string, import('./types.js').Routine>} */
  const index = new Map()
  for (const r of Array.isArray(S?.routines) ? S.routines : []) {
    if (r && typeof r.id === 'string' && !index.has(r.id)) index.set(r.id, r)
  }
  return index
}

/** @typedef {'routine' | 'rest'} OverrideKind */
/** @typedef {{ kind: OverrideKind, routineId: string | null, applied: boolean }} OverrideReading */
/** @typedef {{ routine: import('./types.js').Routine | null, weeklyRoutine: import('./types.js').Routine | null, override: OverrideReading | null }} RoutineReading */

/**
 * The Day override declared for one date, `null` when the date declares none.
 * A stale declaration is kept with `applied: false` so the Day override sheet can clear it.
 * @param {Profile | null | undefined} S
 * @param {string} iso
 * @param {Map<string, import('./types.js').Routine>} index
 * @returns {OverrideReading | null}
 */
function overrideOf(S, iso, index) {
  /** @type {Record<string, string> | undefined} */
  const dayPlan = /** @type {any} */ (S?.dayPlan)
  if (!dayPlan || typeof dayPlan !== 'object' || !Object.prototype.hasOwnProperty.call(dayPlan, iso)) return null
  const declared = dayPlan[iso]
  if (declared === REST) return { kind: 'rest', routineId: null, applied: true }
  const id = typeof declared === 'string' ? declared : null
  return { kind: 'routine', routineId: id, applied: !!id && index.has(id) }
}

/**
 * The effective Routine id: an applied Day override, else the Week schedule's weekday entry.
 * @param {OverrideReading | null} override
 * @param {string | null} weekdayId
 * @returns {string | null}
 */
function idOf(override, weekdayId) {
  if (override === null) return weekdayId
  if (override.kind === 'rest') return null
  return override.applied ? override.routineId : weekdayId
}

/**
 * One date's resolution: the effective Routine, the Week schedule's own answer, and the Day override.
 * A valid Day override wins, else the weekday entry. A stale override falls back to the weekday plan.
 * @param {Profile | null | undefined} S
 * @param {string} iso
 * @param {Map<string, import('./types.js').Routine>} index
 * @returns {RoutineReading}
 */
function resolveSchedule(S, iso, index) {
  const weekdayValue = S?.week && typeof S.week === 'object' ? S.week[parseDay(iso).getDay()] : undefined
  const weekdayId = typeof weekdayValue === 'string' && index.has(weekdayValue) ? weekdayValue : null
  const override = overrideOf(S, iso, index)
  const routineId = idOf(override, weekdayId)
  return {
    routine: routineId ? index.get(routineId) ?? null : null,
    weeklyRoutine: weekdayId ? index.get(weekdayId) ?? null : null,
    override,
  }
}

/**
 * One date's reading: the effective Routine, the Week schedule's own answer, and the Day override.
 * The effective Routine comes from a valid Day override, else the weekday entry; a stale override is
 * reported with `applied: false` so the Day override sheet can still clear it.
 * @param {Profile | null | undefined} S
 * @param {string} iso - Local `YYYY-MM-DD` day key.
 * @returns {RoutineReading}
 */
export function routineReading(S, iso) {
  requireDayKey(iso)
  return resolveSchedule(S, iso, routineIndex(S))
}

/** @typedef {'trained' | 'rescheduled' | 'planned' | 'none'} DayStatus */
/** @typedef {{ iso: string, status: DayStatus, workouts: import('./types.js').Workout[], routine: import('./types.js').Routine | null, overridden: boolean }} DayReading */
/** @typedef {{ from: string, to: string, days: DayReading[], planned: number, trained: number }} RangeReading */

/**
 * A Workout makes its day trained when it holds a performed Work set. Warm-ups and unchecked sets do not.
 * @param {import('./types.js').Workout | null | undefined} w
 */
const isTrainedWorkout = w => (Array.isArray(w?.entries) ? w.entries : []).some(hasWorkSet)

/**
 * The Training log grouped by day key, in Training log order. A Workout with a malformed date is unplaceable.
 * @param {Profile | null | undefined} S
 */
function workoutsByDate(S) {
  /** @type {Map<string, import('./types.js').Workout[]>} */
  const byDate = new Map()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || !isDayKey(w.date)) continue
    const list = byDate.get(w.date)
    if (list) list.push(w)
    else byDate.set(w.date, [w])
  }
  return byDate
}

/**
 * @param {boolean} trained
 * @param {RoutineReading} schedule
 * @returns {DayStatus}
 */
function statusOf(trained, schedule) {
  if (trained) return 'trained'
  if (!schedule.routine) return 'none'
  return schedule.override?.applied ? 'rescheduled' : 'planned'
}

/**
 * @param {Profile | null | undefined} S
 * @param {string} iso
 * @param {Map<string, import('./types.js').Routine>} index
 * @param {Map<string, import('./types.js').Workout[]>} byDate
 * @returns {DayReading}
 */
function dayAt(S, iso, index, byDate) {
  const workouts = byDate.get(iso) || []
  const schedule = resolveSchedule(S, iso, index)
  return {
    iso,
    status: statusOf(workouts.some(isTrainedWorkout), schedule),
    workouts,
    routine: schedule.routine,
    overridden: !!schedule.override?.applied,
  }
}

/**
 * A span of days, clock-free: one day reading per date, and how many days were planned and trained.
 * @param {Profile | null | undefined} S
 * @param {string} from - Local `YYYY-MM-DD`, inclusive.
 * @param {string} to - Local `YYYY-MM-DD`, inclusive; not before `from`.
 * @returns {RangeReading}
 */
export function rangeReading(S, from, to) {
  requireDayKey(from)
  requireDayKey(to)
  if (from > to) throw new RangeError(`from must not be after to: ${from} > ${to}`)
  const index = routineIndex(S)
  const byDate = workoutsByDate(S)
  /** @type {DayReading[]} */
  const days = []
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

/** @typedef {'counted' | 'broke' | 'missed' | 'open'} WeekState */
/** @typedef {{ key: string, monday: string, state: WeekState, run: number }} WeekMark */
/** @typedef {{ current: number, best: number, thisWeekCounted: boolean, weeks: WeekMark[] }} StreakReading */
/** @typedef {{ from: string, to: string, days: DayReading[], planned: number, trained: number, today: DayReading, streak: StreakReading }} WeekReading */

/**
 * The Monday of every week holding a trained Workout.
 * @param {Profile | null | undefined} S
 */
function countedMondays(S) {
  /** @type {Set<string>} */
  const mondays = new Set()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || !isDayKey(w.date) || !isTrainedWorkout(w)) continue
    mondays.add(mondayOf(w.date))
  }
  return mondays
}

/**
 * The Week streak, recomputed from the Training log on every read. A week counts when it holds a
 * Workout with a performed Work set; the current week stays open until it ends.
 * @param {Profile | null | undefined} S
 * @param {number} now - The clock: epoch milliseconds.
 * @returns {StreakReading}
 */
export function streakReading(S, now) {
  assertClock(now)
  const counted = countedMondays(S)
  const first = [...counted].toSorted()[0]
  const currentMonday = mondayOf(isoOf(new Date(now)))
  /** @type {WeekMark[]} */
  const weeks = []
  let run = 0
  if (first) {
    const cur = parseDay(first)
    for (;;) {
      const monday = isoOf(cur)
      if (monday > currentMonday) break
      /** @type {WeekState} */
      let state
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

/**
 * The current week composed: its seven days, today as the same object as its day, the planned and
 * trained counts, and the Week streak. Composition only — every rule lives in the three readings above.
 * @param {Profile | null | undefined} S
 * @param {number} now - The clock: epoch milliseconds.
 * @returns {WeekReading}
 */
export function weekReading(S, now) {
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

/** @param {unknown} day @returns {day is number} */
const isWeekday = day => typeof day === 'number' && Number.isInteger(day) && day >= 0 && day <= 6

/** @param {Profile | null | undefined} s @param {unknown} v @returns {v is string} */
const isSchedulable = (s, v) =>
  v === REST || (s?.routines || []).some(r => r && r.id === v)

/**
 * Set or clear a Day override on `s.dayPlan`.
 * @param {Profile} s
 * @param {string} iso
 * @param {string | null | undefined} v
 */
export function setDayOverride(s, iso, v) {
  if (!v) { clearDayOverride(s, iso); return }
  if (!isSchedulable(s, v)) throw new Error(`Unknown routine for day override: ${v}`)
  s.dayPlan ??= {}
  s.dayPlan[iso] = v
}

/**
 * Clear the one-off override for one date, falling back to the week schedule.
 *
 * @param {Profile | null | undefined} s - Draft profile state with `dayPlan`.
 * @param {string} iso - Calendar date in 'YYYY-MM-DD' format.
 */
function clearDayOverride(s, iso) {
  if (s?.dayPlan) delete s.dayPlan[iso]
}

/**
 * Assign or clear a Routine on weekday `day` (0-6).
 * @param {Profile} s
 * @param {number} day
 * @param {string | null | undefined} v
 */
export function assignWeekday(s, day, v) {
  if (!isWeekday(day)) throw new Error(`Weekday out of range: ${day}`)
  s.week ??= {}
  if (!v) { delete s.week[day]; return }
  if (v === REST) throw new Error(`Cannot assign rest to weekday ${day}: clear it with a falsy value`)
  if (!isSchedulable(s, v)) throw new Error(`Unknown routine for weekday ${day}: ${v}`)
  s.week[day] = v
}

/**
 * Remove all references to `routineId` from `s.week` and `s.dayPlan`.
 * @param {Profile | null | undefined} s
 * @param {string} routineId
 */
export function detachRoutine(s, routineId) {
  if (!routineId) return
  if (s?.week) Object.keys(s.week).forEach(k => { if (s.week[k] === routineId) delete s.week[k] })
  if (s?.dayPlan) Object.keys(s.dayPlan).forEach(k => { if (s.dayPlan[k] === routineId) delete s.dayPlan[k] })
}
