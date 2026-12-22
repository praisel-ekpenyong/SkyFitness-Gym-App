import { compareWorkouts } from '../dates.ts'

import type { Workout, Profile } from '../types.ts'

export function deleteWorkout(S: Profile, id: string): boolean {
  const before = (S.workouts || []).length
  S.workouts = (S.workouts || []).filter(w => w.id !== id)
  return S.workouts.length !== before
}

export function sortWorkouts(workouts: Workout[] | unknown): Workout[] {
  if (!Array.isArray(workouts)) return []
  return workouts
    .map((workout, index) => ({ workout, index }))
    .sort((a, b) => compareWorkouts(a.workout, b.workout) || a.index - b.index)
    .map(entry => entry.workout)
}
