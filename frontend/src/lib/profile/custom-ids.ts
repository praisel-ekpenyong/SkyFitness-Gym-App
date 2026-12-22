import { EXDB } from '../exercises-data.js'
import { uid } from '../format.ts'
import { isRecord } from './plain.ts'

const BUILT_IN_IDS = new Set(EXDB.map(ex => ex.id))

const mapArray = (value: unknown, fn: (item: unknown) => unknown): unknown => (Array.isArray(value) ? value.map(fn) : value)

const keyOf = (id: unknown): string | null => (typeof id === 'string' || typeof id === 'number' ? String(id) : null)

export function renameClashingCustomIds(S: Record<string, unknown>): Record<string, unknown> {
  const renamed: Map<string, string> = new Map()
  const customEx = mapArray(S.customEx, ex => {
    if (!isRecord(ex)) return ex
    const key = keyOf(ex.id)
    if (key === null || !BUILT_IN_IDS.has(key)) return ex
    const id = renamed.get(key) ?? 'c' + uid()
    renamed.set(key, id)
    return { ...ex, id }
  })
  if (!renamed.size) return S

  const idFor = (id: unknown) => renamed.get(keyOf(id) ?? '') ?? id
  const withNewId = (row: unknown) => (isRecord(row) && idFor(row.id) !== row.id ? { ...row, id: idFor(row.id) } : row)
  const withNewEntryIds = (entry: unknown) => {
    if (!isRecord(entry)) return entry
    const next: Record<string, unknown> = { ...entry, id: idFor(entry.id) }
    if (entry.target) next.target = withNewId(entry.target)
    if (entry.exercise) next.exercise = withNewId(entry.exercise)
    return next
  }
  const withNewWorkoutIds = (workout: unknown) => {
    if (!isRecord(workout)) return workout
    const next: Record<string, unknown> = { ...workout }
    if (Array.isArray(workout.entries)) next.entries = workout.entries.map(withNewEntryIds)
    if (Array.isArray(workout.prs)) next.prs = workout.prs.map(idFor)
    return next
  }

  return {
    ...S,
    customEx,
    favorites: mapArray(S.favorites, idFor),
    routines: mapArray(S.routines, r => (isRecord(r) && Array.isArray(r.ex) ? { ...r, ex: r.ex.map(withNewId) } : r)),
    active: withNewWorkoutIds(S.active),
    workouts: mapArray(S.workouts, withNewWorkoutIds),
  }
}
