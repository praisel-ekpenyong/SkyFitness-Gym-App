import { catalogueOfProfile } from './catalogue.ts'
import { best } from './training-log.ts'
import type { RoutinePolicy } from './progression.ts'
import { policyFor, policyHasRepRange, defaultBottomReps } from './progression.ts'
import { prefillOf, previousWorkoutOf, replacementOf, targetInStream } from './progression-stream.ts'
import { nearestLoad, entryUnit, profileUnit, resolveSetWeight } from './units.ts'
import { isEntryIndex } from './session-progress.ts'
import {
  plannedMode,
  makeRow,
  ROW_DEFAULTS,
  SETS_DEFAULTS,
  isBodyweight,
  isPerSide,
} from './set-row.ts'
import type { Profile, SetRow, Target, LoggingMode } from './types.ts'
import type { Catalogue } from './catalogue.ts'
import type { Position, StreamWorkout } from './progression-stream.ts'

const EVERY_MODE: readonly LoggingMode[] = ['reps', 'time', 'cardio']
const FIELD_MODES: Readonly<Record<keyof Target, readonly LoggingMode[]>> = {
  id: EVERY_MODE,
  sets: EVERY_MODE,
  mode: EVERY_MODE,
  bodyweight: EVERY_MODE,
  rest: EVERY_MODE,
  group: EVERY_MODE,
  notes: EVERY_MODE,
  reps: ['reps'],
  repsMin: ['reps'],
  repsMax: ['reps'],
  side: ['reps'],
  weight: ['reps', 'time'],
  prog: ['reps', 'time'],
  inc: ['reps', 'time'],
  sec: ['time'],
  min: ['cardio'],
  speed: ['cardio'],
  switchedFrom: [],
  rowId: [],
  name: [],
}

export const pickTargetFields = (target: Partial<Record<keyof Target, unknown>>, mode: LoggingMode): Target => (Object.fromEntries(
  Object.entries(target).filter(([key, value]) => value != null && FIELD_MODES[key as keyof Target]?.includes(mode))
) as Target)

const typedNumber = (v: unknown): number | null => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
const countOr = (v: unknown, fallback: number): number => { const n = typedNumber(v); return n === null ? fallback : Math.max(1, Math.round(n)) }

const positiveOrUndefined = (v: unknown): number | undefined => (Number(v) > 0 ? Number(v) : undefined)
const bottomRepsWithin = (repsMin: unknown, reps: number): number => Math.min(reps, Math.max(1, Math.round(Number(repsMin)) || Math.max(1, defaultBottomReps(reps))))
const topRepsAtLeast = (repsMax: unknown, reps: number): number | undefined => (Number(repsMax) > 0 ? Math.max(reps, Math.round(Number(repsMax))) : undefined)

export function cleanTarget(cfg: Partial<Target> & { id: string }, mode: LoggingMode, catalogue: Catalogue, routine?: RoutinePolicy | null): Target {
  const cardio = mode === 'cardio'
  const bodyweight = !cardio && isBodyweight(cfg, catalogue)
  const typed = countOr(cfg.reps, ROW_DEFAULTS.reps.reps)
  const perSide = isPerSide(cfg)
  const reps = perSide ? Math.ceil(typed / 2) * 2 : typed
  const weight = Math.max(0, Number(cfg.weight) || 0)
  const hasRange = mode === 'reps' && policyHasRepRange(policyFor(cfg, routine, 'reps'))
  return pickTargetFields({
    sets: countOr(cfg.sets, cardio ? SETS_DEFAULTS.cardio : SETS_DEFAULTS.reps),
    mode: cardio ? undefined : mode,
    min: countOr(cfg.min, ROW_DEFAULTS.cardio.min),
    speed: Math.max(0, typedNumber(cfg.speed) ?? ROW_DEFAULTS.cardio.speed),
    sec: countOr(cfg.sec, ROW_DEFAULTS.time.sec),
    reps,
    weight,
    side: perSide || undefined,
    bodyweight: !cardio && bodyweight !== catalogue.isBodyweight(cfg.id) ? bodyweight : undefined,
    prog: cfg.prog || undefined,
    inc: positiveOrUndefined(cfg.inc),
    repsMin: hasRange ? bottomRepsWithin(cfg.repsMin, reps) : undefined,
    repsMax: bodyweight && !(weight > 0) ? topRepsAtLeast(cfg.repsMax, reps) : undefined,
    rest: ownRest(cfg),
    notes: cleanNote(cfg.notes),
  }, mode)
}

export const REST_CHOICES = Object.freeze([60, 90, 120, 150, 180])

export const ownRest = (cfg: Partial<Target> | null | undefined): number | null => (cfg?.rest != null && Number.isFinite(cfg.rest) && cfg.rest > 0 ? cfg.rest : null)

export function defaultConfig(id: string, catalogue: Catalogue, mode?: LoggingMode): Target {
  const m = mode || plannedMode({ id }, catalogue)
  if (m === 'cardio') return { sets: SETS_DEFAULTS.cardio, min: ROW_DEFAULTS.cardio.min, speed: ROW_DEFAULTS.cardio.speed }
  if (m === 'time') return { sets: SETS_DEFAULTS.time, sec: ROW_DEFAULTS.time.sec, weight: ROW_DEFAULTS.time.weight, mode: 'time' }
  return { sets: SETS_DEFAULTS.reps, reps: ROW_DEFAULTS.reps.reps, weight: ROW_DEFAULTS.reps.weight, mode: 'reps' }
}

export function cleanNote(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed.slice(0, 500) : undefined
}

