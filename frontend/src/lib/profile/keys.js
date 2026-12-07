import { isRecord } from './plain.js'

/**
 * The five persisted short keys and the in-memory names readers use. `admit` applies the forward map;
 * `toStoredProfile` reverses it at every write boundary. Neither touches `bw`, `topW` or a Target's
 * own `weight`, which was already spelled that way on disk (ADR 0027).
 *
 * @typedef {Object} KeyPair
 * @property {string} disk
 * @property {string} memory
 */

/**
 * Renames a field on a plain record, copying only when the field is there. The renamed field replaces any
 * value already under the destination name (a stored `n` beats a stored `name`).
 * @param {unknown} row
 * @param {string} from
 * @param {string} to
 * @returns {unknown}
 */
function rename(row, from, to) {
  if (!isRecord(row) || !(from in row)) return row
  const out = { ...row, [to]: row[from] }
  delete out[from]
  return out
}

/**
 * Applies `fn` to one field of a record, copying the record only when that field changed.
 * @param {unknown} row
 * @param {string} key
 * @param {(value: unknown) => unknown} fn
 * @returns {unknown}
 */
function mapField(row, key, fn) {
  if (!isRecord(row) || !(key in row)) return row
  const value = row[key]
  const next = fn(value)
  return next === value ? row : { ...row, [key]: next }
}

/**
 * @param {unknown} rows
 * @param {(row: unknown) => unknown} fn
 * @returns {unknown}
 */
function mapRows(rows, fn) {
  if (!Array.isArray(rows)) return rows
  let changed = false
  const out = rows.map(row => {
    const next = fn(row)
    if (next !== row) changed = true
    return next
  })
  return changed ? out : rows
}

/** @param {unknown} ex */
function forwardExercise(ex) {
  return rename(rename(ex, 'n', 'name'), 'bp', 'bodyPart')
}

/** @param {unknown} target */
function forwardTarget(target) {
  return rename(rename(target, 'n', 'name'), 'sg', 'group')
}

/** @param {unknown} set */
function forwardSet(set) {
  return rename(set, 'w', 'weight')
}

/** @param {unknown} entry */
function forwardEntry(entry) {
  let out = rename(rename(entry, 'n', 'name'), 'sg', 'group')
  out = mapField(out, 'target', forwardTarget)
  out = mapField(out, 'muscleSnapshot', forwardExercise)
  out = mapField(out, 'exercise', forwardExercise)
  return mapField(out, 'sets', sets => mapRows(sets, forwardSet))
}

/** @param {unknown} workout */
function forwardWorkout(workout) {
  const out = rename(workout, 'd', 'date')
  return mapField(out, 'entries', entries => mapRows(entries, forwardEntry))
}

/** @param {unknown} weighIn */
function forwardWeighIn(weighIn) {
  return rename(rename(weighIn, 'd', 'date'), 'w', 'weight')
}

/** @param {unknown} routine */
function forwardRoutine(routine) {
  return mapField(routine, 'ex', ex => mapRows(ex, forwardTarget))
}

/**
 * Renames the five persisted keys to in-memory names across the collections that carry them.
 * Copy-on-write: a record with none of the keys is returned as it was, so an admitted Profile is
 * unchanged by a second admission.
 * @param {unknown} S - A Profile an upgrade step has already produced.
 * @returns {unknown} The Profile with in-memory names.
 */
export function toInMemoryProfile(S) {
  if (!isRecord(S)) return S
  let out = mapField(S, 'bodyweight', rows => mapRows(rows, forwardWeighIn))
  out = mapField(out, 'routines', toInMemoryRoutines)
  out = mapField(out, 'workouts', rows => mapRows(rows, forwardWorkout))
  out = mapField(out, 'active', forwardWorkout)
  return mapField(out, 'customEx', toInMemoryExercises)
}

/**
 * The same map for the Routines and custom exercises of a Plan file, which carries them in the stored spelling.
 * @template T
 * @param {T} rows
 * @returns {T}
 */
export function toInMemoryRoutines(rows) {
  return /** @type {T} */ (mapRows(rows, forwardRoutine))
}

/**
 * @template T
 * @param {T} rows
 * @returns {T}
 */
export function toInMemoryExercises(rows) {
  return /** @type {T} */ (mapRows(rows, forwardExercise))
}

/** @param {unknown} ex */
function storedExercise(ex) {
  return rename(rename(ex, 'name', 'n'), 'bodyPart', 'bp')
}

/** @param {unknown} target */
function storedTarget(target) {
  return rename(rename(target, 'name', 'n'), 'group', 'sg')
}

/** @param {unknown} set */
function storedSet(set) {
  return rename(set, 'weight', 'w')
}

/** @param {unknown} entry */
function storedEntry(entry) {
  let out = rename(rename(entry, 'name', 'n'), 'group', 'sg')
  out = mapField(out, 'target', storedTarget)
  out = mapField(out, 'muscleSnapshot', storedExercise)
  out = mapField(out, 'exercise', storedExercise)
  return mapField(out, 'sets', sets => mapRows(sets, storedSet))
}

/** @param {unknown} workout */
function storedWorkout(workout) {
  const out = rename(workout, 'date', 'd')
  return mapField(out, 'entries', entries => mapRows(entries, storedEntry))
}

/** @param {unknown} weighIn */
function storedWeighIn(weighIn) {
  return rename(rename(weighIn, 'date', 'd'), 'weight', 'w')
}

/** @param {unknown} routine */
function storedRoutine(routine) {
  return mapField(routine, 'ex', ex => mapRows(ex, storedTarget))
}

/**
 * Reverses `admit`'s key mapping at the write boundary, so a Profile saved by this build uses the
 * same five short keys as one saved by an older build. The input is left untouched.
 * @template T
 * @param {T} S - An in-memory Profile.
 * @returns {T} A disk-shaped Profile.
 */
export function toStoredProfile(S) {
  if (!isRecord(S)) return S
  let out = mapField(S, 'bodyweight', rows => mapRows(rows, storedWeighIn))
  out = mapField(out, 'routines', toStoredRoutines)
  out = mapField(out, 'workouts', rows => mapRows(rows, storedWorkout))
  out = mapField(out, 'active', storedWorkout)
  return /** @type {T} */ (mapField(out, 'customEx', toStoredExercises))
}

/**
 * The reverse map for the Routines and custom exercises a Plan file carries.
 * @template T
 * @param {T} rows
 * @returns {T}
 */
export function toStoredRoutines(rows) {
  return /** @type {T} */ (mapRows(rows, storedRoutine))
}

/**
 * @template T
 * @param {T} rows
 * @returns {T}
 */
export function toStoredExercises(rows) {
  return /** @type {T} */ (mapRows(rows, storedExercise))
}
