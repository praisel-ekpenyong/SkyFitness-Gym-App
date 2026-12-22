import { RESTORE_TOP_KEYS } from './restore-keys.js'
import { isNewerProfile } from './upgrades.js'
import { isRecord } from './plain.js'
import { normalizeState } from './normalize.js'
import { toStoredProfile } from './keys.js'

/** @typedef {import('../types.js').Profile} Profile */

/**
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
 * @typedef {Object} PreparedBackup
 * @property {Profile} profile
 * @property {number} skipped
 * @property {DroppedByCollection} droppedByCollection
 */

/**
 * @param {unknown} rows
 * @returns {number}
 */
const countRows = rows => (Array.isArray(rows) ? rows.length : 0)

/**
 * @param {unknown} S
 * @returns {Record<string, number>}
 */
function rowCounts(S) {
  const profile = /** @type {Record<string, unknown>} */ (isRecord(S) ? S : {})
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  /**
   * @param {unknown} rows
   * @param {string} key
   * @returns {number}
   */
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
 * @param {unknown} raw
 * @param {number} now
 * @returns {PreparedBackup}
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

/**
 * @param {Profile} profile
 * @returns {string}
 */
export function backupJson(profile) {
  return JSON.stringify(toStoredProfile(profile), null, 2)
}
