import { compareWorkouts } from '../dates.js'

/** @typedef {import('../types.ts').Workout} Workout */

/**
 * @param {import('../types.ts').Profile} S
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
