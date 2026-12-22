import { isCardio } from './exercises.ts'
import { exerciseFor } from './catalogue.ts'
import { MUSCLES, muscleWeightsOf } from './muscles.ts'
import { lastTrainedByMuscle } from './muscle-load.ts'
import { isWorkSet, isPerformed } from './set-row.ts'
import { workoutTimestamp, DAY_MS } from './dates.ts'
import { normalizeWeight } from './units.ts'
import { cappedEpley1RM } from './onerm.ts'
import type { Workout, ActiveWorkout, Entry, SetRow, CustomExercise, Unit } from './types.ts'
import type { Catalogue } from './catalogue.ts'

interface RecoveryOpts {
  bodyweightKg?: number | null
  bodyweight?: number | null
  bodyweightUnit?: Unit
  unit?: Unit
  profileUnit?: Unit
}
interface FatigueEvent { slug: string, timestamp: number, stimulus: number }

const FATIGUE_REF_VOLUME = 2000
const FATIGUE_MIN_REF_FLOOR = FATIGUE_REF_VOLUME * 0.25
const FATIGUE_MIN_WORKOUTS = 3
export const FATIGUE_SCAN_MS = 30 * DAY_MS
export const BODYWEIGHT_REF_LOAD = 75
export const CARDIO_TONNAGE_PER_MIN = 50

const ZERO_LOAD_SET_STIMULUS = FATIGUE_REF_VOLUME / 3

const FATIGUE_HALF_LIFE_MS = 129600000

export const STRENGTH_FULL_MS = 1209600000

export const STRENGTH_HALF_LIFE_MS = 2419200000

export const STRENGTH_FLOOR = 0.5

const FATIGUE_THRESHOLD_READY = 0.25

const FATIGUE_THRESHOLD_FATIGUED = 0.5

export const FATIGUE_LEVELS = [
  { at: 0, level: 0 },
  { at: 0.15, level: 1 },
  { at: FATIGUE_THRESHOLD_READY, level: 2 },
  { at: 0.4, level: 3 },
  { at: FATIGUE_THRESHOLD_FATIGUED, level: 4, exclusive: true },
]

export const STRENGTH_LEVELS = [
  { at: STRENGTH_FLOOR, level: 0 },
  { at: 0.625, level: 1 },
  { at: 0.75, level: 2 },
  { at: 0.875, level: 3 },
  { at: 1, level: 4 },
]

const FATIGUE_STATES = Object.freeze({
  READY: 'ready',
  RECOVERING: 'recovering',
  FATIGUED: 'fatigued',
})

export function halfLifeDecay(ageMs: number, halfLifeMs: number): number {
  return 0.5 ** (ageMs / halfLifeMs)
}

function emptyMuscleMap<T>(value: T): Record<string, T> {
  return Object.fromEntries(MUSCLES.map(slug => [slug, value]))
}

function numeric(value: unknown): number | null {
  if (value === null || value === '' || typeof value === 'boolean') return null
  const n = Number(value)
  return Number.isFinite(n) ? n : null
}

function unitOf(...records: unknown[]): string {
  for (const record of records) {
    if (!record) continue
    const r = record as Record<string, unknown>
    for (const key of ['unit', 'u', 'weightUnit', 'weight_unit', 'loadUnit']) {
      if (r[key] !== undefined && r[key] !== null && String(r[key]).trim() !== '') return String(r[key])
    }
  }
  return 'kg'
}

function kgOf(value: unknown, unit?: string): number {
  const n = numeric(value)
  if (n === null) return 0
  return normalizeWeight(Math.max(0, n), unit, 'kg')
}

function bodyweightKgFor(workout: Workout | ActiveWorkout, opts: RecoveryOpts = {}, stampedLoadUnit?: string): number {
  const wRecord = workout as Record<string, unknown>
  const stamped = numeric(workout.bw) ?? numeric(wRecord.bodyweight)
  if (stamped !== null) {
    return kgOf(stamped, unitOf(
      { unit: wRecord.bwUnit },
      { unit: wRecord.bodyweightUnit },
      workout,
      stampedLoadUnit && { unit: stampedLoadUnit },
      opts,
    ))
  }
  const canonical = numeric(opts.bodyweightKg)
  if (canonical !== null) return Math.max(0, canonical)
  const display = numeric(opts.bodyweight)
  if (display !== null) return kgOf(display, opts.bodyweightUnit || opts.unit || opts.profileUnit)
  return BODYWEIGHT_REF_LOAD
}

