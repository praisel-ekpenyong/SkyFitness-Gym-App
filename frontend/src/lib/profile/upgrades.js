
import { isRecord } from './plain.js'

/** @typedef {import('../types.js').EffortScale} EffortScale */

/**
 * @param {Record<string, unknown>} raw
 * @returns {EffortScale}
 */
function sealEffort(raw) {
  const e = raw.effort
  if (e === 'none' || e === 'rir' || e === 'rpe') return e
  return raw.showRir ? 'rir' : 'none'
}

/**
 * Old rows carried `warmup: true`; the Profile now stores the phase shape only.
 * @param {unknown} set
 * @returns {unknown}
 */
function upgradeSet(set) {
  if (!isRecord(set) || set.warmup !== true) return set
  const { warmup, ...rest } = set
  return rest.phase == null || rest.phase === '' ? { ...rest, phase: 'warmup' } : rest
}

/**
 * Old rows carried `reps` and `seconds`; the Profile now stores `r` and `sec`. A current key that holds a value wins over its old one; a null or missing one takes the old value, as the old `??` read did.
 * @param {unknown} set
 * @returns {unknown}
 */
function renameSetKeys(set) {
  if (!isRecord(set) || !('reps' in set || 'seconds' in set)) return set
  const { reps, seconds, ...rest } = set
  return {
    ...rest,
    ...('reps' in set && set.r == null ? { r: reps } : {}),
    ...('seconds' in set && set.sec == null ? { sec: seconds } : {}),
  }
}

/**
 * @param {unknown} sets
 * @param {(set: unknown) => unknown} upgradeRow
 * @returns {unknown}
 */
function upgradeSets(sets, upgradeRow) {
  if (!Array.isArray(sets)) return sets
  let changed = false
  const upgraded = sets.map(set => {
    const next = upgradeRow(set)
    if (next !== set) changed = true
    return next
  })
  return changed ? upgraded : sets
}

/**
 * @param {unknown} entries
 * @param {(set: unknown) => unknown} upgradeRow
 * @returns {unknown}
 */
function upgradeEntries(entries, upgradeRow) {
  if (!Array.isArray(entries)) return entries
  let changed = false
  const upgraded = entries.map(entry => {
    if (!isRecord(entry)) return entry
    const sets = upgradeSets(entry.sets, upgradeRow)
    if (sets === entry.sets) return entry
    changed = true
    return { ...entry, sets }
  })
  return changed ? upgraded : entries
}

/**
 * @param {unknown} workout
 * @param {(set: unknown) => unknown} upgradeRow
 * @returns {unknown}
 */
function upgradeWorkout(workout, upgradeRow) {
  if (!isRecord(workout)) return workout
  const entries = upgradeEntries(workout.entries, upgradeRow)
  return entries === workout.entries ? workout : { ...workout, entries }
}

/**
 * 0 → 1: every Profile saved before the schema version. `showRir` becomes `effort`; `warmup: true` becomes `phase: 'warmup'`.
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, unknown>}
 */
function fromVersion0(raw) {
  /** @type {Record<string, unknown>} */
  const next = { ...raw, effort: sealEffort(raw) }
  delete next.showRir
  if (Array.isArray(raw.workouts)) next.workouts = raw.workouts.map(w => upgradeWorkout(w, upgradeSet))
  if (isRecord(raw.active)) next.active = upgradeWorkout(raw.active, upgradeSet)
  return next
}

/**
 * 1 → 2: set rows read `r` and `sec`, not `reps` and `seconds`; the unread `exWeights` cache is dropped.
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, unknown>}
 */
function fromVersion1(raw) {
  /** @type {Record<string, unknown>} */
  const next = { ...raw }
  delete next.exWeights
  if (Array.isArray(raw.workouts)) next.workouts = raw.workouts.map(w => upgradeWorkout(w, renameSetKeys))
  if (isRecord(raw.active)) next.active = upgradeWorkout(raw.active, renameSetKeys)
  return next
}

/**
 * 2 → 3: Routine `emoji` becomes `icon`.
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, unknown>}
 */
function fromVersion2(raw) {
  if (!Array.isArray(raw.routines)) return raw
  let changed = false
  const routines = raw.routines.map(r => {
    if (!isRecord(r) || !('emoji' in r)) return r
    changed = true
    const { emoji, ...rest } = r
    return r.icon === undefined ? { ...rest, icon: emoji } : rest
  })
  return changed ? { ...raw, routines } : raw
}

/** The upgrade steps in order: step `n` takes a version-`n` Profile to version `n + 1`. */
export const UPGRADES = [fromVersion0, fromVersion1, fromVersion2]

/** The schema version this build writes. A Profile with no `schemaVersion` is version 0. */
export const SCHEMA_VERSION = UPGRADES.length

/**
 * The schema version a stored Profile was written at.
 * @param {Record<string, unknown> | null | undefined} raw - A stored or restored Profile.
 * @returns {number} 0 when absent; Infinity when present but not a whole number of at least 0.
 */
export function schemaVersionOf(raw) {
  const v = raw?.schemaVersion
  if (v === undefined) return 0
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : Infinity
}

/**
 * Tells whether a Profile was written by a newer Sky than this one, or carries a version it cannot read.
 * @param {unknown} raw - A stored or restored payload.
 * @returns {boolean} True when admitting it would read shapes this build does not know.
 */
export function isNewerProfile(raw) {
  return isRecord(raw) && schemaVersionOf(raw) > SCHEMA_VERSION
}

/** Thrown by `admit` for a Profile from a newer Sky: it is refused, never admitted. */
export class NewerProfileError extends Error {
  /** @param {unknown} version */
  constructor(version) {
    super('this Profile was saved by a newer version of Sky')
    this.name = 'NewerProfileError'
    this.version = version
  }
}

/**
 * Runs the upgrade steps a Profile has not yet taken, in order.
 * @param {Record<string, unknown>} raw - A Profile at version `from`.
 * @param {number} from - Its stored schema version.
 * @param {Array<(raw: Record<string, unknown>) => Record<string, unknown>>} [steps] - The ordered steps; `UPGRADES` unless a test passes its own.
 * @returns {Record<string, unknown>} The Profile at version `steps.length`; `raw` itself when no step runs.
 */
export function upgrade(raw, from, steps = UPGRADES) {
  let S = raw
  for (let v = from; v < steps.length; v++) S = steps[v](S)
  return S
}