export function freestyleConfig(S: Profile, cfg: Target): Target {
  const last = previousWorkoutOf(S, { target: cfg, routineId: null })
  if (!last) return { ...cfg }
  const { notes: _, ...lastTarget } = last.target ?? {}
  return {
    ...cfg,
    ...lastTarget,
    id: cfg.id,
    sets: Math.max(1, last.sets.length),
  }
}

function workingBest(S: Profile, exId: string | undefined): number {
  const unit = profileUnit(S)
  const heaviest = best(S, exId)
  const loggedHere = (S.workouts || []).some(workout => (workout.entries || []).some(entry => entry.id === exId
    && (entry.sets || []).some(set => (set.unit ?? entryUnit(entry, workout, unit)) === unit && resolveSetWeight(set, entry, workout, unit) >= heaviest)))
  return loggedHere ? heaviest : nearestLoad(heaviest, unit)
}

function replacementSlot(position: Position | null | undefined): Position | undefined {
  if (!position || typeof position !== 'object' || !Array.isArray(position.entries)) return undefined
  return isEntryIndex(position.entries, position.index)
    ? { entries: position.entries, index: position.index }
    : undefined
}

export function seedForReplacement(S: Profile, exId: string, routineId: string | null | undefined, setsCount: number | null | undefined, position: Position | null | undefined): Target {
  const catalogue = catalogueOfProfile(S)
  const base = defaultConfig(exId, catalogue)
  const at = replacementSlot(position)
  const last = at
    ? replacementOf(S, { exId, routineId, at })
    : prefillOf(S, { target: { ...base, id: exId }, routineId: routineId ?? null })
  const duplicate = !!at && at.entries.some((entry, i) => i !== at.index && entry?.id === exId)
  const bestWeight = routineId || duplicate ? 0 : workingBest(S, exId)
  const seed = {
    ...base,
    ...(last?.target || {}),
    ...(bestWeight > 0 && !isBodyweight({ id: exId }, catalogue) ? { weight: bestWeight } : {}),
    sets: setsCount ?? base.sets,
  }
  delete seed.notes
  return seed
}

function buildTimeSets(n: number, cfg: Target, prevAt: (i: number) => SetRow | null, seedWeightOnly: boolean): SetRow[] {
  const sets = []
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && (prev.sec ?? 0) > 0 ? prev : null
    const carried = seedWeightOnly && usable ? { weight: usable.weight } : usable
    sets.push(makeRow('time', cfg, { prev: carried }))
  }
  return sets
}

function buildRepsSets({ n, cfg, prevAt, bestWeight, preferLast, seedWeightOnly }: {
  n: number,
  cfg: Target,
  prevAt: (i: number) => SetRow | null,
  bestWeight: number,
  preferLast: boolean,
  seedWeightOnly: boolean,
}): SetRow[] {
  const sets = []
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && (prev.r ?? 0) > 0 ? prev : null
    const w = preferLast && usable ? usable.weight : (bestWeight > 0 ? bestWeight : (usable ? usable.weight : cfg.weight))
    const r = seedWeightOnly ? cfg.reps : (usable ? usable.r : cfg.reps)
    sets.push(makeRow('reps', { ...cfg, reps: r, weight: w }, { prev: null }))
  }
  return sets
}

function seedWorkoutOf(S: Profile, cfg: Target, routineId: string | null, at: Position | null | undefined, supplied: { sets: SetRow[] } | null | undefined, catalogue: Catalogue): { last: { sets: SetRow[] } | null, usePrevious: boolean, duplicate: boolean } {
  const duplicate = !!at?.entries?.some((entry, i) => i !== at.index && entry?.id === cfg.id)
  if (supplied !== undefined) return { last: supplied, usePrevious: false, duplicate }
  const previous = at ? previousWorkoutOf(S, { target: cfg, routineId, at }) : null
  const prefill = prefillOf(S, { target: cfg, routineId, at })
  const usePrevious = !!previous?.inStream
    && previous.routineId !== routineId
    && (!prefill || targetInStream(cfg, prefill.target, catalogue))
  return { last: usePrevious ? previous : prefill, usePrevious, duplicate }
}

function workingHintWeight(S: Profile, cfg: Target, routineId: string | null, duplicate: boolean, last: { sets: SetRow[] } | null, at: Position | null | undefined): number {
  if (routineId || duplicate) return 0
  return last || !previousWorkoutOf(S, { target: cfg, routineId: null, at }) ? workingBest(S, cfg.id) : 0
}

export function buildSets(S: Profile, cfg: Target, options: { routineId?: string | null, preferLast?: boolean, seedWeightOnly?: boolean, at?: Position | null, last?: StreamWorkout | null } = {}): SetRow[] {
  const routineId = options.routineId || null
  const catalogue = catalogueOfProfile(S)
  const { last, usePrevious, duplicate } = seedWorkoutOf(S, cfg, routineId, options.at, options.last, catalogue)
  const n = Math.max(1, cfg.sets || 1)
  const mode = plannedMode(cfg, catalogue)
  const prevAt = (i: number): SetRow | null => (last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null)

  if (mode === 'cardio') {
    return Array.from({ length: n }, (_, i) => makeRow('cardio', cfg, { prev: prevAt(i) }))
  }
  if (mode === 'time') {
    return buildTimeSets(n, cfg, prevAt, !!options.seedWeightOnly)
  }
  const bestWeight = workingHintWeight(S, cfg, routineId, duplicate, last, options.at)
  return buildRepsSets({
    n,
    cfg,
    prevAt,
    bestWeight,
    preferLast: !!options.preferLast,
    seedWeightOnly: !!options.seedWeightOnly || usePrevious,
  })
}
