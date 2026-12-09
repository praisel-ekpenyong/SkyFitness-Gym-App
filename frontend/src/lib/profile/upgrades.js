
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
 * @param {unknown} set
 * @returns {unknown}
 */
function upgradeSet(set) {
  if (!isRecord(set) || set.warmup !== true) return set
  const { warmup, ...rest } = set
  return rest.phase == null || rest.phase === '' ? { ...rest, phase: 'warmup' } : rest
}

/**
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

export const UPGRADES = [fromVersion0, fromVersion1, fromVersion2]

export const SCHEMA_VERSION = UPGRADES.length

/**
 * @param {Record<string, unknown> | null | undefined} raw
 * @returns {number}
 */
export function schemaVersionOf(raw) {
  const v = raw?.schemaVersion
  if (v === undefined) return 0
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : Infinity
}

/**
 * @param {unknown} raw
 * @returns {boolean}
 */
export function isNewerProfile(raw) {
  return isRecord(raw) && schemaVersionOf(raw) > SCHEMA_VERSION
}

export class NewerProfileError extends Error {
  /** @param {unknown} version */
  constructor(version) {
    super('this Profile was saved by a newer version of Sky')
    this.name = 'NewerProfileError'
    this.version = version
  }
}

/**
 * @param {Record<string, unknown>} raw
 * @param {number} from
 * @param {Array<(raw: Record<string, unknown>) => Record<string, unknown>>} [steps]
 * @returns {Record<string, unknown>}
 */
export function upgrade(raw, from, steps = UPGRADES) {
  let S = raw
  for (let v = from; v < steps.length; v++) S = steps[v](S)
  return S
}
