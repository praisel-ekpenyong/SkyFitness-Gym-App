
import { isRecord } from './plain.ts'

import type { EffortScale } from '../types.ts'

function sealEffort(raw: Record<string, unknown>): EffortScale {
  const e = raw.effort
  if (e === 'none' || e === 'rir' || e === 'rpe') return e
  return raw.showRir ? 'rir' : 'none'
}

function upgradeSet(set: unknown): unknown {
  if (!isRecord(set) || set.warmup !== true) return set
  const { warmup, ...rest } = set
  return rest.phase == null || rest.phase === '' ? { ...rest, phase: 'warmup' } : rest
}

function renameSetKeys(set: unknown): unknown {
  if (!isRecord(set) || !('reps' in set || 'seconds' in set)) return set
  const { reps, seconds, ...rest } = set
  return {
    ...rest,
    ...('reps' in set && set.r == null ? { r: reps } : {}),
    ...('seconds' in set && set.sec == null ? { sec: seconds } : {}),
  }
}

function upgradeSets(sets: unknown, upgradeRow: (set: unknown) => unknown): unknown {
  if (!Array.isArray(sets)) return sets
  let changed = false
  const upgraded = sets.map(set => {
    const next = upgradeRow(set)
    if (next !== set) changed = true
    return next
  })
  return changed ? upgraded : sets
}

function upgradeEntries(entries: unknown, upgradeRow: (set: unknown) => unknown): unknown {
  if (!Array.isArray(entries)) return entries
  let changed = false
  const upgraded = entries.map(entry => {
    if (!isRecord(entry)) return entry
    const sets = upgradeSets(entry.sets, upgradeRow)
    if (sets === entry.sets) return entry
    changed = true
    return { ...entry, sets }
  })
  return changed ? upgraded : entries
}

function upgradeWorkout(workout: unknown, upgradeRow: (set: unknown) => unknown): unknown {
  if (!isRecord(workout)) return workout
  const entries = upgradeEntries(workout.entries, upgradeRow)
  return entries === workout.entries ? workout : { ...workout, entries }
}

function fromVersion0(raw: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...raw, effort: sealEffort(raw) }
  delete next.showRir
  if (Array.isArray(raw.workouts)) next.workouts = raw.workouts.map(w => upgradeWorkout(w, upgradeSet))
  if (isRecord(raw.active)) next.active = upgradeWorkout(raw.active, upgradeSet)
  return next
}

function fromVersion1(raw: Record<string, unknown>): Record<string, unknown> {
  const next: Record<string, unknown> = { ...raw }
  delete next.exWeights
  if (Array.isArray(raw.workouts)) next.workouts = raw.workouts.map(w => upgradeWorkout(w, renameSetKeys))
  if (isRecord(raw.active)) next.active = upgradeWorkout(raw.active, renameSetKeys)
  return next
}

function fromVersion2(raw: Record<string, unknown>): Record<string, unknown> {
  if (!Array.isArray(raw.routines)) return raw
  let changed = false
  const routines = raw.routines.map(r => {
    if (!isRecord(r) || !('emoji' in r)) return r
    changed = true
    const { emoji, ...rest } = r
    return r.icon === undefined ? { ...rest, icon: emoji } : rest
  })
  return changed ? { ...raw, routines } : raw
}

export const UPGRADES = [fromVersion0, fromVersion1, fromVersion2]

export const SCHEMA_VERSION = UPGRADES.length

export function schemaVersionOf(raw: Record<string, unknown> | null | undefined): number {
  const v = raw?.schemaVersion
  if (v === undefined) return 0
  return typeof v === 'number' && Number.isInteger(v) && v >= 0 ? v : Infinity
}

export function isNewerProfile(raw: unknown): boolean {
  return isRecord(raw) && schemaVersionOf(raw) > SCHEMA_VERSION
}

export class NewerProfileError extends Error {
  declare version: unknown

  constructor(version: unknown) {
    super('this Profile was saved by a newer version of Sky')
    this.name = 'NewerProfileError'
    this.version = version
  }
}

export function upgrade(raw: Record<string, unknown>, from: number, steps: Array<(raw: Record<string, unknown>) => Record<string, unknown>> = UPGRADES): Record<string, unknown> {
  let S = raw
  for (let v = from; v < steps.length; v++) S = steps[v](S)
  return S
}