function bodyweightTarget(entry: Entry): boolean | null {
  const target = entry.target
  if (target && Object.prototype.hasOwnProperty.call(target, 'bodyweight')) return !!target.bodyweight
  if (Object.prototype.hasOwnProperty.call(entry, 'bodyweight')) {
    return !!((entry as Record<string, unknown>).bodyweight)
  }
  return null
}

function hasUnitStamp(...records: unknown[]): boolean {
  return records.some(record => {
    if (!record) return false
    const r = record as Record<string, unknown>
    return ['unit', 'u', 'weightUnit', 'weight_unit', 'loadUnit'].some(key => Object.prototype.hasOwnProperty.call(r, key)
      && r[key] !== undefined && r[key] !== null && String(r[key]).trim() !== '')
  })
}

function bodyweightConfigured(ex: ReturnType<typeof exerciseFor>, catalogue: Catalogue, entry: Entry, set: SetRow, workout: Workout | ActiveWorkout, opts: RecoveryOpts = {}): boolean {
  const configured = bodyweightTarget(entry)
  if (configured !== null) return configured
  const added = kgOf(set.weight, unitOf(set, entry.target, entry, workout, opts))
  const hasBodyweightContext = numeric(workout.bw) !== null
    || numeric((workout as Record<string, unknown>).bodyweight) !== null
    || numeric(opts.bodyweightKg) !== null
    || numeric(opts.bodyweight) !== null
    || hasUnitStamp(set, entry.target, entry, workout)
  return catalogue.isBodyweight(ex as CustomExercise | null) && (added === 0 || hasBodyweightContext)
}

function loadKgFor(ex: ReturnType<typeof exerciseFor>, catalogue: Catalogue, entry: Entry, set: SetRow, workout: Workout | ActiveWorkout, opts: RecoveryOpts = {}): number {
  const setUnit = unitOf(set, entry.target, entry, workout, opts)
  const addedKg = kgOf(set.weight, setUnit)
  const loadUnit = hasUnitStamp(set, entry.target, entry) ? setUnit : undefined
  return bodyweightConfigured(ex, catalogue, entry, set, workout, opts)
    ? bodyweightKgFor(workout, opts, loadUnit) + addedKg
    : addedKg
}

function workout1RMs(workout: Workout, catalogue: Catalogue, opts: RecoveryOpts = {}): Map<string, number> {
  const best: Map<string, number> = new Map()
  for (const entry of workout.entries || []) {
    const ex = exerciseFor(entry, catalogue)
    for (const set of entry.sets || []) {
      const load = loadKgFor(ex, catalogue, entry, set, workout, opts)
      const reps = set.r ?? 0
      if (!isPerformed(set) || !isWorkSet(set) || !(load > 0) || !(reps > 0)) continue
      const est = cappedEpley1RM(load, reps)
      const prev = best.get(entry.id)
      if (prev === undefined || est > prev) best.set(entry.id, est)
    }
  }
  return best
}

function setTonnage(ex: ReturnType<typeof exerciseFor>, catalogue: Catalogue, entry: Entry, set: SetRow, workout: Workout, oneRm: number | undefined, opts: RecoveryOpts = {}): number {
  if (isCardio(ex)) {
    return Math.max(set.min || 0, (set.sec || 0) / 60) * CARDIO_TONNAGE_PER_MIN
  }
  if (set.sec != null && set.r == null) {
    return (set.sec / 60) * CARDIO_TONNAGE_PER_MIN
  }
  const reps = set.r || 1
  const load = loadKgFor(ex, catalogue, entry, set, workout, opts)
  const raw = load * reps
  if (bodyweightConfigured(ex, catalogue, entry, set, workout, opts)) return raw
  if (!oneRm) return raw
  return raw * Math.min(1, load / oneRm) ** 1.5
}

