import { assertClock } from '../dates.ts'
import { cleanProfileFields, cleanReminder } from './fields.ts'
import { DEF } from './def.ts'
import { isDayOverride, isWeekEntry } from '../schedule.ts'
import { uid } from '../format.ts'
import { admit } from './admit.ts'
import { isRecord, isFlag, cloneProfile } from './plain.ts'
import { mapChanged, repairTarget, repairWorkouts, withUniqueIds, TARGET_KINDS } from './repair.ts'
import type { Profile, Workout, ActiveWorkout, Entry, Routine, Target, CustomExercise, WeighIn } from '../types.ts'

export function freshProfile(): Profile {
  return cloneProfile(DEF)
}

const nonEmptyString = (value: unknown): boolean => typeof value === 'string' && value.length > 0

export const isGoodWeighIn = (row: unknown): row is WeighIn =>
  isRecord(row) && typeof row.date === 'string' && typeof row.weight === 'number' &&
  Number.isFinite(row.weight) && row.weight > 0

const isGoodCustomExercise = (row: unknown): row is CustomExercise => isRecord(row) && nonEmptyString(row.id) && nonEmptyString(row.name)

const isGoodFavorite = (id: unknown): id is string => typeof id === 'string'

const isActiveWorkout = (a: unknown): a is ActiveWorkout => isRecord(a) && Array.isArray(a.entries)
export const isExerciseId = (id: unknown): id is string => nonEmptyString(id)
export const isGoodWorkoutEntry = (e: unknown): e is Entry => isRecord(e) && isExerciseId(e.id) && Array.isArray(e.sets)
export const isGoodWorkout = (w: unknown): w is Workout => isRecord(w) && Array.isArray(w.entries)
const isGoodRoutineEx = (e: unknown): e is Target => isRecord(e) && nonEmptyString(e.id)
const isGoodRoutine = (r: unknown): r is Routine => isRecord(r) && nonEmptyString(r.id) && Array.isArray(r.ex)

const isText = (value: unknown): boolean => typeof value === 'string'
const isAmount = (value: unknown): boolean => (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value))

type Check = (value: unknown) => boolean
type FieldRules<T> = Record<keyof T, Check>

const kept: Check = () => true
const CHECKS = { kept, text: isText, flag: isFlag, amount: isAmount }

const ROUTINE_FIELDS: FieldRules<Routine> = { id: kept, ex: kept, name: isText, icon: isText, prog: isText }
const TARGET_FIELDS: Record<string, Check> = Object.fromEntries(Object.entries(TARGET_KINDS).map(([key, kind]) => [key, CHECKS[kind]]))
const CUSTOM_EXERCISE_FIELDS: FieldRules<CustomExercise> = {
  id: kept, name: kept, custom: kept, mg: kept, st: kept, img: kept, gif: kept, missing: kept,
  muscleGroups: kept, muscles: kept, targetMuscles: kept,
  bodyPart: isText, tg: isText, desc: isText, eq: isText,
  sm: value => isText(value) || (Array.isArray(value) && value.every(isText)),
}

function cleanFields<T extends object>(row: T, rules: Record<string, Check>): T {
  const checks = new Map<string, Check>(Object.entries(rules))
  const bad = Object.entries(row).filter(([key, value]) => value != null && checks.get(key)?.(value) === false)
  if (!bad.length) return row
  const out = { ...row }
  for (const [key, value] of bad) {
    if (key === 'sm' && Array.isArray(value)) Reflect.set(out, key, value.filter(isText))
    else Reflect.deleteProperty(out, key)
  }
  return out
}

function cleanRoutine(routine: Routine): Routine {
  const good = routine.ex.filter(isGoodRoutineEx)
  const rows = good.length === routine.ex.length ? routine.ex : good
  const ex = withUniqueIds(mapChanged(rows, e => cleanFields(repairTarget(e), TARGET_FIELDS)), e => e.rowId, (e, rowId) => ({ ...e, rowId }))
  return cleanFields(ex === routine.ex ? routine : { ...routine, ex }, ROUTINE_FIELDS)
}

export const isCleanRoutine = (row: unknown): boolean => isGoodRoutine(row) && cleanRoutine(row) === row

export const isCleanCustomExercise = (row: unknown): boolean =>
  isGoodCustomExercise(row) && cleanFields(row, CUSTOM_EXERCISE_FIELDS) === row

function fillCustomExercise(row: CustomExercise): CustomExercise {
  if (row.bodyPart != null && row.eq != null) return row
  return { ...row, bodyPart: row.bodyPart ?? '', eq: row.eq ?? 'custom' }
}

function keepGoodEntries(workout: Workout): Workout {
  const entries = workout.entries.filter(isGoodWorkoutEntry)
  return entries.length === workout.entries.length ? workout : { ...workout, entries }
}

function dropActiveEntries(active: ActiveWorkout): ActiveWorkout {
  const entries = active.entries.filter(isGoodWorkoutEntry)
  if (entries.length === active.entries.length) return active
  const cur = Number.isInteger(active.cur) ? Math.max(0, active.cur) : 0
  const before = active.entries.slice(0, cur).filter(isGoodWorkoutEntry).length
  return { ...active, entries, cur: Math.max(0, Math.min(before, entries.length - 1)) }
}

function cleanActive(active: unknown, finished: Workout[]): ActiveWorkout | null {
  if (!isActiveWorkout(active)) return null
  const [clean] = repairWorkouts([dropActiveEntries(active)])
  return finished.some(workout => workout.id === clean.id) ? { ...clean, id: uid() } : clean
}

function dropMalformedRows(S: Profile): void {
  S.workouts = repairWorkouts(S.workouts.filter(isGoodWorkout).map(keepGoodEntries))
  S.routines = S.routines.filter(isGoodRoutine).map(cleanRoutine)
  const routineIds = new Set(S.routines.map(routine => routine.id))
  S.week = Object.fromEntries(Object.entries(S.week).filter(([day, id]) => isWeekEntry(day, id, routineIds)))
  S.dayPlan = Object.fromEntries(Object.entries(S.dayPlan).filter(([, id]) => isDayOverride(id, routineIds)))
  S.bodyweight = S.bodyweight.filter(isGoodWeighIn)
  S.customEx = S.customEx.filter(isGoodCustomExercise).map(row => fillCustomExercise(cleanFields(row, CUSTOM_EXERCISE_FIELDS)))
  S.favorites = S.favorites.filter(isGoodFavorite)
}

export function admitRows(raw: Record<string, unknown>): Profile {
  const S = admit(raw)
  if (!Array.isArray(S.workouts)) S.workouts = []
  if (!Array.isArray(S.routines)) S.routines = []
  if (!Array.isArray(S.bodyweight)) S.bodyweight = []
  if (!Array.isArray(S.customEx)) S.customEx = []
  if (!Array.isArray(S.favorites)) S.favorites = []
  S.week = isRecord(S.week) ? { ...S.week } : {}
  S.dayPlan = isRecord(S.dayPlan) ? { ...S.dayPlan } : {}
  dropMalformedRows(S)
  return S
}

export function normalizeState(raw: unknown, now: number): Profile {
  assertClock(now)
  if (!isRecord(raw)) return freshProfile()
  const S = admitRows(raw)
  S.reminder = cleanReminder(S.reminder)
  Object.assign(S, cleanProfileFields(S, now))
  S.active = cleanActive(S.active, S.workouts)
  return S
}
