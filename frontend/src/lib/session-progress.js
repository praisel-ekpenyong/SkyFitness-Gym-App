import { isPerformed, workSets, doneWorkSets } from './set-row.js'

/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */

/**
 * Says whether an index points at one of a workout's or Routine's Entries.
 * @param {readonly unknown[] | null | undefined} entries - The Entries; anything but an array has none.
 * @param {unknown} idx - Candidate index; only a whole number within 0..length-1 counts.
 * @returns {boolean} True when `entries[idx]` is an Entry slot.
 */
export const isEntryIndex = (entries, idx) =>
  Array.isArray(entries) && typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < entries.length

/**
 * The Active workout of a Profile that `act` has already checked has one (ADR 0032).
 * @param {import('./types.js').Profile} S
 * @returns {ActiveWorkout}
 */
export const liveActive = S => /** @type {ActiveWorkout} */ (S.active)

/**
 * Count every completed set in a workout, warm-ups included.
 * Not a metric: lifter-facing set counts read Work sets through the Workout summary (`workout-summary.js`).
 * The Active workout uses this to ask whether anything at all was performed.
 *
 * @param {Workout | ActiveWorkout | null | undefined} w - Workout with an entries array of set rows; nullish yields 0.
 * @returns {number} Number of performed sets (truthy `done`), including warm-ups.
 */
export function setsDone(w) {
  let n = 0
  ;(w?.entries || []).forEach(e => (e.sets || []).forEach(s => { if (isPerformed(s)) n++ }))
  return n
}

/** @param {{ entries?: Entry[] } | null | undefined} w @returns {number} */
export function workSetsDone(w) {
  return (w?.entries || []).reduce((n, e) => n + doneWorkSets(e).length, 0)
}

/**
 * @param {Entry | Entry[] | null | undefined} entryOrEntries
 * @param {number | null} [idx]
 * @returns {boolean}
 */
export const hasWork = (entryOrEntries, idx) => {
  const entry = Array.isArray(entryOrEntries) ? (idx == null ? undefined : entryOrEntries[idx]) : entryOrEntries
  return workSets(entry).some(set => !isPerformed(set))
}

/** @param {Entry | null | undefined} entry @returns {boolean} */
export function isExerciseDone(entry) {
  if (!entry || !Array.isArray(entry.sets)) return false
  return !hasWork(entry)
}

/** @param {{ entries?: Entry[] } | null | undefined} active */
export function sessionProgress(active) {
  const entries = active?.entries || []
  const total = entries.reduce((n, e) => n + workSets(e).length, 0)
  const done = workSetsDone(active)
  const exDone = entries.filter(isExerciseDone).length
  const exTotal = entries.length
  return { done, total, remaining: total - done, exDone, exTotal, allDone: exTotal > 0 && exDone === exTotal }
}
