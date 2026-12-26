import { assertClock } from './dates.ts'
import { isPerformed } from './set-row.ts'
import { loadRecords, e1rmRecords } from './training-log.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { exerciseMuscleSnapshot } from './muscles.ts'
import { diffRoutineWithWorkout, removedRoutineRowIds } from './routine-sync.ts'
import { sortWorkouts } from './profile/index.ts'
import { cloneProfile } from './profile/plain.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { profileUnit } from './units.ts'
import { cleanNote } from './target-config.ts'
import type { Profile, Workout, ActiveWorkout, Entry, Unit, MuscleSnapshot } from './types.ts'

export type RoutineSync = ReturnType<typeof diffRoutineWithWorkout> & { routineId: string, routineName: string, workoutId: string, entries: Entry[] }

export function buildCompletedWorkout(active: ActiveWorkout, { end, unit, profile, snapshotFor }: { end: number | null, unit: Unit, profile: Profile, snapshotFor?: (entry: Entry) => MuscleSnapshot | null }): Workout {
  if (end !== null) assertClock(end, 'end')
  const prospective = readProspectivePrescription(active, profile)
  const entries = (active?.entries || []).map((entry, i) => {
    const completed: Entry = {
      id: entry.id,
      sets: entry.sets,
      target: entry.target || null,
    }
    if (entry.group) completed.group = entry.group
    const note = cleanNote(entry.notes)
    if (note) completed.notes = note
    const prescriptionRecord = prospective.prescriptionRecord(i)
    if (prescriptionRecord) completed.plan = prescriptionRecord
    completed.prescribed = prospective.workout.entries[i]?.prescribed ?? null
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

export function completeActiveWorkout(S: Profile): { workout: Workout, prs: string[], e1prs: Array<{ id: string, est: number, weight: number, r: number, prev: number }>, routineSync: RoutineSync | null, routineProg: ActiveWorkout['routineProg'] } | null {
  const A = S.active
  if (!A) return null
  let routineSync = null
  let removedIds: string[] = []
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
          entries: cloneProfile(A.entries),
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
  return { workout: cloneProfile(w), prs, e1prs, routineSync, routineProg: A.routineProg }
}
