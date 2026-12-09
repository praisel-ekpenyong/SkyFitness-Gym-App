import { setsDone, workSetsDone } from './session-progress.js'
import { tonnage } from './training-log.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */

/**
 * @param {Workout | null | undefined} w
 * @returns {number | null}
 */
function durationOf(w) {
  const start = Number(w?.start)
  const end = Number(w?.end)
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : null
}

/**
 * @param {Profile} S
 * @param {Workout} w
 * @returns {{workSets: number, warmups: number, durationMs: number|null, tonnage: number}}
 */
export function workoutSummary(S, w) {
  const workSets = workSetsDone(w)
  return { workSets, warmups: setsDone(w) - workSets, durationMs: durationOf(w), tonnage: tonnage(S, w) }
}

/**
 * @param {Profile} S
 * @param {Workout[]} workouts
 * @returns {{workouts: number, workSets: number, durationMs: number, tonnage: number}}
 */
export function summarizeWorkouts(S, workouts) {
  const total = { workouts: 0, workSets: 0, durationMs: 0, tonnage: 0 }
  for (const w of workouts || []) {
    const one = workoutSummary(S, w)
    total.workouts++
    total.workSets += one.workSets
    total.durationMs += one.durationMs ?? 0
    total.tonnage += one.tonnage
  }
  return total
}
