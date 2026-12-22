import type { ActiveWorkout, Entry, Profile, SetRow, Target, Unit, Workout } from './types.ts'

export const LB_TO_KG = 0.45359237

export const round1 = (w: number): number => Math.round(Number(w) * 10) / 10

export function sanitizeUnit(unit: unknown): Unit {
  if (!unit || typeof unit !== 'string') return 'kg'
  const u = unit.trim().toLowerCase()
  if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return 'lb'
  return 'kg'
}

export function normalizeWeight(val: unknown, fromUnit: unknown, toUnit: unknown): number {
  const n = Number(val)
  if (!Number.isFinite(n) || n === 0) return 0
  const from = sanitizeUnit(fromUnit)
  const to = sanitizeUnit(toUnit)
  if (from === to) return n
  if (from === 'lb' && to === 'kg') return round1(n * LB_TO_KG)
  if (from === 'kg' && to === 'lb') return round1(n / LB_TO_KG)
  return n
}

export function profileUnit(S: Partial<Profile> | null | undefined): Unit {
  return S?.unit || 'kg'
}

export const WEIGHT_NUDGE = 2.5

export function entryUnit<F extends Unit | null>(entry: Entry | null | undefined, workout: Workout | ActiveWorkout | null | undefined, fallback: F): Unit | F {
  return entry?.unit ?? workout?.unit ?? fallback
}

export function resolveSetWeight(set: SetRow | null | undefined, entry: Entry | null | undefined, workout: Workout | ActiveWorkout | null | undefined, targetUnit: Unit): number {
  const w = Number(set?.weight)
  if (!Number.isFinite(w) || w <= 0) return 0
  const rawUnit = set?.unit ?? entryUnit(entry, workout, targetUnit)
  return normalizeWeight(w, rawUnit, targetUnit)
}

export const PLATE_STEP = { kg: 1.25, lb: 2.5 }

function convertIncrement(inc: number, from: Unit | string, to: Unit | string): number {
  if (!isLoad(inc) || sanitizeUnit(from) === sanitizeUnit(to)) return inc
  const step = PLATE_STEP[sanitizeUnit(to)]
  const exact = Number(inc) * (sanitizeUnit(to) === 'kg' ? LB_TO_KG : 1 / LB_TO_KG)
  return Math.max(1, Math.round(exact / step)) * step
}

const sameUnit = (a: unknown, b: unknown): boolean => sanitizeUnit(a) === sanitizeUnit(b)
const isLoad = (v: unknown): boolean => Number.isFinite(Number(v)) && Number(v) !== 0

function targetPatch(cfg: Partial<Target> | null | undefined, from: Unit | string, to: Unit | string): Partial<Target> {
  const patch: Partial<Target> = {}
  if (!cfg || sameUnit(from, to)) return patch
  if (isLoad(cfg.weight) && cfg.weight != null) patch.weight = normalizeWeight(cfg.weight, from, to)
  if (cfg.mode !== 'time' && isLoad(cfg.inc) && cfg.inc != null) patch.inc = convertIncrement(cfg.inc, from, to)
  return patch
}

export function targetIn(cfg: Target, from: Unit | string, to: Unit | string): Target
export function targetIn(cfg: Partial<Target> | null, from: Unit | string, to: Unit | string): Partial<Target> | null
export function targetIn(cfg: Partial<Target> | null | undefined, from: Unit | string, to: Unit | string): Partial<Target> | null | undefined {
  const patch = targetPatch(cfg, from, to)
  return Object.keys(patch).length ? { ...cfg, ...patch } : cfg
}

export function setIn(set: SetRow, from: Unit | string, to: Unit | string): SetRow {
  if (!set || !isLoad(set.weight)) return set
  const own = set.unit ?? from
  if (sameUnit(own, to)) return set
  return { ...set, weight: normalizeWeight(set.weight, own, to), ...(set.unit != null ? { unit: sanitizeUnit(to) } : {}) }
}

export function readSet(set: SetRow, entry: Entry | null | undefined, workout: Workout | ActiveWorkout | null | undefined, targetUnit: Unit): SetRow {
  return setIn(set, entryUnit(entry, workout, targetUnit), targetUnit)
}

export function switchUnit(S: Profile, unit: Unit | string): boolean {
  const from = sanitizeUnit(S.unit)
  const to = sanitizeUnit(unit)
  if (from === to || S.active) return false
  for (const routine of S.routines || []) {
    for (const cfg of routine?.ex || []) Object.assign(cfg, targetPatch(cfg, from, to))
  }
  if (isLoad(S.targetW)) S.targetW = normalizeWeight(S.targetW, from, to)
  for (const workout of S.workouts || []) if (workout && workout.unit == null) workout.unit = from
  for (const weighIn of S.bodyweight || []) if (weighIn && weighIn.unit == null) weighIn.unit = from
  S.unit = to
  return true
}
