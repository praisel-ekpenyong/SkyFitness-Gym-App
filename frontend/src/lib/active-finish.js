import { assertClock } from './dates.js'
import { isPerformed } from './set-row.js'
import { loadRecords, e1rmRecords } from './training-log.js'
import { catalogueOfProfile } from './catalogue.js'
import { exerciseMuscleSnapshot } from './muscles.js'
import { diffRoutineWithWorkout, removedRoutineRowIds } from './routine-sync.js'
import { sortWorkouts } from './profile/index.js'
import { cloneProfile } from './profile/plain.js'
import { readProspectivePrescription } from './prospective-prescription.js'
import { profileUnit } from './units.js'
import { cleanNote } from './target-config.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').MuscleSnapshot} MuscleSnapshot */
/** @typedef {ReturnType<typeof diffRoutineWithWorkout> & { routineId: string, routineName: string, workoutId: string }} RoutineSync */

/**
 * @param {ActiveWorkout} active
 * @param {{ end: number, unit: Unit, profile: Profile, snapshotFor?: (entry: Entry) => MuscleSnapshot | null }} options
 * @returns {Workout}
 */
function buildCompletedWorkout(active, { end, unit, profile, snapshotFor }) {
  assertClock(end, 'end')
  const prospective = readProspectivePrescription(active, profile)
  const entries = (active?.entries || []).map((entry, i) => {
    /** @type {Entry} */
    const completed = {
      id: entry.id,
      sets: entry.sets,
      target: entry.target || null,
    }
    if (entry.group) completed.group = entry.group
    const note = cleanNote(entry.notes)
    if (note) completed.notes = note
    const prescriptionRecord = prospective.prescriptionRecord(i)
    if (prescriptionRecord) completed.plan = prescriptionRecord
    const snapshot = typeof snapshotFor === 'function' ? snapshotFor(entry) : null
    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && Object.keys(snapshot).length) {
      completed.muscleSnapshot = { ...snapshot }
    }
    return completed
  }).filter(entry => (entry.sets || []).some(isPerformed))

  return {
    id: active.id,
    date: active.date,
    start: active.start,
    end,
    routineId: active.routineId,
    name: active.name,
    bw: active.bw,
    unit: active.unit || unit,
    entries,
  }
}

/**
 * @param {Profile} S
 * @returns {{ workout: Workout, prs: string[], e1prs: Array<{ id: string, est: number, weight: number, r: number, prev: number }>, routineSync: RoutineSync | null } | null}
 */
export function completeActiveWorkout(S) {
  const A = S.active
  if (!A) return null
  let routineSync = null
  /** @type {string[]} */
  let removedIds = []
  if (A.routineId && Array.isArray(S.routines)) {
    const routine = S.routines.find(r => r.id === A.routineId)
    if (routine) {
      removedIds = removedRoutineRowIds(routine.ex || [], A.entries || [])
      const diff = diffRoutineWithWorkout(routine, A)
      if (diff.hasDiff) {
        routineSync = {
          ...diff,
          routineId: routine.id,
          routineName: routine.name,
          workoutId: A.id,
        }
      }
    }
  }

  const catalogue = catalogueOfProfile(S)
  const w = buildCompletedWorkout(A, {
    end: Date.now(),
    unit: A.unit || profileUnit(S),
    snapshotFor: en => {
      const ex = catalogue.get(en.id)
      return ex?.custom ? exerciseMuscleSnapshot(ex) : null
    },
    profile: S,
  })
  if (removedIds.length) w.removedRoutineRowIds = removedIds

  const prs = loadRecords(S, w).map(r => r.id)
  const e1prs = e1rmRecords(S, w)

  S.workouts = sortWorkouts([...(S.workouts || []), w])
  S.active = null
  return { workout: cloneProfile(w), prs, e1prs, routineSync }
}
