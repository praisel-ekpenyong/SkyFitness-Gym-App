
import { normalizeWeight, round1, sanitizeUnit } from './units.ts'

import type { Profile, WeighIn, Workout, ActiveWorkout, Unit } from './types.ts'

const byDay = (a: WeighIn, b: WeighIn): number => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0)

const stored = (e: WeighIn): WeighIn => ({ date: e.date, weight: round1(e.weight), ...(e.t !== undefined ? { t: e.t } : {}) })

function overwritten(e: WeighIn, weight: number, t: number | undefined): WeighIn {
  const next = { ...e, weight: round1(weight) }
  delete next.unit
  if (t !== undefined) next.t = t
  return next
}

export function recordWeighIn(S: Profile, { date = '', weight = 0, t }: { date?: string; weight?: number; t?: number } = {}, { overwrite = true }: { overwrite?: boolean } = {}): WeighIn | undefined {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const ex = log.find(b => b.date === date)
  if (ex && !overwrite) return ex
  const next = ex
    ? log.map(b => (b === ex ? overwritten(ex, weight, t) : b))
    : [...log, stored({ date, weight, t })]
  next.sort(byDay)
  S.bodyweight = next
  return next.find(b => b.date === date)
}

function freshByDay(log: WeighIn[], entries: WeighIn[]): WeighIn[] {
  const have = new Set(log.map(b => b.date))
  const fresh = []
  for (const e of entries || []) {
    if (!e?.date || have.has(e.date)) continue
    fresh.push(e)
    have.add(e.date)
  }
  return fresh
}

export function mergeWeighIns(S: Profile, entries: WeighIn[] = []): { added: number; skipped: number } {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const fresh = freshByDay(log, entries)
  const next = [...log, ...fresh.map(stored)]
  next.sort(byDay)
  S.bodyweight = next
  return { added: fresh.length, skipped: (entries || []).length - fresh.length }
}

export function weighInsPreview(S: Profile, entries: WeighIn[] = []): { added: number; skipped: number } {
  const log = Array.isArray(S.bodyweight) ? S.bodyweight : []
  const fresh = freshByDay(log, entries)
  return { added: fresh.length, skipped: (entries || []).length - fresh.length }
}

export function deleteWeighIn(S: Profile, iso: string): number {
  if (!Array.isArray(S?.bodyweight)) return 0
  const before = S.bodyweight.length
  S.bodyweight = S.bodyweight.filter(b => b.date !== iso)
  return before - S.bodyweight.length
}

const readings: WeakMap<WeighIn[], Map<Unit, WeighIn[]>> = new WeakMap()

export function weighIns(S: Profile | null | undefined): WeighIn[] {
  const log = Array.isArray(S?.bodyweight) ? S.bodyweight : []
  const unit = sanitizeUnit(S?.unit)
  const foreign = (b: WeighIn) => b?.unit != null && sanitizeUnit(b.unit) !== unit
  if (!log.some(foreign)) return log
  let byUnit = readings.get(log)
  if (!byUnit) readings.set(log, byUnit = new Map())
  if (!byUnit.has(unit)) byUnit.set(unit, log.map(b => (foreign(b) ? { ...b, weight: normalizeWeight(b.weight, b.unit, unit), unit } : b)))
  return byUnit.get(unit) ?? log
}

export const weighInsNewestFirst = (S: Profile | null | undefined): WeighIn[] => weighIns(S).toSorted((a, b) => byDay(b, a))

export const weighInOn = (S: Profile | null | undefined, date: string): WeighIn | null => weighIns(S).find(b => b.date === date) ?? null

export function startingWeight(S: Profile | null | undefined, date: string): number | null {
  const log = weighInsNewestFirst(S)
  const near = log.find(b => b.date <= date) ?? log.at(-1)
  return near ? round1(near.weight) : null
}

function latestOf(log: WeighIn[]): WeighIn | null {
  if (!log.length) return null
  let best = log[0]
  for (let i = 1; i < log.length; i++) if (log[i].date > best.date) best = log[i]
  return best
}

export function latestWeighIn(S: Profile | null | undefined): WeighIn | null {
  return latestOf(weighIns(S))
}

export function currentBodyweightKg(S: Profile | null | undefined): number | null {
  const log = Array.isArray(S?.bodyweight) ? S.bodyweight : []
  const last = latestOf(log.filter(b => Number(b?.weight) > 0))
  if (!last) return null
  const w = Number(last.weight)
  return normalizeWeight(w, last.unit ?? S?.unit, 'kg')
}

export function sessionBodyweight(S: Profile | null | undefined, workout: Workout | ActiveWorkout | null | undefined): number | null {
  const bw = Number(workout?.bw)
  if (workout?.bw == null || !Number.isFinite(bw) || bw <= 0) return null
  const unit = sanitizeUnit(S?.unit)
  return normalizeWeight(bw, ('bwUnit' in workout ? workout.bwUnit : undefined) || workout.unit || unit, unit)
}

export function deltaTowardGoal(targetW: number | null | undefined, currentW: number, delta: number): 'toward' | 'away' | 'neutral' {
  if (!delta || !targetW) return 'neutral'
  const up = targetW > currentW
  return (delta > 0) === up ? 'toward' : 'away'
}
