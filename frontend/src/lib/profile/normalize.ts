import { assertClock } from '../dates.ts'
import { cleanProfileFields } from './fields.ts'
import { DEF } from './def.ts'
import { admit } from './admit.ts'
import { isRecord, cloneProfile } from './plain.ts'
import { repairWorkouts } from './repair.ts'
import type { Profile, Workout, ActiveWorkout, Entry, Routine, Target, CustomExercise, WeighIn } from '../types.ts'

export function freshProfile(): Profile {
  return cloneProfile(DEF)
}

const nonEmptyString = (value: unknown): boolean => typeof value === 'string' && value.length > 0

const hasId = (value: unknown): boolean => nonEmptyString(value) || (typeof value === 'number' && Number.isFinite(value))

const isGoodWeighIn = (row: unknown): row is WeighIn =>
  isRecord(row) && typeof row.date === 'string' && typeof row.weight === 'number' &&
  Number.isFinite(row.weight) && row.weight > 0

const isGoodCustomExercise = (row: unknown): row is CustomExercise => isRecord(row) && hasId(row.id) && nonEmptyString(row.name)

const isGoodFavorite = (id: unknown): id is string => typeof id === 'string'

const isActiveWorkout = (a: unknown): a is ActiveWorkout => isRecord(a) && Array.isArray(a.entries)
const isGoodWorkoutEntry = (e: unknown): e is Entry => isRecord(e) && nonEmptyString(e.id) && Array.isArray(e.sets)
const isGoodWorkout = (w: unknown): w is Workout => isRecord(w) && Array.isArray(w.entries)
const isGoodRoutineEx = (e: unknown): e is Target => isRecord(e) && nonEmptyString(e.id)
const isGoodRoutine = (r: unknown): r is Routine => isRecord(r) && nonEmptyString(r.id) && Array.isArray(r.ex)

const isWeekday = (day: string): boolean => /^[0-6]$/.test(day)

const isText = (value: unknown): boolean => typeof value === 'string'
const isFlag = (value: unknown): boolean => typeof value === 'boolean'
const isAmount = (value: unknown): boolean => (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value))

type FieldRules<T> = Partial<Record<keyof T, (value: unknown) => boolean>>

const ROUTINE_FIELDS: FieldRules<Routine> = { name: isText, icon: isText, prog: isText }
const TARGET_FIELDS: FieldRules<Target> = {
  name: isText, group: isText, prog: isText, mode: isText, notes: isText, side: isFlag, bodyweight: isFlag,
  sets: isAmount, reps: isAmount, repsMin: isAmount, repsMax: isAmount, weight: isAmount,
  sec: isAmount, min: isAmount, speed: isAmount, inc: isAmount, rest: isAmount,
}
const CUSTOM_EXERCISE_FIELDS: FieldRules<CustomExercise> = {
  bodyPart: isText, tg: isText, desc: isText, eq: isText,
  sm: value => isText(value) || (Array.isArray(value) && value.every(isText)),
}

function cleanFields<T extends object>(row: T, rules: FieldRules<T>): T {
  const checks = new Map<string, (value: unknown) => boolean>(Object.entries(rules))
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
  const ex = routine.ex.filter(isGoodRoutineEx).map(e => cleanFields(e, TARGET_FIELDS))
  const same = ex.length === routine.ex.length && ex.every((e, i) => e === routine.ex[i])
  return cleanFields(same ? routine : { ...routine, ex }, ROUTINE_FIELDS)
}

function keepGoodEntries<T extends Workout | ActiveWorkout>(workout: T): T {
  const entries = workout.entries.filter(isGoodWorkoutEntry)
  return entries.length === workout.entries.length ? workout : { ...workout, entries }
}

function cleanActive(active: unknown): ActiveWorkout | null {
  if (!isActiveWorkout(active)) return null
  const kept = keepGoodEntries(active)
  if (kept === active) return repairWorkouts([active])[0]
  const cur = Number.isInteger(active.cur) ? active.cur : 0
  const before = active.entries.slice(0, cur).filter(isGoodWorkoutEntry).length
  return repairWorkouts([{ ...kept, cur: Math.max(0, Math.min(before, kept.entries.length - 1)) }])[0]
}

function dropMalformedRows(S: Profile): void {
  S.workouts = repairWorkouts(S.workouts.filter(isGoodWorkout).map(keepGoodEntries))
  S.routines = S.routines.filter(isGoodRoutine).map(cleanRoutine)
  const routineIds = new Set(S.routines.map(routine => routine.id))
  S.week = Object.fromEntries(Object.entries(S.week).filter(([day, id]) =>
    isWeekday(day) && typeof id === 'string' && routineIds.has(id)))
  S.dayPlan = Object.fromEntries(Object.entries(S.dayPlan).filter(([, id]) =>
    id === 'rest' || (typeof id === 'string' && routineIds.has(id))))
  S.bodyweight = S.bodyweight.filter(isGoodWeighIn)
  S.customEx = S.customEx.filter(isGoodCustomExercise).map(row => cleanFields(row, CUSTOM_EXERCISE_FIELDS))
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
  S.reminder = isRecord(S.reminder) ? { ...S.reminder } : cloneProfile(DEF.reminder)
  Object.assign(S, cleanProfileFields(S, now))
  S.active = cleanActive(S.active)
  return S
}
