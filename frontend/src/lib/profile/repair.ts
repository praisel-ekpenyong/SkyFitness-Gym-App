import { readEffort } from '../effort-scales.ts'
import { uid } from '../format.ts'
import { amountText, SET_WEIGHT_CEILING } from '../read-number.ts'
import { isRecord } from './plain.ts'
import type { ActiveWorkout, Entry, SetRow, Workout } from '../types.ts'

export function mapChanged<T>(rows: T[], fn: (row: T) => T): T[] {
  const out = rows.map(fn)
  return out.some((row, i) => row !== rows[i]) ? out : rows
}

export function withUniqueIds<T>(rows: T[], idOf: (row: T) => unknown, withId: (row: T, id: string) => T): T[] {
  const seen = new Set<unknown>()
  return mapChanged(rows, row => {
    const id = idOf(row)
    if (id == null) return row
    if (seen.has(id)) return withId(row, uid())
    seen.add(id)
    return row
  })
}

function amountIn(value: unknown, ceiling?: number): number | null {
  if (typeof value !== 'number' && typeof value !== 'string') return null
  const text = String(value).trim()
  const n = Number(typeof value === 'string' ? amountText(text, ceiling) : text)
  return text && Number.isFinite(n) && n >= 0 ? n : null
}

const SET_VALUES: Array<[key: 'weight' | 'r' | 'rir' | 'rpe', read: (stored: unknown) => number | null]> = [
  ['weight', stored => amountIn(stored, SET_WEIGHT_CEILING)],
  ['r', stored => amountIn(stored)],
  ['rir', stored => readEffort(stored, 'rir')],
  ['rpe', stored => readEffort(stored, 'rpe')],
]

function repairSet(set: SetRow): SetRow {
  let out = set
  for (const [key, read] of SET_VALUES) {
    const stored = set[key]
    if (stored == null) continue
    const value = read(stored)
    if (value === stored) continue
    if (out === set) out = { ...set }
    if (value === null) delete out[key]
    else out[key] = value
  }
  return out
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
