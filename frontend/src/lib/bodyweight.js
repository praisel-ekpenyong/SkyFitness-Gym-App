
import { normalizeWeight, round1, sanitizeUnit } from './units.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').WeighIn} WeighIn */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Unit} Unit */

/**
 * @param {WeighIn} a
 * @param {WeighIn} b
 * @returns {number}
 */
const byDay = (a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

/**
 * @param {WeighIn} e
 * @returns {WeighIn}
 */
const stored = e => ({ date: e.date, weight: round1(e.weight), ...(e.t !== undefined ? { t: e.t } : {}) })

/**
 * @param {WeighIn} e
 * @param {number} weight
 * @param {number | undefined} t
 * @returns {WeighIn}
 */
function overwritten(e, weight, t) {
  const next = { ...e, weight: round1(weight) }
  delete next.unit
  if (t !== undefined) next.t = t
  return next
}

/**
 * @param {Profile} S
 * @param {{ date?: string, weight?: number, t?: number }} [entry]
 * @param {{ overwrite?: boolean }} [options]
 * @returns {WeighIn | undefined}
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
 * @param {Profile} S
 * @param {string} iso
 * @returns {number}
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
 * @param {Profile | null | undefined} S
 * @returns {WeighIn[]}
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

/**
 * @param {WeighIn[]} log
 * @returns {WeighIn | null}
 */
function latestOf(log) {
  if (!log.length) return null
  let best = log[0]
  for (let i = 1; i < log.length; i++) if (log[i].date > best.date) best = log[i]
  return best
}

/**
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
 * @param {Profile | null | undefined} S
 * @returns {WeighIn | null}
 */
export function latestWeighIn(S) {
  return latestOf(weighIns(S))
}

/**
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
 * @param {Profile | null | undefined} S
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @returns {number | null}
 */
export function sessionBodyweight(S, workout) {
  const bw = Number(workout?.bw)
  if (workout?.bw == null || !Number.isFinite(bw) || bw <= 0) return null
  const unit = sanitizeUnit(S?.unit)
  return normalizeWeight(bw, ('bwUnit' in workout ? workout.bwUnit : undefined) || workout.unit || unit, unit)
}

/**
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
