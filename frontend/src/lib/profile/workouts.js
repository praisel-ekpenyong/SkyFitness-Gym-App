/** @typedef {import('../types.js').Workout} Workout */

/**
 * @param {Partial<Workout> | null | undefined} workout
 * @returns {number}
 */
function startOf(workout) {
  const start = Number(workout?.start)
  return Number.isFinite(start) ? start : 0
}

/**
 * @param {Partial<Workout> | null | undefined} a
 * @param {Partial<Workout> | null | undefined} b
 * @returns {number}
 */
function compareWorkouts(a, b) {
  const da = String(a?.date ?? '')
  const db = String(b?.date ?? '')
  if (da < db) return -1
  if (da > db) return 1
  return startOf(a) - startOf(b)
}

/**
 * @param {import('../types.js').Profile} S
 * @param {string} id
 * @returns {boolean}
 */
export function deleteWorkout(S, id) {
  const before = (S.workouts || []).length
  S.workouts = (S.workouts || []).filter(w => w.id !== id)
  return S.workouts.length !== before
}

/**
 * @param {Workout[] | unknown} workouts
 * @returns {Workout[]}
 */
export function sortWorkouts(workouts) {
  if (!Array.isArray(workouts)) return []
  return workouts
    .map((workout, index) => ({ workout, index }))
    .sort((a, b) => compareWorkouts(a.workout, b.workout) || a.index - b.index)
    .map(entry => entry.workout)
}
