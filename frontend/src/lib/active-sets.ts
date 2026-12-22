import { plannedMode, makeRow, insertWarmupRow, removeRowAt, cascadeWeight, workSets, isWarmupRow } from './set-row.ts'
import { pairAdjacent, unpairSuperset, canPair } from './supersetFlow.ts'
import { uid } from './format.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { liveActive } from './session-progress.ts'
import type { SetRow, SetField, Profile, ActiveWorkout } from './types.ts'

export function withSetId(set: SetRow): SetRow {
  if (set && typeof set.id === 'string' && set.id) return set
  return { ...set, id: uid() }
}

export interface HoldRef { workout: string, layout: number, entryIdx: number, entryId: string, warm: boolean, nth: number }

export function holdRef(active: ActiveWorkout | null | undefined, entryIdx: number, setIdx: number): HoldRef | null {
  const entry = active?.entries?.[entryIdx]
  const row = entry?.sets?.[setIdx]
  if (!active || !entry || !row) return null
  const warm = isWarmupRow(row)
  const nth = entry.sets.slice(0, setIdx).filter(s => isWarmupRow(s) === warm).length
  return { workout: active.id, layout: active.layout || 0, entryIdx, entryId: entry.id, warm, nth }
}

export function findHoldRow(active: ActiveWorkout | null | undefined, ref: HoldRef | null | undefined): [number, number] | null {
  if (!ref || !active || active.id !== ref.workout || (active.layout || 0) !== ref.layout) return null
  const entry = active.entries?.[ref.entryIdx]
  if (!entry || entry.id !== ref.entryId) return null
  let n = -1
  for (let i = 0; i < entry.sets.length; i++) {
    if (isWarmupRow(entry.sets[i]) === ref.warm && ++n === ref.nth) return [ref.entryIdx, i]
  }
  return null
}

export function updateActiveSetField(S: Profile, entryIdx: number, setIdx: number, field: SetField, value: number | null | undefined) {
  const entry = liveActive(S).entries[entryIdx]
  if (value == null) delete entry.sets[setIdx][field]
  else entry.sets[setIdx][field] = value
  if (field === 'weight') {
    entry.sets = cascadeWeight(entry.sets, setIdx, value)
  }
}

export function addActiveSet(S: Profile, entryIdx: number) {
  const entry = liveActive(S).entries[entryIdx]
  const l = entry.sets[entry.sets.length - 1] || null
  const m = plannedMode(entry, catalogueOfProfile(S))
  entry.sets.push(withSetId(makeRow(m, entry.target || {}, { prev: l })))
}

export function removeActiveSet(S: Profile, entryIdx: number, setIdx: number | null = null): boolean {
  const entry = liveActive(S).entries[entryIdx]
  if (entry.sets.length <= 1) return false
  if (setIdx == null) {
    entry.sets.pop()
  } else {
    entry.sets = removeRowAt(entry.sets, setIdx)
  }
  if (typeof entry.hw === 'number') entry.hw = Math.min(entry.hw, workSets(entry).length)
  return true
}

export function addActiveWarmup(S: Profile, entryIdx: number) {
  const entry = liveActive(S).entries[entryIdx]
  const m = plannedMode(entry, catalogueOfProfile(S))
  entry.sets = insertWarmupRow(entry.sets, m, entry.target || {}).map(withSetId)
}

export function pairActiveSuperset(S: Profile, firstIdx: number, secondIdx: number): boolean {
  const A = liveActive(S)
  if (!canPair(A.entries, firstIdx, secondIdx)) return false
  A.entries = pairAdjacent(A.entries, firstIdx, secondIdx)
  return true
}

export function unpairActiveSuperset(S: Profile, entryIdx: number) {
  const A = liveActive(S)
  A.entries = unpairSuperset(A.entries, entryIdx)
}
