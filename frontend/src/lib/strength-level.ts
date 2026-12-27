import { e1rmByWorkout, latestWorkSetAt } from './training-log.ts'
import { workoutTimestamp, DAY_MS } from './dates.ts'
import { weighIns as weighInsInUnit, sessionBodyweight } from './bodyweight.ts'
import { cleanSex } from './sex.ts'
import { ageCoefficientOf } from './birth-year.ts'
import { sanitizeUnit } from './units.ts'

import type { Profile, Workout, WeighIn, Unit } from './types.ts'

interface StrengthStandard { key: string, name: string, ids: string[], male: number[], female: number[] }
interface LevelReading { level: string | null, ratio: number }
export interface LiftReading { key: string, name: string, everTrained: boolean, trainedLately: boolean, current: LevelReading | null, peak: LevelReading | null, next: { level: string, weight: number } | null, set: LiftSet | null, nextSet: LiftSet | null, progress: number }
export interface LiftSet { weight: number, r: number }

const CURRENT_WEEKS = 12
const WEIGH_IN_DAYS = 30

export const LEVELS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite']

export const STRENGTH_REASON = Object.freeze({ sex: 'sex', weighIn: 'weighIn' })
export type StrengthReason = null | 'sex' | 'weighIn'

export const levelStepOf = (level: string | null | undefined): number => (level ? LEVELS.indexOf(level) + 1 : 0)

const LOAD_STEP = { kg: 2.5, lb: 5 }

export const STRENGTH_STANDARDS: StrengthStandard[] = [
  { key: 'squat', name: 'Squat', ids: ['0043', '1461', '1462', '1436'], male: [0.75, 1.25, 1.5, 2.25, 2.75], female: [0.5, 0.75, 1.25, 1.5, 2] },
  { key: 'bench', name: 'Bench press', ids: ['0025'], male: [0.5, 0.75, 1, 1.5, 2], female: [0.25, 0.5, 0.75, 1, 1.5] },
  { key: 'deadlift', name: 'Deadlift', ids: ['0032'], male: [1, 1.5, 2, 2.5, 3], female: [0.5, 1, 1.25, 1.75, 2.5] },
  { key: 'press', name: 'Standing press', ids: ['1456', '1457'], male: [0.35, 0.55, 0.8, 1.05, 1.35], female: [0.2, 0.35, 0.5, 0.75, 1] },
  { key: 'row', name: 'Barbell row', ids: ['0027'], male: [0.5, 0.75, 1, 1.5, 1.75], female: [0.25, 0.4, 0.65, 0.9, 1.2] },
  { key: 'frontSquat', name: 'Front squat', ids: ['0042'], male: [0.55, 0.8, 1.2, 1.6, 2], female: [0.35, 0.55, 0.85, 1.15, 1.5] },
  { key: 'inclineBench', name: 'Incline bench', ids: ['0047'], male: [0.4, 0.65, 0.85, 1.2, 1.5], female: [0.2, 0.4, 0.6, 0.85, 1.1] },
  { key: 'romanianDeadlift', name: 'Romanian deadlift', ids: ['0085'], male: [0.6, 1, 1.4, 1.9, 2.4], female: [0.4, 0.65, 1, 1.4, 1.8] },
  { key: 'curl', name: 'Barbell curl', ids: ['0031'], male: [0.2, 0.4, 0.6, 0.85, 1.15], female: [0.1, 0.2, 0.4, 0.6, 0.85] },
]

const LIFT_BY_ID = new Map(STRENGTH_STANDARDS.flatMap(lift => lift.ids.map(id => [id, lift])))

const positiveOf = (value: unknown): number | null => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

const round2 = (value: number): number => Math.round(value * 100) / 100

const profileUnit = (S: Profile | null | undefined): Unit => sanitizeUnit(S?.unit)

function weighInsOf(S: Profile | null | undefined): WeighIn[] {
  return weighInsInUnit(S)
    .filter(b => b && positiveOf(b.weight) !== null && Number.isFinite(workoutTimestamp(b)))
    .slice()
    .sort((a, b) => workoutTimestamp(a) - workoutTimestamp(b))
}

function latestWeighInOf(S: Profile | null | undefined, logged: WeighIn[]): number | null {
  let latest: { ts: number; weight: number } | null = null
  for (const b of logged) {
    const ts = workoutTimestamp(b)
    if (latest === null || ts > latest.ts) latest = { ts, weight: Number(b.weight) }
  }
  for (const workout of S?.workouts || []) {
    const own = sessionBodyweight(S, workout)
    const ts = workoutTimestamp(workout)
    if (own !== null && Number.isFinite(ts) && (latest === null || ts > latest.ts)) latest = { ts, weight: own }
  }
  return latest ? latest.weight : null
}

function bodyweightThen(S: Profile | null | undefined, workout: Workout, logged: WeighIn[]): number | null {
  const own = sessionBodyweight(S, workout)
  if (own !== null) return own
  const ts = workoutTimestamp(workout)
  if (!Number.isFinite(ts)) return null
  let best: WeighIn | null = null
  let bestGap = Infinity
  for (const b of logged) {
    const gap = Math.abs(workoutTimestamp(b) - ts)
    if (gap <= WEIGH_IN_DAYS * DAY_MS && gap < bestGap) { best = b; bestGap = gap }
  }
  return best ? Number(best.weight) : null
}

const levelIndexOf = (ratio: number, thresholds: number[]): number => thresholds.reduce((n, t) => (ratio >= t ? n + 1 : n), 0) - 1

