import { assertClock } from '../dates.js'
import { cleanProfileFields } from './fields.js'
import { DEF } from './def.js'
import { admit } from './admit.js'
import { isRecord, cloneProfile } from './plain.js'

/** @typedef {import('../types.js').Profile} Profile */
/** @typedef {import('../types.js').Workout} Workout */
/** @typedef {import('../types.js').Entry} Entry */
/** @typedef {import('../types.js').Routine} Routine */
/** @typedef {import('../types.js').Target} Target */
/** @typedef {import('../types.js').ActiveWorkout} ActiveWorkout */

/** @returns {Profile} */
export function freshProfile() {
  return cloneProfile(DEF)
}

/** @param {unknown} value @returns {boolean} */
const nonEmptyString = value => typeof value === 'string' && value.length > 0

/**
 * A row id: a non-empty string, or a finite number for a legacy custom-exercise id, which
 * `custom-ids.js` keys the same way as its string form.
 * @param {unknown} value @returns {boolean}
 */
const hasId = value => nonEmptyString(value) || (typeof value === 'number' && Number.isFinite(value))

/** A Weigh-in: a dated row with a finite, positive weight. @param {unknown} row @returns {boolean} */
const isGoodWeighIn = row =>
  isRecord(row) && typeof row.date === 'string' && typeof row.weight === 'number' &&
  Number.isFinite(row.weight) && row.weight > 0

/** A custom exercise: a named row with an id. @param {unknown} row @returns {boolean} */
const isGoodCustomExercise = row => isRecord(row) && hasId(row.id) && nonEmptyString(row.name)

/** A Favorite: an exercise id. @param {unknown} id @returns {boolean} */
const isGoodFavorite = id => typeof id === 'string'

/** @param {unknown} e @returns {e is Entry} */
const isGoodWorkoutEntry = e => isRecord(e) && nonEmptyString(e.id) && Array.isArray(e.sets)
/** @param {unknown} w @returns {w is Workout} */
const isGoodWorkout = w => isRecord(w) && Array.isArray(w.entries)
/** @param {unknown} e @returns {e is Target} */
const isGoodRoutineEx = e => isRecord(e) && nonEmptyString(e.id)
/** @param {unknown} r @returns {r is Routine} */
const isGoodRoutine = r => isRecord(r) && nonEmptyString(r.id) && Array.isArray(r.ex)

/**
 * One row predicate per collection. A malformed row is dropped silently, and a Week schedule or
 * Day override value survives only when it names a Routine that survived the same pass, so no
 * reader has to know what a dropped row looked like. Rows are copied, never mutated.
 * @param {Record<string, unknown>} S - An admitted Profile the caller owns.
 * @returns {void}
 */
function dropMalformedRows(S) {
  const workouts = /** @type {unknown[]} */ (S.workouts)
  S.workouts = workouts.filter(isGoodWorkout).map(workout => {
    const entries = workout.entries.filter(isGoodWorkoutEntry)
    return entries.length === workout.entries.length ? workout : { ...workout, entries }
  })
  const routines = /** @type {unknown[]} */ (S.routines)
  const keptRoutines = routines.filter(isGoodRoutine).map(routine => {
    const ex = routine.ex.filter(isGoodRoutineEx)
    return ex.length === routine.ex.length ? routine : { ...routine, ex }
  })
  S.routines = keptRoutines
  const routineIds = new Set(keptRoutines.map(routine => routine.id))
  const week = /** @type {Record<string, unknown>} */ (S.week)
  S.week = Object.fromEntries(Object.entries(week).filter(([, id]) => typeof id === 'string' && routineIds.has(id)))
  const dayPlan = /** @type {Record<string, unknown>} */ (S.dayPlan)
  S.dayPlan = Object.fromEntries(Object.entries(dayPlan).filter(([, id]) =>
    id === 'rest' || (typeof id === 'string' && routineIds.has(id))))
  S.bodyweight = /** @type {unknown[]} */ (S.bodyweight).filter(isGoodWeighIn)
  S.customEx = /** @type {unknown[]} */ (S.customEx).filter(isGoodCustomExercise)
  S.favorites = /** @type {unknown[]} */ (S.favorites).filter(isGoodFavorite)
}

/**
 * Turns any stored or restored payload into a complete Profile: `admit` first (upgrades from the
 * stored schema version, defaults for absent fields, Training-log order), then one row predicate
 * per collection, known collection shapes and cleaned optional fields. `admit` sees the payload as
 * stored, so no DEF overlay can hide a missing `schemaVersion`.
 * @param {unknown} raw - Stored or restored Profile of any shape.
 * @param {number} now - Injected millisecond timestamp for age-dependent fields.
 * @returns {Profile} A new, complete Profile; `DEF` itself is never returned.
 * @throws {import('./upgrades.js').NewerProfileError} When `raw` was saved by a newer Sky.
 * @throws {TypeError} When `now` is not a finite number.
 */
export function normalizeState(raw, now) {
  assertClock(now)
  if (!isRecord(raw)) return freshProfile()
  const S = admit(raw)
  if (!Array.isArray(S.workouts)) S.workouts = []
  if (!Array.isArray(S.routines)) S.routines = []
  if (!Array.isArray(S.bodyweight)) S.bodyweight = []
  if (!Array.isArray(S.customEx)) S.customEx = []
  if (!Array.isArray(S.favorites)) S.favorites = []
  S.week = isRecord(S.week) ? { ...S.week } : {}
  S.dayPlan = isRecord(S.dayPlan) ? { ...S.dayPlan } : {}
  S.reminder = isRecord(S.reminder) ? { ...S.reminder } : cloneProfile(DEF.reminder)
  dropMalformedRows(S)
  Object.assign(S, cleanProfileFields(S, now))
  const a = S.active
  S.active = isRecord(a) && Array.isArray(a.entries) ? a : null
  return /** @type {Profile} */ (S)
}
