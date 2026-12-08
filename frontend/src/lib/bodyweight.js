
import { normalizeWeight, round1, sanitizeUnit } from './units.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').WeighIn} WeighIn */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Unit} Unit */

/** @param {WeighIn} a @param {WeighIn} b @returns {number} */
const byDay = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

/** @param {WeighIn} e @returns {WeighIn} */
const stored = e => ({ date: e.date, weight: round1(e.weight), ...(e.t !== undefined ? { t: e.t } : {}) })

/** @param {WeighIn} e @param {number} weight @param {number | undefined} t @returns {WeighIn} */
function overwritten(e, weight, t) {
  const next = { ...e, weight: round1(weight) }
  delete next.unit
  if (t !== undefined) next.t = t
  return next
}

/**
 * Record one weigh-in (the sheet write rule: same day overwrites). Every write replaces
 * `S.bodyweight` with a new sorted log array, so the converting read's identity-keyed memo cannot
 * go stale.
 *
 * @param {Profile} S - Application state atom.
 * @param {{ date?: string, weight?: number, t?: number }} [entry] - Calendar date (`YYYY-MM-DD`), weight in profile unit, and optional ms timestamp.
 * @param {{ overwrite?: boolean }} [options] - False leaves an existing day alone.
 * @returns {WeighIn | undefined} The stored entry for the day.
 */
export function recordWeighIn(S, { date = '', weight = 0, t } = {}, { overwrite = true } = {}) {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const ex = log.find(b => b.date === date)
  if (ex && !overwrite) return ex
  const next = ex
    ? log.map(b => (b === ex ? overwritten(ex, weight, t) : b))
    : [...log, stored({ date, weight, t })]
  next.sort(byDay)
  S.bodyweight = next
  return next.find(b => b.date === date)
}

/**
 * @param {WeighIn[]} log
 * @param {WeighIn[]} entries
 * @returns {WeighIn[]}
 */
function freshByDay(log, entries) {
  const have = new Set(log.map(b => b.date))
  const fresh = []
  for (const e of entries || []) {
    if (!e?.date || have.has(e.date)) continue
    fresh.push(e)
    have.add(e.date)
  }
  return fresh
}

/**
 * Merge weigh-in entries into the Profile without overwriting existing days. Every write replaces
 * `S.bodyweight` with a new sorted log array, so the converting read's identity-keyed memo cannot
 * go stale.
 * @param {Profile} S
 * @param {WeighIn[]} [entries=[]]
 * @returns {{ added: number, skipped: number }}
 */
export function mergeWeighIns(S, entries = []) {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const fresh = freshByDay(log, entries)
  const next = [...log, ...fresh.map(stored)]
  next.sort(byDay)
  S.bodyweight = next
  return { added: fresh.length, skipped: (entries || []).length - fresh.length }
}

/**
 * Count how many weigh-in entries would be added vs skipped on merge.
 * @param {Profile} S
 * @param {WeighIn[]} [entries=[]]
 * @returns {{ added: number, skipped: number }}
 */
export function weighInsPreview(S, entries = []) {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const fresh = freshByDay(log, entries)
  return { added: fresh.length, skipped: (entries || []).length - fresh.length }
}

/**
 * Delete one day's weigh-in.
 *
 * @param {Profile} S - Application state atom.
 * @param {string} iso - ISO day to remove.
 * @returns {number} Entries removed (0 or 1).
 */
export function deleteWeighIn(S, iso) {
  if (!Array.isArray(S?.bodyweight)) return 0
  const before = S.bodyweight.length
  S.bodyweight = S.bodyweight.filter(b => b.date !== iso)
  return before - S.bodyweight.length
}

/** @type {WeakMap<WeighIn[], Map<Unit, WeighIn[]>>} */
const readings = new WeakMap()

/**
 * The Body-weight log with every Weigh-in in the Profile unit, in stored order. A Weigh-in stamped
 * in another unit reads converted; the stored log is never rewritten (ADR 0031). Returns the stored
 * array itself when nothing needs converting.
 *
 * @param {Profile | null | undefined} S - Profile state.
 * @returns {WeighIn[]} Weigh-ins in `S.unit`.
 */
export function weighIns(S) {
  const log = Array.isArray(S?.bodyweight) ? S.bodyweight : []
  const unit = sanitizeUnit(S?.unit)
  /** @param {WeighIn} b */
  const foreign = b => b?.unit != null && sanitizeUnit(b.unit) !== unit
  if (!log.some(foreign)) return log
  let byUnit = readings.get(log)
  if (!byUnit) readings.set(log, byUnit = new Map())
  if (!byUnit.has(unit)) byUnit.set(unit, log.map(b => (foreign(b) ? { ...b, weight: normalizeWeight(b.weight, b.unit, unit), unit } : b)))
  return byUnit.get(unit) ?? log
}

/** @param {WeighIn[]} log @returns {WeighIn | null} */
function latestOf(log) {
  if (!log.length) return null
  let best = log[0]
  for (let i = 1; i < log.length; i++) if (log[i].date > best.date) best = log[i]
  return best
}

/**
 * The second-most-recent Weigh-in in the Profile unit, or null.
 * @param {Profile | null | undefined} S
 * @returns {WeighIn | null}
 */
export function prevWeighIn(S) {
  const log = weighIns(S)
  if (log.length < 2) return null
  const last = latestOf(log)
  if (!last) return null
  /** @type {WeighIn | null} */
  let prev = null
  for (const b of log) {
    if (b.date < last.date && (!prev || b.date > prev.date)) prev = b
  }
  return prev
}

/**
 * The latest Weigh-in, in the Profile unit, or null.
 * @param {Profile | null | undefined} S
 * @returns {WeighIn | null}
 */
export function latestWeighIn(S) {
  return latestOf(weighIns(S))
}

/**
 * The latest Weigh-in with a usable weight, in kg, or null. A broken entry is skipped, not read as no body weight.
 * @param {Profile | null | undefined} S
 * @returns {number | null}
 */
export function currentBodyweightKg(S) {
  const log = Array.isArray(S?.bodyweight) ? S.bodyweight : []
  const last = latestOf(log.filter(b => Number(b?.weight) > 0))
  if (!last) return null
  const w = Number(last.weight)
  return normalizeWeight(w, last.unit ?? S?.unit, 'kg')
}

/**
 * A Workout's Session body weight in the Profile unit, read from `bwUnit`, else the Workout's stamp.
 *
 * @param {Profile | null | undefined} S - Profile state.
 * @param {Workout | ActiveWorkout | null | undefined} workout - A finished or active Workout.
 * @returns {number | null} Body weight in `S.unit`, or null when the Workout has none.
 */
export function sessionBodyweight(S, workout) {
  const bw = Number(workout?.bw)
  if (workout?.bw == null || !Number.isFinite(bw) || bw <= 0) return null
  const unit = sanitizeUnit(S?.unit)
  return normalizeWeight(bw, ('bwUnit' in workout ? workout.bwUnit : undefined) || workout.unit || unit, unit)
}

/**
 * Whether a weight delta moves toward `targetW`. `neutral` when there is no delta or no goal.
 * @param {number | null | undefined} targetW
 * @param {number} currentW
 * @param {number} delta
 * @returns {'toward' | 'away' | 'neutral'}
 */
export function deltaTowardGoal(targetW, currentW, delta) {
  if (!delta || !targetW) return 'neutral'
  const up = targetW > currentW
  return (delta > 0) === up ? 'toward' : 'away'
}
