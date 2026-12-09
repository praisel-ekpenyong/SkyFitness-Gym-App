import { EXDB } from '../exercises-data.js'
import { uid } from '../format.js'
import { isRecord } from './plain.js'

const BUILT_IN_IDS = new Set(EXDB.map(ex => ex.id))

/**
 * @param {unknown} value
 * @param {(item: unknown) => unknown} fn
 * @returns {unknown}
 */
const mapArray = (value, fn) => (Array.isArray(value) ? value.map(fn) : value)

/**
 * @param {unknown} id
 * @returns {string | null}
 */
const keyOf = id => (typeof id === 'string' || typeof id === 'number' ? String(id) : null)

/**
 * @param {Record<string, unknown>} S
 * @returns {Record<string, unknown>}
 */
export function renameClashingCustomIds(S) {
  /** @type {Map<string, string>} */
  const renamed = new Map()
  const customEx = mapArray(S.customEx, ex => {
    if (!isRecord(ex)) return ex
    const key = keyOf(ex.id)
    if (key === null || !BUILT_IN_IDS.has(key)) return ex
    const id = renamed.get(key) ?? 'c' + uid()
    renamed.set(key, id)
    return { ...ex, id }
  })
  if (!renamed.size) return S

  /** @param {unknown} id */
  const idFor = id => renamed.get(keyOf(id) ?? '') ?? id
  /** @param {unknown} row */
  const withNewId = row => (isRecord(row) && idFor(row.id) !== row.id ? { ...row, id: idFor(row.id) } : row)
  /** @param {unknown} entry */
  const withNewEntryIds = entry => {
    if (!isRecord(entry)) return entry
    /** @type {Record<string, unknown>} */
    const next = { ...entry, id: idFor(entry.id) }
    if (entry.target) next.target = withNewId(entry.target)
    if (entry.exercise) next.exercise = withNewId(entry.exercise)
    return next
  }
  /** @param {unknown} workout */
  const withNewWorkoutIds = workout => {
    if (!isRecord(workout)) return workout
    /** @type {Record<string, unknown>} */
    const next = { ...workout }
    if (Array.isArray(workout.entries)) next.entries = workout.entries.map(withNewEntryIds)
    if (Array.isArray(workout.prs)) next.prs = workout.prs.map(idFor)
    return next
  }

  return {
    ...S,
    customEx,
    favorites: mapArray(S.favorites, idFor),
    routines: mapArray(S.routines, r => (isRecord(r) && Array.isArray(r.ex) ? { ...r, ex: r.ex.map(withNewId) } : r)),
    active: withNewWorkoutIds(S.active),
    workouts: mapArray(S.workouts, withNewWorkoutIds),
  }
}
