import { isRecord } from './plain.ts'
import { mapChanged } from './repair.ts'

export function exerciseIdText(id: unknown): string | null {
  if (typeof id === 'number') return Number.isFinite(id) ? String(id) : null
  return typeof id === 'string' && id ? id : null
}

export const mapArray = (value: unknown, fn: (item: unknown) => unknown): unknown => (Array.isArray(value) ? mapChanged(value, fn) : value)

function withChanges(row: Record<string, unknown>, changes: Record<string, unknown>): Record<string, unknown> {
  const changed = Object.entries(changes).filter(([key, value]) => value !== row[key])
  return changed.length ? { ...row, ...Object.fromEntries(changed) } : row
}

const inField = (row: unknown, key: string, fn: (item: unknown) => unknown): unknown =>
  (isRecord(row) ? withChanges(row, { [key]: mapArray(row[key], fn) }) : row)

export function mapExerciseIds(S: Record<string, unknown>, idFor: (id: unknown) => unknown): Record<string, unknown> {
  const withNewId = (row: unknown) => (isRecord(row) ? withChanges(row, { id: idFor(row.id) }) : row)
  const withNewEntryIds = (entry: unknown) =>
    (isRecord(entry) ? withChanges(entry, { id: idFor(entry.id), target: withNewId(entry.target), exercise: withNewId(entry.exercise) }) : entry)
  const withNewWorkoutIds = (workout: unknown) => inField(inField(workout, 'entries', withNewEntryIds), 'prs', idFor)

  return withChanges(S, {
    customEx: mapArray(S.customEx, withNewId),
    favorites: mapArray(S.favorites, idFor),
    routines: mapArray(S.routines, routine => inField(routine, 'ex', withNewId)),
    active: withNewWorkoutIds(S.active),
    workouts: mapArray(S.workouts, withNewWorkoutIds),
  })
}

export const textExerciseIds = (S: Record<string, unknown>): Record<string, unknown> =>
  mapExerciseIds(S, id => (typeof id === 'number' ? exerciseIdText(id) ?? id : id))

const idIn = (row: unknown): unknown => (isRecord(row) ? row.id : undefined)

function recoverEntryId(entry: unknown): unknown {
  if (!isRecord(entry) || exerciseIdText(entry.id) !== null) return entry
  const id = [idIn(entry.exercise), idIn(entry.target)].find(found => exerciseIdText(found) !== null)
  return id === undefined ? entry : { ...entry, id }
}

export function recoverEntryIds(S: Record<string, unknown>): Record<string, unknown> {
  const inWorkout = (workout: unknown) => inField(workout, 'entries', recoverEntryId)
  return withChanges(S, { active: inWorkout(S.active), workouts: mapArray(S.workouts, inWorkout) })
}
