
import { e1rmByWorkout, latestWorkSetAt } from './training-log.js'
import { workoutTimestamp, DAY_MS } from './dates.js'
import { weighIns as weighInsInUnit, sessionBodyweight } from './bodyweight.js'
import { cleanSex } from './sex.js'
import { ageCoefficientOf } from './birth-year.js'
import { sanitizeUnit } from './units.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').WeighIn} WeighIn */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {{ key: string, name: string, ids: string[], male: number[], female: number[] }} StrengthStandard */
/** @typedef {{ level: string | null, ratio: number }} LevelReading */
/** @typedef {{ key: string, name: string, everTrained: boolean, trainedLately: boolean, current: LevelReading | null, peak: LevelReading | null, next: { level: string, weight: number } | null }} LiftReading */

const CURRENT_WEEKS = 12
const WEIGH_IN_DAYS = 30

export const LEVELS = ['Beginner', 'Novice', 'Intermediate', 'Advanced', 'Elite']

export const STRENGTH_REASON = Object.freeze({ sex: 'sex', weighIn: 'weighIn' })

/**
 * @param {string | null | undefined} level
 * @returns {number}
 */
export const levelStepOf = level => (level ? LEVELS.indexOf(level) + 1 : 0)

const LOAD_STEP = { kg: 2.5, lb: 5 }

