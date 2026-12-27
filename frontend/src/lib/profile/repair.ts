import { readEffort } from '../effort-scales.ts'
import { uid } from '../format.ts'
import { readAmount, SET_WEIGHT_CEILING } from '../read-number.ts'
import { isRecord } from './plain.ts'
import type { ActiveWorkout, Entry, SetRow, Target, Workout } from '../types.ts'

export function mapChanged<T>(rows: T[], fn: (row: T) => T): T[] {
  const out = rows.map(fn)
  return out.some((row, i) => row !== rows[i]) ? out : rows
}

export function withUniqueIds<T>(rows: T[], idOf: (row: T) => unknown, withId: (row: T, id: string) => T): T[] {
  const taken = new Set(rows.map(idOf))
  const seen = new Set<unknown>()
  const freshId = () => {
    let id = uid()
    while (taken.has(id)) id = uid()
    return id
  }
  return mapChanged(rows, row => {
    const id = idOf(row)
    if (id == null) return row
    if (seen.has(id)) return withId(row, freshId())
    seen.add(id)
    return row
  })
}

function amountIn(value: unknown, ceiling?: number): number | null {
  const n = typeof value === 'string' ? readAmount(value, ceiling) : value
  return typeof n === 'number' && Number.isFinite(n) && n >= 0 ? n : null
}

type Read = (stored: unknown) => unknown

const kept: Read = stored => stored
const amount: Read = stored => amountIn(stored)

const SET_RULES: Record<keyof SetRow, Read> = {
  id: kept, done: kept, phase: kept, unit: kept, mode: kept,
  weight: stored => amountIn(stored, SET_WEIGHT_CEILING),
  r: amount, sec: amount, min: amount, speed: amount,
  rir: stored => readEffort(stored, 'rir'),
  rpe: stored => readEffort(stored, 'rpe'),
}

function repairSet(set: SetRow): SetRow {
  let out = set
  for (const [key, read] of Object.entries(SET_RULES)) {
    const stored: unknown = Reflect.get(set, key)
    if (stored == null) continue
    const value = read(stored)
    if (value === stored) continue
    if (out === set) out = { ...set }
    if (value === null) Reflect.deleteProperty(out, key)
    else Reflect.set(out, key, value)
  }
  return out
}

export const isCleanSet = (set: SetRow): boolean => repairSet(set) === set

export const TARGET_KINDS: Record<keyof Target, 'kept' | 'text' | 'flag' | 'amount'> = {
  id: 'kept', rowId: 'kept',
  name: 'text', group: 'text', prog: 'text', mode: 'text', notes: 'text',
  side: 'flag', bodyweight: 'flag',
  sets: 'amount', reps: 'amount', repsMin: 'amount', repsMax: 'amount', weight: 'amount', switchedFrom: 'amount',
  sec: 'amount', min: 'amount', speed: 'amount', inc: 'amount', rest: 'amount',
}

export function repairTarget<T extends Partial<Target>>(target: T): T {
  let out = target
  for (const [key, kind] of Object.entries(TARGET_KINDS)) {
    if (kind !== 'amount') continue
    const stored: unknown = Reflect.get(target, key)
    if (stored == null) continue
    const value = amountIn(stored, key === 'weight' ? SET_WEIGHT_CEILING : undefined)
    if (value === stored) continue
    if (out === target) out = { ...target }
    if (value === null) Reflect.deleteProperty(out, key)
    else Reflect.set(out, key, value)
  }
  return out
}

function withTextName<T extends { name?: string }>(named: T): T {
  if (named.name == null || typeof named.name === 'string') return named
  const out = { ...named }
  Reflect.deleteProperty(out, 'name')
  return out
}

const NAMED_IN_ENTRY = ['muscleSnapshot', 'exercise', 'target'] as const

function repairNames(entry: Entry): Entry {
  let out = withTextName(entry)
  for (const key of NAMED_IN_ENTRY) {
    const stored = entry[key]
    if (!isRecord(stored)) continue
    const named = withTextName<{ name?: string }>(stored)
    if (named !== stored) out = { ...out, [key]: named }
  }
  return out
}

function repairEntry(stored: Entry): Entry {
  const entry = repairNames(stored)
  const rows = entry.sets.every(isRecord) ? entry.sets : entry.sets.filter(isRecord)
  const sets = withUniqueIds(mapChanged(rows, repairSet), set => set.id, (set, id) => ({ ...set, id }))
  const target = isRecord(entry.target) ? repairTarget(entry.target) : entry.target
  return sets === entry.sets && target === entry.target ? entry : { ...entry, sets, target }
}

function repairEntries<T extends Workout | ActiveWorkout>(workout: T): T {
  const entries = withUniqueIds(
    mapChanged(workout.entries, repairEntry),
    entry => entry.target?.rowId,
    (entry, rowId) => ({ ...entry, target: { ...entry.target, rowId } }),
  )
  return entries === workout.entries ? workout : { ...workout, entries }
}

const withWorkoutId = <T extends Workout | ActiveWorkout>(workout: T): T =>
  (workout.id == null ? { ...workout, id: uid() } : workout)

export function repairWorkouts<T extends Workout | ActiveWorkout>(workouts: T[]): T[] {
  return withUniqueIds(mapChanged(workouts, workout => withWorkoutId(repairEntries(workout))), workout => workout.id, (workout, id) => ({ ...workout, id }))
}
