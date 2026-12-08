/**
 * Prospective Prescription: one pure reading behind one entry point (ADR 0037).
 *
 * It takes the Active workout and the Profile — never the store, a clock, a cache or a registry —
 * and returns one immutable value: the canonical as-if-finished Workout and one reading per Entry, in
 * Entry order.
 */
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
 * @property {string} id - Exercise id. Not an Entry key: a Workout can hold an exercise twice.
 * @property {Entry} entry - The Entry in the canonical Workout.
 * @property {string} date - The canonical Workout's day key.
 * @property {string | null} routineId - The canonical Workout's Routine id, the cue's policy source.
 * @property {Prescription} prescription - The one Progression judgement.
 * @property {PrescriptionRecord | null} prescriptionRecord - The frozen record the boundary would write next.
 * @property {Unit} unit - The Active workout's unit.
 * @property {Target} cfg - The config the judgement used.
 * @property {ReturnType<typeof readWorkout>} judged - The one Hit rule's reading of this Entry.
 * @property {number} progress - Rep progress or hold-aim progress, when the Prescription holds at the same working value.
 * @property {number} step - Load or hold increase as delivered, when the Prescription advances.
 */

/**
 * @typedef {Object} ProspectivePrescription
 * @property {Workout} workout - Canonical as-if-finished Workout (duration still unknown).
 * @property {readonly ProspectiveReading[]} items - One reading per Entry: `items[i]` reads
 *   `workout.entries[i]`. An Entry has no identity of its own (ADR 0032), so position is the key.
 * @property {(entryIdx: number, setIdx: number) => ReturnType<typeof evaluateSetMilestone>} milestone -
 *   The Milestone cue for one Set of the Entry at `entryIdx`, or null.
 * @property {() => ReturnType<typeof workoutProgressionItems>} progressionItems - The Progression
 *   summary: one descriptor per trained Entry.
 * @property {(entryIdx: number) => PrescriptionRecord | null} prescriptionRecord - The Prescription record the
 *   Session boundary writes on the Entry at `entryIdx`.
 */

/** The value standing in for a Workout end that is not yet known. */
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
 * Copy an Entry so freezing the reading never freezes the caller's Active workout. The boundary
 * calls the reading inside a store action, where entries may be proxy drafts that structuredClone
 * cannot copy; a top-level spread is enough because the reading freezes only the top level.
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
 * The canonical as-if-finished Workout, carrying the Active workout's own day, routine and unit
 * and every Entry. Only the Session boundary supplies the real end clock (ADR 0037).
 *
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
 * What every Entry is judged against: the Profile as if the session had just ended, with the
 * canonical Workout in the Training log and read in its unit (also after the Session boundary has
 * logged it), and the Routine behind the session (ADR 0037).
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
 * @param {Partial<Profile>} finished - The Profile as if the session had just ended.
 * @param {Workout} workout
 * @param {Routine | null} routine
 * @param {Unit} unit - The Workout's unit, else the Profile's.
 * @param {import('./progression-stream.js').Position} at - This Entry among the Workout's Entries.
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
 * Read the one Prospective Prescription for an in-progress session.
 *
 * @param {ActiveWorkout | null | undefined} active
 * @param {Profile | null | undefined} profile
 * @returns {ProspectivePrescription}
 */
export function readProspectivePrescription(active, profile) {
  /** @type {Partial<Profile>} */
  const S = profile && typeof profile === 'object' ? profile : {}
  /** @type {ActiveWorkout} */
  const A = active && typeof active === 'object' ? active : EMPTY_ACTIVE
  // Prefer the Workout the Session boundary already wrote; otherwise derive one from the Active workout.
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
  // The cue reads the Sets on the caller's own Entry, also once the boundary has logged a Workout.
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
