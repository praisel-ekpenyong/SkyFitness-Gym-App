import { assertClock } from '../dates.ts'
import { cleanProfileFields } from './fields.ts'
import { DEF } from './def.ts'
import { admit } from './admit.ts'
import { isRecord, cloneProfile } from './plain.ts'
import type { Profile, Workout, Entry, Routine, Target } from '../types.ts'

export function freshProfile(): Profile {
  return cloneProfile(DEF)
}

const nonEmptyString = (value: unknown): boolean => typeof value === 'string' && value.length > 0

const hasId = (value: unknown): boolean => nonEmptyString(value) || (typeof value === 'number' && Number.isFinite(value))

const isGoodWeighIn = (row: unknown): boolean =>
  isRecord(row) && typeof row.date === 'string' && typeof row.weight === 'number' &&
  Number.isFinite(row.weight) && row.weight > 0

const isGoodCustomExercise = (row: unknown): boolean => isRecord(row) && hasId(row.id) && nonEmptyString(row.name)

const isGoodFavorite = (id: unknown): boolean => typeof id === 'string'

const isGoodWorkoutEntry = (e: unknown): e is Entry => isRecord(e) && nonEmptyString(e.id) && Array.isArray(e.sets)
const isGoodWorkout = (w: unknown): w is Workout => isRecord(w) && Array.isArray(w.entries)
const isGoodRoutineEx = (e: unknown): e is Target => isRecord(e) && nonEmptyString(e.id)
const isGoodRoutine = (r: unknown): r is Routine => isRecord(r) && nonEmptyString(r.id) && Array.isArray(r.ex)

function dropMalformedRows(S: Record<string, unknown>): void {
  const workouts = S.workouts as unknown[]
  S.workouts = workouts.filter(isGoodWorkout).map(workout => {
    const entries = workout.entries.filter(isGoodWorkoutEntry)
    return entries.length === workout.entries.length ? workout : { ...workout, entries }
  })
  const routines = S.routines as unknown[]
  const keptRoutines = routines.filter(isGoodRoutine).map(routine => {
    const ex = routine.ex.filter(isGoodRoutineEx)
    return ex.length === routine.ex.length ? routine : { ...routine, ex }
  })
  S.routines = keptRoutines
  const routineIds = new Set(keptRoutines.map(routine => routine.id))
  const week = S.week as Record<string, unknown>
  S.week = Object.fromEntries(Object.entries(week).filter(([, id]) => typeof id === 'string' && routineIds.has(id)))
  const dayPlan = S.dayPlan as Record<string, unknown>
  S.dayPlan = Object.fromEntries(Object.entries(dayPlan).filter(([, id]) =>
    id === 'rest' || (typeof id === 'string' && routineIds.has(id))))
  S.bodyweight = (S.bodyweight as unknown[]).filter(isGoodWeighIn)
  S.customEx = (S.customEx as unknown[]).filter(isGoodCustomExercise)
  S.favorites = (S.favorites as unknown[]).filter(isGoodFavorite)
}

export function normalizeState(raw: unknown, now: number): Profile {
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
  return S as Profile
}
