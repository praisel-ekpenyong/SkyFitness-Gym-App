import { uid } from '../format.ts'
import { sanitizeUnit } from '../units.ts'
import { DEF } from './def.ts'
import { isRecord, cloneProfile } from './plain.ts'
import { sortWorkouts } from './workouts.ts'
import { renameClashingCustomIds } from './custom-ids.ts'
import { recoverEntryIds, textExerciseIds } from './exercise-ids.ts'
import { toInMemoryProfile } from './keys.ts'
import { NewerProfileError, SCHEMA_VERSION, schemaVersionOf, upgrade } from './upgrades.ts'
import type { Profile } from '../types.ts'

function fillDefaults(stored: Record<string, unknown>, defaults: Record<string, unknown>): Record<string, unknown> {
  let out: Record<string, unknown> = stored
  for (const [key, def] of Object.entries(defaults)) {
    const value = stored[key]
    let next = value
    if (value === undefined) next = cloneProfile(def)
    else if (isRecord(def) && isRecord(value)) next = fillDefaults(value, def)
    if (next === value) continue
    if (out === stored) out = { ...stored }
    out[key] = next
  }
  return out
}

function hasKey(row: unknown, key: string): boolean {
  return !!(isRecord(row) && typeof row[key] === 'string' && row[key])
}

function stampRows(rows: unknown, key: string): unknown {
  if (!Array.isArray(rows) || rows.every(row => hasKey(row, key))) return rows
  return rows.map(row => (hasKey(row, key) || !isRecord(row)) ? row : { ...row, [key]: uid() })
}

function stampProfileRows(S: Record<string, unknown>): Record<string, unknown> {
  const active = isRecord(S.active) ? S.active : null
  const entries = active?.entries
  if (Array.isArray(entries)) {
    for (const entry of entries) {
      if (!isRecord(entry)) continue
      const sets = stampRows(entry.sets, 'id')
      if (sets !== entry.sets) entry.sets = sets
    }
  }
  if (Array.isArray(S.routines)) {
    for (const routine of S.routines) {
      if (!isRecord(routine)) continue
      const ex = stampRows(routine.ex, 'rowId')
      if (ex !== routine.ex) routine.ex = ex
    }
  }
  return S
}

export function admit(raw: Record<string, unknown>): Profile
export function admit(raw: unknown): unknown {
  if (!isRecord(raw)) throw new Error('admit expects a Profile record')
  const from = schemaVersionOf(raw)
  if (from > SCHEMA_VERSION) throw new NewerProfileError(raw.schemaVersion)
  const upgraded = upgrade(raw, from)
  const filled = fillDefaults(upgraded, DEF)
  const renamed = renameClashingCustomIds(recoverEntryIds(filled))
  const inMemory = toInMemoryProfile(textExerciseIds(renamed)) as Record<string, unknown>
  const S: Record<string, unknown> = { ...inMemory, schemaVersion: SCHEMA_VERSION }
  S.unit = sanitizeUnit(S.unit)
  if (Array.isArray(S.workouts)) S.workouts = sortWorkouts(S.workouts)
  if (isRecord(S.active)) S.active = structuredClone(S.active)
  if (Array.isArray(S.routines)) S.routines = structuredClone(S.routines)
  return stampProfileRows(S)
}
