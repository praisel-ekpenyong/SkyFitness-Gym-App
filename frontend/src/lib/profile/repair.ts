import { readEffort } from '../effort-scales.ts'
import { uid } from '../format.ts'
import { isRecord } from './plain.ts'
import type { ActiveWorkout, Entry, SetRow, Workout } from '../types.ts'

function mapChanged<T>(rows: T[], fn: (row: T) => T): T[] {
  const out = rows.map(fn)
  return out.some((row, i) => row !== rows[i]) ? out : rows
}

function withUniqueIds<T>(rows: T[], idOf: (row: T) => unknown, withId: (row: T, id: string) => T): T[] {
  const seen = new Set<unknown>()
  return mapChanged(rows, row => {
    const id = idOf(row)
    if (id == null) return row
    if (seen.has(id)) return withId(row, uid())
    seen.add(id)
    return row
  })
}

const isLoggedAmount = (value: unknown): boolean =>
  (typeof value === 'number' || typeof value === 'string') && Number.isFinite(Number(value)) && Number(value) >= 0

function repairSet(set: SetRow): SetRow {
  const out = { ...set }
  for (const key of ['weight', 'r'] as const) {
    if (set[key] != null && !isLoggedAmount(set[key])) delete out[key]
  }
  for (const key of ['rir', 'rpe'] as const) {
    if (set[key] == null) continue
    const rating = readEffort(set[key], key)
    if (rating === null) delete out[key]
    else out[key] = rating
  }
  const same = (['weight', 'r', 'rir', 'rpe'] as const).every(key => out[key] === set[key])
  return same ? set : out
}

function repairEntry(entry: Entry): Entry {
  const rows = entry.sets.every(isRecord) ? entry.sets : entry.sets.filter(isRecord)
  const sets = withUniqueIds(mapChanged(rows, repairSet), set => set.id, (set, id) => ({ ...set, id }))
  return sets === entry.sets ? entry : { ...entry, sets }
}

function repairEntries<T extends Workout | ActiveWorkout>(workout: T): T {
  const entries = withUniqueIds(
    mapChanged(workout.entries, repairEntry),
    entry => entry.target?.rowId,
    (entry, rowId) => ({ ...entry, target: { ...entry.target, rowId } }),
  )
  return entries === workout.entries ? workout : { ...workout, entries }
}

export function repairWorkouts<T extends Workout | ActiveWorkout>(workouts: T[]): T[] {
  return withUniqueIds(mapChanged(workouts, repairEntries), workout => workout.id, (workout, id) => ({ ...workout, id }))
}
