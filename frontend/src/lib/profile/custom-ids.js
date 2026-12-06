import { EXDB } from '../exercises-data.js'
import { uid } from '../format.js'
import { isRecord } from './plain.js'

const BUILT_IN_IDS = new Set(EXDB.map(ex => ex.id))

/**
 * Maps `value` when it is an array; any other stored shape is returned as it is.
 * @param {unknown} value
 * @param {(item: unknown) => unknown} fn
 * @returns {unknown}
 */
const mapArray = (value, fn) => (Array.isArray(value) ? value.map(fn) : value)

/**
 * Gives each custom exercise whose id is a built-in one a new id, and moves every reference in the
 * Profile with it: favourites, legacy `exWeights`, Routine exercises, and the Entries of the Active
 * workout and of finished Workouts. Only exercise ids change (ADR 0027).
 * @param {Record<string, unknown>} S - A Profile record; it and everything in it are left unmodified.
 * @returns {Record<string, unknown>} `S` itself when nothing clashes, otherwise a rewritten copy.
 */
export function renameClashingCustomIds(S) {
  /** @type {Map<unknown, string>} */
  const renamed = new Map()
  const customEx = mapArray(S.customEx, ex => {
    if (!isRecord(ex) || typeof ex.id !== 'string' || !BUILT_IN_IDS.has(ex.id)) return ex
    const id = renamed.get(ex.id) ?? 'c' + uid()
    renamed.set(ex.id, id)
    return { ...ex, id }
  })
  if (!renamed.size) return S

  /** @param {unknown} id */
  const idFor = id => renamed.get(id) ?? id
  /** @param {unknown} row - A record naming an exercise by `id`. */
  const withId = row => (isRecord(row) && renamed.has(row.id) ? { ...row, id: idFor(row.id) } : row)
  /** @param {unknown} entry */
  const withEntryIds = entry => {
    if (!isRecord(entry)) return entry
    /** @type {Record<string, unknown>} */
    const next = { ...entry, id: idFor(entry.id) }
    if (entry.target) next.target = withId(entry.target)
    if (entry.exercise) next.exercise = withId(entry.exercise)
    return next
  }
  /** @param {unknown} workout */
  const withEntries = workout => (isRecord(workout) && Array.isArray(workout.entries)
    ? { ...workout, entries: workout.entries.map(withEntryIds) }
    : workout)

  /** @type {Record<string, unknown>} */
  const out = {
    ...S,
    customEx,
    favorites: mapArray(S.favorites, idFor),
    routines: mapArray(S.routines, r => (isRecord(r) && Array.isArray(r.ex) ? { ...r, ex: r.ex.map(withId) } : r)),
    active: withEntries(S.active),
    workouts: mapArray(S.workouts, withEntries),
  }
  if (isRecord(S.exWeights)) {
    out.exWeights = Object.fromEntries(Object.entries(S.exWeights).map(([id, v]) => [idFor(id), v]))
  }
  return out
}