function roundUpToStep(weight: number, unit: Unit): number {
  const step = LOAD_STEP[unit] || LOAD_STEP.kg
  const steps = Math.ceil(Number((weight / step).toFixed(6)))
  return Math.round(steps * step * 10) / 10
}

function liftRatiosOf(S: Profile | null | undefined, lift: StrengthStandard, weighIns: WeighIn[], windowStart: number): Array<LiftSet & { recent: boolean; ratio: number }> {
  const byWorkout: Map<Workout, LiftSet & { workout: Workout; t: number; y: number }> = new Map()
  for (const id of lift.ids) {
    for (const point of e1rmByWorkout(S, id)) {
      const held = byWorkout.get(point.workout)
      if (!held || point.y > held.y) byWorkout.set(point.workout, point)
    }
  }
  const ratios = []
  for (const { workout, t, y, weight: load, r } of byWorkout.values()) {
    if (!Number.isFinite(t)) continue
    const weight = bodyweightThen(S, workout, weighIns)
    if (weight != null) ratios.push({ recent: t > windowStart, ratio: y / weight, weight: load, r })
  }
  return ratios
}

function lastTrainedAt(S: Profile | null | undefined, lift: StrengthStandard): number | null {
  let last: number | null = null
  for (const id of lift.ids) {
    const at = latestWorkSetAt(S, id)
    if (at != null && (last === null || at > last)) last = at
  }
  return last
}

const MAX_REPS = 12
const estimateOf = (weight: number, r: number): number => (r === 1 ? weight : weight * (1 + r / 30))

function nextSetOf(set: LiftSet, target: number, unit: Unit): LiftSet {
  for (let r = set.r + 1; r <= MAX_REPS; r++) if (estimateOf(set.weight, r) >= target) return { weight: set.weight, r }
  return { weight: roundUpToStep(target / estimateOf(1, set.r), unit), r: set.r }
}

const maxRatio = (ratios: number[]): number | null => ratios.reduce((m: number | null, r) => (m === null || r > m ? r : m), null)

function readLift(S: Profile | null | undefined, lift: StrengthStandard, latestWeight: number | null, weighIns: WeighIn[], now: number, graded: boolean): LiftReading {
  const windowStart = now - CURRENT_WEEKS * 7 * DAY_MS
  const lastAt = lastTrainedAt(S, lift)
  const identity = {
    key: lift.key,
    name: lift.name,
    everTrained: lastAt !== null,
    trainedLately: lastAt !== null && lastAt > windowStart,
  }
  const sex = cleanSex(S?.sex)
  if (!graded || !sex) return { ...identity, current: null, peak: null, next: null, set: null, nextSet: null, progress: 0 }

  const coefficient = ageCoefficientOf(S?.birthYear ?? null, now)
  const thresholds = lift[sex].map(t => t / coefficient)
  const levelReadingOf = (ratio: number): LevelReading => ({ level: LEVELS[levelIndexOf(ratio, thresholds)] ?? null, ratio: round2(ratio) })

  const ratios = liftRatiosOf(S, lift, weighIns, windowStart)
  const peakRatio = maxRatio(ratios.map(r => r.ratio))
  const currentRatio = maxRatio(ratios.filter(r => r.recent).map(r => r.ratio))
  const peak = peakRatio == null ? null : levelReadingOf(peakRatio)
  const current = currentRatio == null ? null : levelReadingOf(currentRatio)

  let next: { level: string; weight: number } | null = null
  if (current && currentRatio !== null && latestWeight !== null) {
    const nextIndex = levelIndexOf(currentRatio, thresholds) + 1
    if (nextIndex < LEVELS.length) {
      next = { level: LEVELS[nextIndex], weight: roundUpToStep(thresholds[nextIndex] * latestWeight, profileUnit(S)) }
    }
  }
  const top = ratios.filter(r => r.recent).reduce((m: (typeof ratios)[number] | null, r) => (!m || r.ratio > m.ratio ? r : m), null)
  const set = top && { weight: top.weight, r: top.r }
  const at = currentRatio === null ? -1 : levelIndexOf(currentRatio, thresholds)
  const [from, to] = [thresholds[at] ?? 0, thresholds[at + 1]]
  const progress = currentRatio === null ? 0 : to ? (currentRatio - from) / (to - from) : 1
  const nextSet = set && to && latestWeight !== null ? nextSetOf(set, to * latestWeight, profileUnit(S)) : null
  return { ...identity, current, peak, next, set, nextSet, progress }
}

export function strengthLevelsOf(S: Profile | null | undefined, now: number): { reason: StrengthReason; lifts: LiftReading[] } {
  const sex = cleanSex(S?.sex)
  const weighIns = weighInsOf(S)
  const latestWeight = latestWeighInOf(S, weighIns)
  const reason = !sex ? STRENGTH_REASON.sex : latestWeight === null ? STRENGTH_REASON.weighIn : null
  const graded = reason === null
  return {
    reason,
    lifts: STRENGTH_STANDARDS.map(lift => readLift(S, lift, latestWeight, weighIns, now, graded)),
  }
}

export function strengthLevelOf(S: Profile | null | undefined, exId: string, now: number): (LiftReading & { reason: StrengthReason }) | null {
  const lift = LIFT_BY_ID.get(exId)
  if (!lift) return null
  const { reason, lifts } = strengthLevelsOf(S, now)
  const found = lifts.find(l => l.key === lift.key)
  return found ? { reason, ...found } : null
}
