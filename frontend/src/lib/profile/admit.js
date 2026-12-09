import { uid } from '../format.js'
import { sanitizeUnit } from '../units.js'
import { DEF } from './def.js'
import { isRecord, cloneProfile } from './plain.js'
import { sortWorkouts } from './workouts.js'
import { renameClashingCustomIds } from './custom-ids.js'
import { toInMemoryProfile } from './keys.js'
import { NewerProfileError, SCHEMA_VERSION, schemaVersionOf, upgrade } from './upgrades.js'

/** @typedef {import('../types.js').Profile} Profile */

/**
 * @param {Record<string, unknown>} stored
 * @param {Record<string, unknown>} defaults
 * @returns {Record<string, unknown>}
 */
function fillDefaults(stored, defaults) {
  /** @type {Record<string, unknown>} */
  let out = stored
  for (const [key, def] of Object.entries(defaults)) {
    const value = stored[key]
    let next = value
    if (value === undefined) next = cloneProfile(def)
    else if (isRecord(def) && isRecord(value)) next = fillDefaults(value, def)
    if (next === value) continue
    if (out === stored) out = { ...stored }
    out[key] = next
  }
  return out
}

/**
 * @param {unknown} row
 * @param {string} key
 * @returns {boolean}
 */
function hasKey(row, key) {
  return !!(isRecord(row) && typeof row[key] === 'string' && row[key])
}

/**
 * @param {unknown} rows
 * @param {string} key
 * @returns {unknown}
 */
function stampRows(rows, key) {
  if (!Array.isArray(rows) || rows.every(row => hasKey(row, key))) return rows
  return rows.map(row => (hasKey(row, key) || !isRecord(row)) ? row : { ...row, [key]: uid() })
}

/**
 * @param {Record<string, unknown>} S
 * @returns {Record<string, unknown>}
 */
function stampProfileRows(S) {
  if (!isRecord(S)) return S
  const active = isRecord(S.active) ? S.active : null
  const entries = active?.entries
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!isRecord(entry)) continue
      const sets = stampRows(entry.sets, 'id')
      if (sets !== entry.sets) entry.sets = sets
    }
  }
  if (Array.isArray(S.routines)) {
    for (const routine of S.routines) {
      if (!isRecord(routine)) continue
      const ex = stampRows(routine.ex, 'rowId')
      if (ex !== routine.ex) routine.ex = ex
    }
  }
  return S
}

/**
 * @overload
 * @param {Record<string, unknown>} raw
 * @returns {Profile}
 */
/**
 * @param {unknown} raw
 * @returns {unknown}
 */
export function admit(raw) {
  if (!isRecord(raw)) throw new Error('admit expects a Profile record')
  const from = schemaVersionOf(raw)
  if (from > SCHEMA_VERSION) throw new NewerProfileError(raw.schemaVersion)
  const upgraded = upgrade(raw, from)
  const filled = fillDefaults(upgraded, DEF)
  const renamed = renameClashingCustomIds(filled)
  const inMemory = /** @type {Record<string, unknown>} */ (toInMemoryProfile(renamed))
  /** @type {Record<string, unknown>} */
  const S = { ...inMemory, schemaVersion: SCHEMA_VERSION }
  S.unit = sanitizeUnit(S.unit)
  if (Array.isArray(S.workouts)) S.workouts = sortWorkouts(S.workouts)
  if (isRecord(S.active)) S.active = structuredClone(S.active)
  if (Array.isArray(S.routines)) S.routines = structuredClone(S.routines)
  return stampProfileRows(S)
}
