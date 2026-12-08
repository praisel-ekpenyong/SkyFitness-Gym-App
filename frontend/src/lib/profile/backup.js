import { RESTORE_TOP_KEYS } from './restore-keys.js'
import { isNewerProfile } from './upgrades.js'
import { isRecord } from './plain.js'
import { normalizeState } from './normalize.js'

/** @typedef {import('../types.js').Profile} Profile */

/**
 * How many rows each collection lost at admission, keyed by the Profile field they were read from.
 * @typedef {Object} DroppedByCollection
 * @property {number} [workouts]
 * @property {number} [entries]
 * @property {number} [routines]
 * @property {number} [routineExercises]
 * @property {number} [bodyweight]
 * @property {number} [customEx]
 * @property {number} [favorites]
 * @property {number} [week]
 * @property {number} [dayPlan]
 */

/**
 * A backup that passed preparation, ready for the store to install.
 * @typedef {Object} PreparedBackup
 * @property {Profile} profile - The admitted Profile a Restore installs.
 * @property {number} skipped - How many rows the row predicates dropped.
 * @property {DroppedByCollection} droppedByCollection - The same count per collection.
 */

/** @param {unknown} rows @returns {number} */
const countRows = rows => (Array.isArray(rows) ? rows.length : 0)

/**
 * The row count of every collection a backup can carry, read without trusting the rows.
 * @param {unknown} S - A projected payload or an admitted Profile.
 * @returns {Record<string, number>}
 */
function rowCounts(S) {
  const profile = /** @type {Record<string, unknown>} */ (isRecord(S) ? S : {})
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  /** @param {unknown} rows @param {string} key @returns {number} */
  const nestedCount = (rows, key) => (Array.isArray(rows) ? rows : []).reduce((total, row) => {
    if (!isRecord(row)) return total
    const children = row[key]
    return total + (Array.isArray(children) ? children.length : 0)
  }, 0)
  return {
    workouts: workouts.length,
    entries: nestedCount(workouts, 'entries'),
    routines: routines.length,
    routineExercises: nestedCount(routines, 'ex'),
    bodyweight: countRows(profile.bodyweight),
    customEx: countRows(profile.customEx),
    favorites: countRows(profile.favorites),
    week: isRecord(profile.week) ? Object.keys(profile.week).length : 0,
    dayPlan: isRecord(profile.dayPlan) ? Object.keys(profile.dayPlan).length : 0,
  }
}

/**
 * The top-level keys a Restore copies, projected from a parsed backup. Active is deliberately
 * absent: a Restore never installs an in-flight workout.
 * @param {Record<string, unknown>} raw
 * @returns {Record<string, unknown>}
 */
function restoreProjection(raw) {
  /** @type {Record<string, unknown>} */
  const projected = {}
  for (const key of RESTORE_TOP_KEYS) {
    if (raw[key] !== undefined) projected[key] = raw[key]
  }
  return projected
}

/**
 * The one way a parsed backup becomes a Profile. Refuses a newer or shapeless file, copies only
 * the keys a Restore carries, admits the payload through normalizeState, and reports how many
 * rows the row predicates dropped by comparing row counts before and after admission.
 * @param {unknown} raw - The parsed backup file.
 * @param {number} now - Injected millisecond timestamp for age-dependent fields.
 * @returns {PreparedBackup} The Profile to install and what admission dropped.
 * @throws {Error} When the file is from a newer Sky or is not shaped like a Sky backup.
 */
export function prepareBackup(raw, now) {
  if (isNewerProfile(raw)) throw new Error('this backup is from a newer version of Sky. Update Sky, then import it again')
  if (!isRecord(raw) || !Array.isArray(raw.workouts) || !Array.isArray(raw.routines)) {
    throw new Error('not a Sky backup')
  }
  const projected = restoreProjection(raw)
  const before = rowCounts(projected)
  const profile = normalizeState(projected, now)
  const after = rowCounts(profile)
  /** @type {DroppedByCollection} */
  const droppedByCollection = {}
  let skipped = 0
  for (const [collection, count] of Object.entries(before)) {
    const dropped = count - after[collection]
    if (dropped <= 0) continue
    /** @type {Record<string, number>} */ (droppedByCollection)[collection] = dropped
    skipped += dropped
  }
  return { profile, skipped, droppedByCollection }
}
