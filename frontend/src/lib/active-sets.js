import { plannedMode, makeRow, insertWarmupRow, removeRowAt, cascadeWeight, workSets, isWarmupRow } from './set-row.js'
import { pairAdjacent, unpairSuperset, canPair } from './supersetFlow.js'
import { uid } from './format.js'
import { catalogueOfProfile } from './catalogue.js'
import { liveActive } from './session-progress.js'

/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').SetField} SetField */

/**
 * @param {SetRow} set
 * @returns {SetRow}
 */
export function withSetId(set) {
  if (set && typeof set.id === 'string' && set.id) return set
  return { ...set, id: uid() }
}

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {{ workout: string, layout: number, entryIdx: number, entryId: string, warm: boolean, nth: number }} HoldRef */

/**
 * @param {ActiveWorkout | null | undefined} active
 * @param {number} entryIdx
 * @param {number} setIdx
 * @returns {HoldRef | null}
 */
export function holdRef(active, entryIdx, setIdx) {
  const entry = active?.entries?.[entryIdx]
  const row = entry?.sets?.[setIdx]
  if (!active || !entry || !row) return null
  const warm = isWarmupRow(row)
  const nth = entry.sets.slice(0, setIdx).filter(s => isWarmupRow(s) === warm).length
  return { workout: active.id, layout: active.layout || 0, entryIdx, entryId: entry.id, warm, nth }
}

/**
 * @param {ActiveWorkout | null | undefined} active
 * @param {HoldRef | null | undefined} ref
 * @returns {[number, number] | null}
 */
export function findHoldRow(active, ref) {
  if (!ref || !active || active.id !== ref.workout || (active.layout || 0) !== ref.layout) return null
  const entry = active.entries?.[ref.entryIdx]
  if (!entry || entry.id !== ref.entryId) return null
  let n = -1
  for (let i = 0; i < entry.sets.length; i++) {
    if (isWarmupRow(entry.sets[i]) === ref.warm && ++n === ref.nth) return [ref.entryIdx, i]
  }
  return null
}

/**
 * @param {Profile} S
 * @param {number} entryIdx
 * @param {number} setIdx
 * @param {SetField} field
 * @param {number | null | undefined} value
 */
export function updateActiveSetField(S, entryIdx, setIdx, field, value) {
  const entry = liveActive(S).entries[entryIdx]
  if (value == null) delete entry.sets[setIdx][field]
  else entry.sets[setIdx][field] = value
  if (field === 'weight') {
    entry.sets = cascadeWeight(entry.sets, setIdx, value)
  }
}

/**
 * @param {Profile} S
 * @param {number} entryIdx
 */
export function addActiveSet(S, entryIdx) {
  const entry = liveActive(S).entries[entryIdx]
  const l = entry.sets[entry.sets.length - 1] || null
  const m = plannedMode(entry, catalogueOfProfile(S))
  entry.sets.push(withSetId(makeRow(m, entry.target || {}, { prev: l })))
}

/**
 * @param {Profile} S
 * @param {number} entryIdx
 * @param {number | null} [setIdx=null]
 * @returns {boolean}
 */
export function removeActiveSet(S, entryIdx, setIdx = null) {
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

/**
 * @param {Profile} S
 * @param {number} entryIdx
 */
export function addActiveWarmup(S, entryIdx) {
  const entry = liveActive(S).entries[entryIdx]
  const m = plannedMode(entry, catalogueOfProfile(S))
  entry.sets = insertWarmupRow(entry.sets, m, entry.target || {}).map(withSetId)
}

/**
 * @param {Profile} S
 * @param {number} firstIdx
 * @param {number} secondIdx
 * @returns {boolean}
 */
export function pairActiveSuperset(S, firstIdx, secondIdx) {
  const A = liveActive(S)
  if (!canPair(A.entries, firstIdx, secondIdx)) return false
  A.entries = pairAdjacent(A.entries, firstIdx, secondIdx)
  return true
}

/**
 * @param {Profile} S
 * @param {number} entryIdx
 */
export function unpairActiveSuperset(S, entryIdx) {
  const A = liveActive(S)
  A.entries = unpairSuperset(A.entries, entryIdx)
}