function workoutTonnages(workout: Workout, catalogue: Catalogue, opts: RecoveryOpts = {}): Record<string, number> {
  const sums = emptyMuscleMap(0)
  const oneRms = workout1RMs(workout, catalogue, opts)
  for (const entry of workout.entries || []) {
    const ex = exerciseFor(entry, catalogue)
    const weights = muscleWeightsOf(entry, catalogue)
    for (const set of entry.sets || []) {
      if (!isPerformed(set) || !isWorkSet(set)) continue
      const measured = setTonnage(ex, catalogue, entry, set, workout, oneRms.get(entry.id), opts)
      const tonnage = Number.isFinite(measured) && measured > 0 ? measured : ZERO_LOAD_SET_STIMULUS
      for (const [slug, weight] of Object.entries(weights)) {
        sums[slug] += tonnage * weight
      }
    }
  }
  return sums
}

function fatigueStimuli(workouts: Workout[], current: number, catalogue: Catalogue, opts: RecoveryOpts = {}): Record<string, FatigueEvent[]> {
  const cutoff = current - FATIGUE_SCAN_MS
  const ordered = (workouts || [])
    .map((workout, index) => ({ workout, index, timestamp: workoutTimestamp(workout) }))
    .filter(item => Number.isFinite(item.timestamp) && item.timestamp > cutoff)
    .sort((a, b) => a.timestamp - b.timestamp || a.index - b.index)
  const references = emptyMuscleMap(FATIGUE_REF_VOLUME)
  const byMuscle: Record<string, FatigueEvent[]> = Object.fromEntries(MUSCLES.map(slug => [slug, []]))

  for (const { workout, timestamp } of ordered) {
    const sums = workoutTonnages(workout, catalogue, opts)
    for (const slug of MUSCLES) {
      const stimulus = sums[slug]
      if (!(stimulus > 0)) continue
      byMuscle[slug].push({ slug, timestamp, stimulus: stimulus / references[slug] })
      const ewma = references[slug] + (stimulus - references[slug]) / FATIGUE_MIN_WORKOUTS
      references[slug] = Math.max(FATIGUE_MIN_REF_FLOOR, Math.min(references[slug], ewma))
    }
  }
  return byMuscle
}

function fatigueValue(events: FatigueEvent[], now: number): number {
  if (!events.length) return 0

  let value = 0
  let lastTimestamp = events[0].timestamp
  for (const event of events) {
    const elapsed = Math.max(0, Math.min(event.timestamp, now) - Math.min(lastTimestamp, now))
    value *= halfLifeDecay(elapsed, FATIGUE_HALF_LIFE_MS)
    value += event.stimulus
    lastTimestamp = event.timestamp
  }
  value *= halfLifeDecay(Math.max(0, now - lastTimestamp), FATIGUE_HALF_LIFE_MS)
  return 1 - Math.exp(-value)
}

export function fatigueOf(workouts: Workout[], now: number, catalogue: Catalogue, opts: RecoveryOpts = {}): Record<string, number> {
  const current = Number(now)
  const result = emptyMuscleMap(0)
  if (!Number.isFinite(current)) return result
  const byMuscle = fatigueStimuli(workouts, current, catalogue, opts)
  for (const slug of MUSCLES) result[slug] = fatigueValue(byMuscle[slug], current)
  return result
}

export function strengthOf(workouts: Workout[], now: number, catalogue: Catalogue, opts: RecoveryOpts = {}): Record<string, number> {
  const current = Number(now)
  const latest = lastTrainedByMuscle(workouts, catalogue)

  const result = emptyMuscleMap(STRENGTH_FLOOR)
  if (!Number.isFinite(current)) return result
  for (const slug of MUSCLES) {
    const lastTimestamp = latest[slug]
    if (!Number.isFinite(lastTimestamp)) continue
    const age = current - lastTimestamp
    if (age <= STRENGTH_FULL_MS) {
      result[slug] = 1
    } else {
      result[slug] = Math.max(
        STRENGTH_FLOOR,
        halfLifeDecay(age - STRENGTH_FULL_MS, STRENGTH_HALF_LIFE_MS),
      )
    }
  }
  return result
}

export function fatigueStateOf(value: number | null | undefined): 'ready' | 'recovering' | 'fatigued' {
  if (value == null || !Number.isFinite(value) || value < FATIGUE_THRESHOLD_READY) {
    return FATIGUE_STATES.READY
  }
  return value <= FATIGUE_THRESHOLD_FATIGUED
    ? FATIGUE_STATES.RECOVERING
    : FATIGUE_STATES.FATIGUED
}
