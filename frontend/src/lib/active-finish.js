import { assertClock } from './dates.js'
import { isPerformed } from './set-row.js'
import { loadRecords, e1rmRecords } from './training-log.js'
import { catalogueOf } from './catalogue.js'
import { exerciseMuscleSnapshot } from './muscles.js'
import { diffRoutineWithSession } from './routine-sync.js'
import { sortWorkouts } from './profile/index.js'
import { readProspectivePrescription } from './prospective-prescription.js'
import { profileUnit } from './units.js'
import { writePrescriptionRecord } from './prescription-record.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').MuscleSnapshot} MuscleSnapshot */
/** @typedef {ReturnType<typeof diffRoutineWithSession> & { routineId: string, routineName: string }} RoutineSync */

/**
 * Freeze an ActiveWorkout into a finished Workout record. The Prescription records come from the
 * one Prospective Prescription reading of `active` against `profile`, which the Session boundary
 * writes to the Training log.
 * @param {ActiveWorkout} active
 * @param {{ end: number, unit: Unit, profile: Profile, snapshotFor?: (entry: Entry) => MuscleSnapshot | null }} options - `end` is the clock: epoch milliseconds.
 * @returns {Workout}
 * @throws {TypeError} When `end` is not a finite number.
 */
export function buildCompletedWorkout(active, { end, unit, profile, snapshotFor }) {
  assertClock(end, 'end')
  const prospective = readProspectivePrescription(active, profile)
  const entries = (active?.entries || []).map((entry, i) => {
    /** @type {Entry} */
    const completed = {
      id: entry.id,
      sets: entry.sets,
      target: entry.target || null,
    }
    const note = typeof entry.notes === 'string' ? entry.notes.trim() : undefined
    if (note) {
      completed.notes = note.slice(0, 500)
    }
    // ADR 0037: the reading guarantees the record; this boundary writes it.
    const prescriptionRecord = prospective.prescriptionRecord(i)
    if (prescriptionRecord) writePrescriptionRecord(completed, prescriptionRecord)
    const snapshot = typeof snapshotFor === 'function' ? snapshotFor(entry) : null
    if (snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && Object.keys(snapshot).length) {
      completed.muscleSnapshot = { ...snapshot }
    }
    return completed
  }).filter(entry => (entry.sets || []).some(isPerformed))

  return {
    id: active.id,
    d: active.d,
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
 * Finish `S.active`, append the completed Workout to `S.workouts`, and return records and routine diff.
 * @param {Profile} S
 * @returns {{ workout: Workout, prs: string[], e1prs: Array<{ id: string, est: number, w: number, r: number, prev: number }>, routineSync: RoutineSync | null } | null}
 */
export function completeActiveSession(S) {
  const A = S.active
  if (!A) return null
  let routineSync = null
  if (A.routineId && Array.isArray(S.routines)) {
    const routine = S.routines.find(r => r.id === A.routineId)
    if (routine) {
      const diff = diffRoutineWithSession(routine, A)
      if (diff?.hasDiff) {
        routineSync = {
          ...diff,
          routineId: routine.id,
          routineName: routine.name,
        }
      }
    }
  }

  const catalogue = catalogueOf(S.customEx)
  const w = buildCompletedWorkout(A, {
    end: Date.now(),
    unit: A.unit || profileUnit(S),
    snapshotFor: en => {
      const ex = catalogue.get(en.id)
      return ex?.custom ? exerciseMuscleSnapshot(ex) : null
    },
    profile: S,
  })

  const prs = loadRecords(S, w).map(r => r.id)
  const e1prs = e1rmRecords(S, w)

  S.workouts = sortWorkouts([...(S.workouts || []), w])
  S.active = null
  return { workout: w, prs, e1prs, routineSync }
}
