import { RESTORE_TOP_KEYS } from './restore-keys.ts'
import { isNewerProfile } from './upgrades.ts'
import { isRecord } from './plain.ts'
import { normalizeState } from './normalize.ts'
import { toStoredProfile } from './keys.ts'
import type { Profile } from '../types.ts'

type DroppedByCollection = {
  workouts?: number
  entries?: number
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

const countRows = (rows: unknown): number => (Array.isArray(rows) ? rows.length : 0)

export function rowCounts(S: unknown): Record<string, number> {
  const profile = (isRecord(S) ? S : {}) as Record<string, unknown>
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  const nestedCount = (rows: unknown, key: string): number => (Array.isArray(rows) ? rows : []).reduce((total, row) => {
    if (!isRecord(row)) return total
    const children = row[key]
    return total + (Array.isArray(children) ? children.length : 0)
  }, 0)
  return {
    workouts: workouts.length,
    entries: nestedCount(workouts, 'entries'),
    routines: routines.length,
    routineExercises: nestedCount(routines, 'ex'),
    bodyweight: countRows(profile.bodyweight),
    customEx: countRows(profile.customEx),
    favorites: countRows(profile.favorites),
    week: isRecord(profile.week) ? Object.keys(profile.week).length : 0,
    dayPlan: isRecord(profile.dayPlan) ? Object.keys(profile.dayPlan).length : 0,
  }
}

export function droppedRows(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(before)
    .map(([collection, count]): [string, number] => [collection, count - after[collection]])
    .filter(([, dropped]) => dropped > 0))
}

function restoreProjection(raw: Record<string, unknown>): Record<string, unknown> {
  const projected: Record<string, unknown> = {}
  for (const key of RESTORE_TOP_KEYS) {
    if (raw[key] !== undefined) projected[key] = raw[key]
  }
  return projected
}

export function prepareBackup(raw: unknown, now: number): PreparedBackup {
  if (isNewerProfile(raw)) throw new Error('this backup is from a newer version of Sky. Update Sky, then import it again')
  if (!isRecord(raw) || !Array.isArray(raw.workouts) || !Array.isArray(raw.routines)) {
    throw new Error('not a Sky backup')
  }
  const projected = restoreProjection(raw)
  const before = rowCounts(projected)
  const profile = normalizeState(projected, now)
  const after = rowCounts(profile)
  const droppedByCollection: DroppedByCollection = droppedRows(before, after)
  const skipped = Object.values(droppedByCollection).reduce((total, n) => total + n, 0)
  return { profile, skipped, droppedByCollection }
}

export function backupJson(profile: Profile): string {
  return JSON.stringify(toStoredProfile(profile), null, 2)
}
