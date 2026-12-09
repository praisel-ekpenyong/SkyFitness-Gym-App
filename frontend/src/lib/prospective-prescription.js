import { evaluateSetMilestone, judgeNextPrescription, workoutProgressionItems } from './progression.js'
import { readWorkout } from './progression-stream.js'
import { defaultConfig } from './target-config.js'
import { sanitizeUnit } from './units.js'
import { catalogueOfProfile } from './catalogue.js'

/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Prescription} Prescription */
/** @typedef {import('./types.js').PrescriptionRecord} PrescriptionRecord */
/** @typedef {import('./types.js').Routine} Routine */

/**
 * @typedef {Object} ProspectiveReading
 * @property {string} id
 * @property {Entry} entry
 * @property {string} date
 * @property {string | null} routineId
 * @property {Prescription} prescription
 * @property {PrescriptionRecord | null} prescriptionRecord
 * @property {Unit} unit
 * @property {Target} cfg
 * @property {ReturnType<typeof readWorkout>} judged
 * @property {number} progress
 * @property {number} step
 */

/**
 * @typedef {Object} ProspectivePrescription
 * @property {Workout} workout
 * @property {readonly ProspectiveReading[]} items
 * @property {(entryIdx: number, setIdx: number) => ReturnType<typeof evaluateSetMilestone>} milestone
 * @property {() => ReturnType<typeof workoutProgressionItems>} progressionItems
 * @property {(entryIdx: number) => PrescriptionRecord | null} prescriptionRecord
 */

const UNKNOWN_END = /** @type {number} */ (/** @type {unknown} */ (null))

/**
 * @param {Prescription | PrescriptionRecord | null | undefined} prescription
 * @returns {PrescriptionRecord | null}
 */
function freezePrescriptionRecord(prescription) {
  if (!prescription || typeof prescription !== 'object') return null
  /** @type {PrescriptionRecord} */
  const record = { kind: prescription.kind }
  for (const key of /** @type {const} */ (['weight', 'reps', 'sec', 'sets'])) {
    if (prescription[key] != null) record[key] = prescription[key]
  }
  return record
}

/** @type {ActiveWorkout} */
const EMPTY_ACTIVE = {
  id: 'prospective-prescription', date: '', start: 0, routineId: null, name: '', bw: null,
  unit: 'kg', cur: 0, entries: []
}

/**
 * @param {Entry} entry
 * @returns {Entry}
 */
function freezeEntryPrescriptionRecord(entry) {
  const copy = { ...entry }
  const record = freezePrescriptionRecord(entry.plan)
  if (record) copy.plan = record
  else delete copy.plan
  return copy
}

/**
 * @param {ActiveWorkout} active
 * @param {Partial<Profile>} S
 * @returns {Workout}
 */
function standInWorkout(active, S) {
  return {
    id: active.id,
    date: active.date,
    start: active.start,
    end: UNKNOWN_END,
    routineId: active.routineId,
    name: active.name,
    bw: active.bw,
    unit: sanitizeUnit(active.unit || S.unit),
    entries: active.entries.map(freezeEntryPrescriptionRecord)
  }
}

/**
 * @param {Partial<Profile>} S
 * @param {Workout} workout
 * @param {boolean} logged
 * @returns {{ finished: Partial<Profile>, unit: Unit, routine: Routine | null }}
 */
function judgingContext(S, workout, logged) {
  const unit = sanitizeUnit(workout.unit || S.unit)
  const finished = logged ? { ...S, unit } : { ...S, unit, workouts: [...(S.workouts || []), workout] }
  const routineId = workout.routineId ?? S.active?.routineId ?? null
  const routine = routineId ? (S.routines || []).find(r => r.id === routineId) || null : null
  return { finished, unit, routine }
}

/**
 * @param {Entry} entry
 * @param {Partial<Profile>} finished
 * @param {Workout} workout
 * @param {Routine | null} routine
 * @param {Unit} unit
 * @param {import('./progression-stream.js').Position} at
 * @returns {ProspectiveReading}
 */
function readingFor(entry, finished, workout, routine, unit, at) {
  const catalogue = catalogueOfProfile(finished)
  const cfg = { ...defaultConfig(entry.id, catalogue), ...(entry.target || {}), id: entry.id }
  const { prescription, step, progress } = judgeNextPrescription(finished, cfg, routine, at)
  return {
    id: entry.id,
    entry,
    date: workout.date,
    routineId: workout.routineId,
    prescription,
    step,
    progress,
    unit,
    cfg,
    judged: readWorkout(entry, cfg, workout, unit, catalogue),
    prescriptionRecord: freezePrescriptionRecord(prescription)
  }
}

/**
 * @param {ActiveWorkout | null | undefined} active
 * @param {Profile | null | undefined} profile
 * @returns {ProspectivePrescription}
 */
export function readProspectivePrescription(active, profile) {
  /** @type {Partial<Profile>} */
  const S = profile && typeof profile === 'object' ? profile : {}
  /** @type {ActiveWorkout} */
  const A = active && typeof active === 'object' ? active : EMPTY_ACTIVE
  const logged = active ? (S.workouts || []).find(w => w.id === A.id) : null
  const workout = logged || standInWorkout(A, S)
  const { finished, unit, routine } = judgingContext(S, workout, !!logged)

  const items = Object.freeze(workout.entries.map((entry, index) =>
    Object.freeze(readingFor(entry, finished, workout, routine, unit, { entries: workout.entries, index }))))
  if (!logged) {
    Object.freeze(workout.entries)
    for (const entry of workout.entries) Object.freeze(entry)
    Object.freeze(workout)
  }
  const source = A.entries
  return Object.freeze({
    workout,
    items,
    milestone: (entryIdx, setIdx) => {
      const reading = items[entryIdx]
      return reading ? evaluateSetMilestone(source[entryIdx], setIdx, { reading }) : null
    },
    progressionItems: () => workoutProgressionItems(workout, S, items),
    prescriptionRecord: entryIdx => items[entryIdx]?.prescriptionRecord || null
  })
}
