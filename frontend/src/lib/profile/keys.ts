import { isRecord } from './plain.ts'
import { rememberByIdentity } from './remember.ts'

function rename(row: unknown, from: string, to: string): unknown {
  if (!isRecord(row) || !(from in row)) return row
  const out = { ...row, [to]: row[from] }
  delete out[from]
  return out
}

function mapField(row: unknown, key: string, fn: (value: unknown) => unknown): unknown {
  if (!isRecord(row) || !(key in row)) return row
  const value = row[key]
  const next = fn(value)
  return next === value ? row : { ...row, [key]: next }
}

function mapRows(rows: unknown, fn: (row: unknown) => unknown): unknown {
  if (!Array.isArray(rows)) return rows
  let changed = false
  const out = rows.map(row => {
    const next = fn(row)
    if (next !== row) changed = true
    return next
  })
  return changed ? out : rows
}

function forwardExercise(ex: unknown) {
  return rename(rename(ex, 'n', 'name'), 'bp', 'bodyPart')
}

function forwardTarget(target: unknown) {
  return rename(rename(target, 'n', 'name'), 'sg', 'group')
}

function forwardSet(set: unknown) {
  return rename(set, 'w', 'weight')
}

function forwardEntry(entry: unknown) {
  let out = rename(rename(entry, 'n', 'name'), 'sg', 'group')
  out = mapField(out, 'target', forwardTarget)
  out = mapField(out, 'muscleSnapshot', forwardExercise)
  out = mapField(out, 'exercise', forwardExercise)
  return mapField(out, 'sets', sets => mapRows(sets, forwardSet))
}

function forwardWorkout(workout: unknown) {
  const out = rename(workout, 'd', 'date')
  return mapField(out, 'entries', entries => mapRows(entries, forwardEntry))
}

function forwardWeighIn(weighIn: unknown) {
  return rename(rename(weighIn, 'd', 'date'), 'w', 'weight')
}

function forwardRoutine(routine: unknown) {
  return mapField(routine, 'ex', ex => mapRows(ex, forwardTarget))
}

export function toInMemoryProfile(S: unknown): unknown {
  if (!isRecord(S)) return S
  let out = mapField(S, 'bodyweight', rows => mapRows(rows, forwardWeighIn))
  out = mapField(out, 'routines', toInMemoryRoutines)
  out = mapField(out, 'workouts', rows => mapRows(rows, forwardWorkout))
  out = mapField(out, 'active', forwardWorkout)
  return mapField(out, 'customEx', toInMemoryExercises)
}

function toInMemoryRoutines<T>(rows: T): T {
  return mapRows(rows, forwardRoutine) as T
}

function toInMemoryExercises<T>(rows: T): T {
  return mapRows(rows, forwardExercise) as T
}

function storedExercise(ex: unknown) {
  return rename(rename(ex, 'name', 'n'), 'bodyPart', 'bp')
}

function storedTarget(target: unknown) {
  return rename(rename(target, 'name', 'n'), 'group', 'sg')
}

function storedSet(set: unknown) {
  return rename(set, 'weight', 'w')
}

function storedEntry(entry: unknown) {
  let out = rename(rename(entry, 'name', 'n'), 'group', 'sg')
  out = mapField(out, 'target', storedTarget)
  out = mapField(out, 'muscleSnapshot', storedExercise)
  out = mapField(out, 'exercise', storedExercise)
  return mapField(out, 'sets', sets => mapRows(sets, storedSet))
}

function storedWorkout(workout: unknown) {
  const out = rename(workout, 'date', 'd')
  return mapField(out, 'entries', entries => mapRows(entries, storedEntry))
}

const storedLoggedWorkout = rememberByIdentity(storedWorkout)

const storedWorkouts = rememberByIdentity(rows => mapRows(rows, storedLoggedWorkout))

function storedWeighIn(weighIn: unknown) {
  return rename(rename(weighIn, 'date', 'd'), 'weight', 'w')
}

const storedLoggedWeighIn = rememberByIdentity(storedWeighIn)

const storedWeighIns = rememberByIdentity(rows => mapRows(rows, storedLoggedWeighIn))

function storedRoutine(routine: unknown) {
  return mapField(routine, 'ex', ex => mapRows(ex, storedTarget))
}

export function toStoredProfile<T>(S: T): T {
  if (!isRecord(S)) return S
  let out = mapField(S, 'bodyweight', storedWeighIns)
  out = mapField(out, 'routines', toStoredRoutines)
  out = mapField(out, 'workouts', storedWorkouts)
  out = mapField(out, 'active', storedWorkout)
  return mapField(out, 'customEx', toStoredExercises) as T
}

export function toStoredRoutines<T>(rows: T): T {
  return mapRows(rows, storedRoutine) as T
}

export function toStoredExercises<T>(rows: T): T {
  return mapRows(rows, storedExercise) as T
}
