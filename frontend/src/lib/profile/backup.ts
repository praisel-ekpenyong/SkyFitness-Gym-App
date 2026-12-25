import { RESTORE_TOP_KEYS } from './restore-keys.ts'
import { isNewerProfile } from './upgrades.ts'
import { isRecord } from './plain.ts'
import { normalizeState } from './normalize.ts'
import { toStoredProfile } from './keys.ts'
import { droppedRows, rowCounts, totalOf } from './row-counts.ts'
import type { Profile } from '../types.ts'

type DroppedByCollection = {
  workouts?: number
  entries?: number
  unreadableSets?: number
  routines?: number
  routineExercises?: number
  bodyweight?: number
  customEx?: number
  favorites?: number
  week?: number
  dayPlan?: number
}

export interface PreparedBackup {
  profile: Profile
  skipped: number
  droppedByCollection: DroppedByCollection
}

function restoreProjection(raw: Record<string, unknown>): Record<string, unknown> {
  const projected: Record<string, unknown> = {}
  for (const key of RESTORE_TOP_KEYS) {
    if (raw[key] !== undefined) projected[key] = raw[key]
  }
  return projected
}

export function prepareBackup(raw: unknown, now: number): PreparedBackup {
  if (isNewerProfile(raw)) throw new Error('This backup is from a newer version of Sky. Update Sky, and then restore it again.')
  if (!isRecord(raw) || !Array.isArray(raw.workouts) || !Array.isArray(raw.routines)) {
    throw new Error('That file isn’t a Sky backup. Choose a file that starts with sky-backup.')
  }
  const projected = restoreProjection(raw)
  const before = rowCounts(projected)
  const profile = normalizeState(projected, now)
  const after = rowCounts(profile)
  const droppedByCollection: DroppedByCollection = droppedRows(before, after)
  const skipped = totalOf(droppedByCollection)
  return { profile, skipped, droppedByCollection }
}

export function parseBackup(text: string, now: number): PreparedBackup {
  let raw: unknown
  try { raw = JSON.parse(text) } catch { raw = null }
  return prepareBackup(raw, now)
}

export function backupJson(profile: Profile): string {
  return JSON.stringify(toStoredProfile(profile), null, 2)
}
