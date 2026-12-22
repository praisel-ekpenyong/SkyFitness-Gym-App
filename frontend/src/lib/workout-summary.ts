import { setsDone, workSetsDone } from './session-progress.ts'
import { tonnage } from './training-log.ts'

import type { Profile, Workout } from './types.ts'

function durationOf(w: Workout | null | undefined): number | null {
  const start = Number(w?.start)
  const end = Number(w?.end)
  return Number.isFinite(start) && Number.isFinite(end) && end > start ? end - start : null
}

export function workoutSummary(S: Profile, w: Workout): { workSets: number; warmups: number; durationMs: number | null; tonnage: number } {
  const workSets = workSetsDone(w)
  return { workSets, warmups: setsDone(w) - workSets, durationMs: durationOf(w), tonnage: tonnage(S, w) }
}

export function summarizeWorkouts(S: Profile, workouts: Workout[]): { workouts: number; workSets: number; durationMs: number; tonnage: number } {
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