/** @type {StrengthStandard[]} */
export const STRENGTH_STANDARDS = [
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

/**
 * @param {unknown} value
 * @returns {number | null}
 */
const positiveOf = value => {
  const n = Number(value)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * @param {number} value
 * @returns {number}
 */
const round2 = value => Math.round(value * 100) / 100

/**
 * @param {Profile | null | undefined} S
 * @returns {Unit}
 */
const profileUnit = S => sanitizeUnit(S?.unit)

/**
 * @param {Profile | null | undefined} S
 * @returns {WeighIn[]}
 */
function weighInsOf(S) {
  return weighInsInUnit(S)
    .filter(b => b && positiveOf(b.weight) !== null && Number.isFinite(workoutTimestamp(b)))
    .slice()
    .sort((a, b) => workoutTimestamp(a) - workoutTimestamp(b))
}

/**
 * @param {Profile | null | undefined} S
 * @param {WeighIn[]} logged
 * @returns {number | null}
 */
function latestWeighInOf(S, logged) {
  /** @type {{ ts: number, weight: number } | null} */
  let latest = null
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

/**
 * @param {Profile | null | undefined} S
 * @param {Workout} workout
 * @param {WeighIn[]} logged
 * @returns {number | null}
 */
function bodyweightThen(S, workout, logged) {
  const own = sessionBodyweight(S, workout)
  if (own !== null) return own
  const ts = workoutTimestamp(workout)
  if (!Number.isFinite(ts)) return null
  /** @type {WeighIn | null} */
  let best = null
  let bestGap = Infinity
  for (const b of logged) {
    const gap = Math.abs(workoutTimestamp(b) - ts)
    if (gap <= WEIGH_IN_DAYS * DAY_MS && gap < bestGap) { best = b; bestGap = gap }
  }
  return best ? Number(best.weight) : null
}

/**
 * @param {number} ratio
 * @param {number[]} thresholds
 * @returns {number}
 */
const levelIndexOf = (ratio, thresholds) => thresholds.reduce((n, t) => (ratio >= t ? n + 1 : n), 0) - 1

/**
 * @param {number} weight
 * @param {Unit} unit
 * @returns {number}
 */
function roundUpToStep(weight, unit) {
  const step = LOAD_STEP[unit] || LOAD_STEP.kg
  const steps = Math.ceil(Number((weight / step).toFixed(6)))
  return Math.round(steps * step * 10) / 10
}

/**
 * @param {Profile | null | undefined} S
 * @param {StrengthStandard} lift
 * @param {WeighIn[]} weighIns
 * @param {number} windowStart
 * @returns {Array<{ recent: boolean, ratio: number }>}
 */
function liftRatiosOf(S, lift, weighIns, windowStart) {
  /** @type {Map<Workout, { workout: Workout, t: number, y: number }>} */
  const byWorkout = new Map()
  for (const id of lift.ids) {
    for (const point of e1rmByWorkout(S, id)) {
      const held = byWorkout.get(point.workout)
      if (!held || point.y > held.y) byWorkout.set(point.workout, point)
    }
  }
  const ratios = []
  for (const { workout, t, y } of byWorkout.values()) {
    if (!Number.isFinite(t)) continue
    const weight = bodyweightThen(S, workout, weighIns)
    if (weight != null) ratios.push({ recent: t > windowStart, ratio: y / weight })
  }
  return ratios
}

/**
 * @param {Profile | null | undefined} S
 * @param {StrengthStandard} lift
 * @returns {number | null}
 */
function lastTrainedAt(S, lift) {
  /** @type {number | null} */
  let last = null
  for (const id of lift.ids) {
    const at = latestWorkSetAt(S, id)
    if (at != null && (last === null || at > last)) last = at
  }
  return last
}

/**
 * @param {number[]} ratios
 * @returns {number | null}
 */
const maxRatio = ratios => ratios.reduce((/** @type {number | null} */ m, r) => (m === null || r > m ? r : m), null)

/**
 * @param {Profile | null | undefined} S
 * @param {StrengthStandard} lift
 * @param {number | null} latestWeight
 * @param {WeighIn[]} weighIns
 * @param {number} now
 * @param {boolean} graded
 * @returns {LiftReading}
 */
function readLift(S, lift, latestWeight, weighIns, now, graded) {
  const windowStart = now - CURRENT_WEEKS * 7 * DAY_MS
  const lastAt = lastTrainedAt(S, lift)
  const identity = {
    key: lift.key,
    name: lift.name,
    everTrained: lastAt !== null,
    trainedLately: lastAt !== null && lastAt > windowStart,
  }
  const sex = cleanSex(S?.sex)
  if (!graded || !sex) return { ...identity, current: null, peak: null, next: null }

  const coefficient = ageCoefficientOf(S?.birthYear ?? null, now)
  const thresholds = lift[sex].map(t => t / coefficient)
  /**
   * @param {number} ratio
   * @returns {LevelReading}
   */
  const levelReadingOf = ratio => ({ level: LEVELS[levelIndexOf(ratio, thresholds)] ?? null, ratio: round2(ratio) })

  const ratios = liftRatiosOf(S, lift, weighIns, windowStart)
  const peakRatio = maxRatio(ratios.map(r => r.ratio))
  const currentRatio = maxRatio(ratios.filter(r => r.recent).map(r => r.ratio))
  const peak = peakRatio == null ? null : levelReadingOf(peakRatio)
  const current = currentRatio == null ? null : levelReadingOf(currentRatio)

  /** @type {{ level: string, weight: number } | null} */
  let next = null
  if (current && currentRatio !== null && latestWeight !== null) {
    const nextIndex = levelIndexOf(currentRatio, thresholds) + 1
    if (nextIndex < LEVELS.length) {
      next = { level: LEVELS[nextIndex], weight: roundUpToStep(thresholds[nextIndex] * latestWeight, profileUnit(S)) }
    }
  }
  return { ...identity, current, peak, next }
}

/**
 * @param {Profile | null | undefined} S
 * @param {number} now
 * @returns {{reason: null|'sex'|'weighIn', lifts: LiftReading[]}}
 */
export function strengthLevelsOf(S, now) {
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

/**
 * @param {Profile | null | undefined} S
 * @param {string} exId
 * @param {number} now
 * @returns {(LiftReading & { reason: null | 'sex' | 'weighIn' }) | null}
 */
export function strengthLevelOf(S, exId, now) {
  const lift = LIFT_BY_ID.get(exId)
  if (!lift) return null
  const { reason, lifts } = strengthLevelsOf(S, now)
  const found = lifts.find(l => l.key === lift.key)
  return found ? { reason, ...found } : null
}
