import { catalogueOfProfile } from './catalogue.js'
import {
  plannedMode, isBodyweight, isPerformed, workSets, doneWorkSets, hasWorkSet,
} from './set-row.js'
import { resolveSetWeight, targetIn, entryUnit, normalizeWeight, setIn, profileUnit } from './units.js'
import { workoutTimestamp } from './dates.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./types.js').Prescription} Prescription */
/** @typedef {import('./types.js').PrescriptionRecord} PrescriptionRecord */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

export const MIN_TIME_SEC = 5

/** @typedef {{
  mode: LoggingMode,
  top: number,
  allPlannedLogged: boolean,
  weight: number | null,
  weakest: number,
  hit: boolean,
  held?: number[],
  best?: number,
  reps?: number[],
  firstPerformed?: boolean,
  count?: number,
  amrap?: number,
  date?: string,
  target?: Partial<Target> | null,
  prescriptionRecord?: PrescriptionRecord | Prescription | null,
}} WorkoutReading */

/** @typedef {{ targets: Array<Partial<Target>>, index: number }} Slot */

/** @typedef {{
  entries: Array<Entry | Partial<Target>>,
  index: number,
  replacement?: Partial<Target> | null,
}} Position */

/** @typedef {{
  date: string,
  sets: SetRow[],
  target: Partial<Target> | null,
  prescriptionRecord: PrescriptionRecord | Prescription | null,
  reading: WorkoutReading,
}} StreamWorkout */

/** @typedef {{ workouts: StreamWorkout[], latest: StreamWorkout | null }} Stream */

/** @typedef {{ prescriptionRecord?: PrescriptionRecord | Prescription | null, target?: Partial<Target> | null, top?: number }} Prescribed */

/**
 * @param {unknown} v
 * @returns {number | null}
 */
export const positive = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

/**
 * @param {Partial<Entry> | null | undefined} entry
 * @returns {Prescribed}
 */
export const prescribedOf = entry => ({ prescriptionRecord: entry?.plan ?? null, target: entry?.target })

/**
 * @param {Prescribed} prescribed
 * @returns {number | null}
 */
export function prescribedSeconds(prescribed) {
  const record = prescribed.prescriptionRecord
  if (record && record.kind !== 'first' && record.kind !== 'off' && positive(record.sec)) return positive(record.sec)
  return positive(prescribed.target?.sec) ?? null
}

/**
 * @param {Prescribed} prescribed
 * @param {Partial<Target>} cfg
 * @returns {number}
 */
export function prescribedReps(prescribed, cfg) {
  return positive(prescribed.prescriptionRecord?.reps) ?? positive(prescribed.top) ?? positive(prescribed.target?.reps) ?? positive(cfg.reps) ?? 0
}

/**
 * @param {Prescribed} prescribed
 * @param {Partial<Target>} target
 * @param {number} fallbackCount
 * @returns {number}
 */
export function plannedSetCount(prescribed, target, fallbackCount) {
  return positive(prescribed.prescriptionRecord?.sets) ?? positive(target.sets) ?? fallbackCount
}

/**
 * @param {WorkoutReading} reading
 * @param {Partial<Target>} cfg
 * @returns {number}
 */
export function workoutSeconds(reading, cfg) {
  return prescribedSeconds(reading) ?? positive(cfg.sec) ?? MIN_TIME_SEC
}

/**
 * @param {WorkoutReading} reading
 * @returns {number}
 */
export function weakestPerformed(reading) {
  const held = (reading.held || []).filter(v => v > 0)
  return held.length ? Math.min(...held) : 0
}

/**
 * @param {LoggingMode} mode
 * @param {Partial<Target>} target
 * @param {SetRow[]} plannedSets
 * @param {number | null} performedWeight
 * @param {boolean} allPlannedLogged
 * @returns {WorkoutReading}
 */
function timeReading(mode, target, plannedSets, performedWeight, allPlannedLogged) {
  const top = target.sec || 0
  const held = plannedSets.map(s => (isPerformed(s) ? (s.sec || 0) : 0))
  return {
    mode, top, held, allPlannedLogged,
    weight: performedWeight || 0,
    best: Math.max(0, ...held),
    weakest: held.length ? Math.min(...held) : 0,
    hit: top > 0 && allPlannedLogged && held.length > 0 && held.every(h => h >= top)
  }
}

/**
 * @param {LoggingMode} mode
 * @param {Partial<Target>} target
 * @param {SetRow[]} plannedSets
 * @param {number | null} performedWeight
 * @param {boolean} allPlannedLogged
 * @returns {WorkoutReading}
 */
function repsReading(mode, target, plannedSets, performedWeight, allPlannedLogged) {
  const top = target.reps || 0
  const reps = plannedSets.map(s => (isPerformed(s) ? (s.r || 0) : 0))
  return {
    mode, top, reps, allPlannedLogged,
    firstPerformed: isPerformed(plannedSets[0]),
    weight: performedWeight,
    count: plannedSets.length,
    weakest: reps.length ? Math.min(...reps) : 0,
    amrap: reps.length ? reps[reps.length - 1] : 0,
    hit: top > 0 && allPlannedLogged && reps.length > 0 && reps.every(r => r >= top)
  }
}

/**
 * @param {Entry | null | undefined} entry
 * @param {Partial<Target> | null | undefined} fallback
 * @param {Workout | ActiveWorkout | null} workout
 * @param {Unit} targetUnit
 * @param {Catalogue} catalogue
 * @returns {WorkoutReading}
 */
export function readWorkout(entry, fallback, workout, targetUnit, catalogue) {
  const target = (entry && entry.target) || fallback || {}
  const mode = plannedMode({ ...target, id: entry?.id }, catalogue)
  const sets = workSets(entry)
  const planned = plannedSetCount(prescribedOf(entry), target, sets.length)
  const plannedSets = sets.slice(0, planned)
  const allPlannedLogged = sets.length >= planned
  const performed = plannedSets.filter(isPerformed)
  const performedWeight = performed.length
    ? Math.max(0, ...performed.map(s => resolveSetWeight(s, entry, workout, targetUnit)))
    : null
  return mode === 'time'
    ? timeReading(mode, target, plannedSets, performedWeight, allPlannedLogged)
    : repsReading(mode, target, plannedSets, performedWeight, allPlannedLogged)
}

/**
 * @param {PrescriptionRecord | Prescription | null | undefined} record
 * @param {Unit} from
 * @param {Unit} to
 * @returns {PrescriptionRecord | Prescription | null | undefined}
 */
function prescriptionRecordIn(record, from, to) {
  if (!record || typeof record.weight !== 'number' || !Number.isFinite(record.weight) || record.weight === 0) return record
  const weight = normalizeWeight(record.weight, from, to)
  return weight === record.weight ? record : { ...record, weight }
}

/**
 * @param {Pick<WorkoutReading, 'mode' | 'target'>} reading
 * @param {Partial<Target>} cfg
 * @param {LoggingMode} mode
 * @param {Catalogue} catalogue
 * @returns {boolean}
 */
function inStream(reading, cfg, mode, catalogue) {
  if (reading.mode !== mode) return false
  const target = reading.target || {}
  const bodyweight = mode === 'reps' && isBodyweight(cfg, catalogue) && (cfg.weight === 0 || cfg.weight == null)
  if (!bodyweight) {
    const wantTop = positive(mode === 'time' ? cfg.sec : cfg.reps)
    const haveTop = positive(mode === 'time' ? target.sec : target.reps)
    if (wantTop != null && haveTop != null && haveTop !== wantTop) return false
  }
  const wantSets = positive(cfg.sets)
  const haveSets = positive(target.sets)
  if (wantSets != null && haveSets != null && haveSets !== wantSets) return false
  return true
}

/**
 * @param {Entry | Partial<Target> | null | undefined} entry
 * @returns {Partial<Target>}
 */
const targetOfEntry = entry => {
  if (!entry) return {}
  const base = 'target' in entry ? (entry.target || {}) : entry
  return { ...base, id: entry.id }
}

/**
 * @param {Array<Entry | Partial<Target>>} entries
 * @returns {Array<Partial<Target>>}
 */
const slotTargets = entries => entries.map(targetOfEntry)

/**
 * @param {Position | null | undefined} at
 * @returns {Partial<Target> | null}
 */
function targetAt(at) {
  if (!at) return null
  const entry = Array.isArray(at.entries) ? at.entries[at.index] : null
  return entry ? targetOfEntry(entry) : null
}

/**
 * @param {Position | null | undefined} at
 * @param {Partial<Target>} fallback
 * @returns {Slot}
 */
function slotOfPosition(at, fallback) {
  if (!at) return { targets: [fallback], index: 0 }
  const entries = Array.isArray(at.entries) ? at.entries : []
  const index = Number.isInteger(at.index) ? at.index : 0
  const targets = slotTargets(entries)
  if (at.replacement) targets[index] = at.replacement
  return { targets, index }
}

/**
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {number[]} wanted
 * @param {number} mine
 * @returns {Entry | undefined}
 */
function pickForSlot(logged, wanted, mine) {
  const taken = new Set()
  const matched = wanted.map(weight => {
    const hit = logged.find(c => !taken.has(c) && c.weight === weight)
    if (hit) taken.add(hit)
    return hit
  })
  const own = matched[mine]
  if (own) return own.entry
  const spare = logged.filter(c => !wanted.includes(c.weight))
  const waiting = matched.slice(0, mine).filter(hit => !hit).length
  return spare[waiting]?.entry
}

/**
 * @param {Entry} entry
 * @param {Workout} workout
 * @param {Partial<Target>} cfg
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ entry: Entry, weight: number, matches: boolean }}
 */
function candidateOf(entry, workout, cfg, unit, catalogue) {
  const target = targetIn(entry.target || null, entryUnit(entry, workout, unit), unit)
  const reading = { mode: plannedMode({ ...(entry.target || cfg), id: entry.id }, catalogue), target }
  return { entry, weight: target?.weight ?? 0, matches: inStream(reading, cfg, plannedMode(cfg, catalogue), catalogue) }
}

/**
 * @param {Workout} workout
 * @param {string | undefined} exId
 * @returns {Entry[]}
 */
const entriesOf = (workout, exId) => (workout.entries || []).filter(e => e?.id === exId)

/**
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @returns {number[]}
 */
const slotsOf = (exId, { targets, index }) => targets.flatMap((target, i) => (i === index || target.id === exId ? [i] : []))

/**
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {Slot} slot
 * @param {number[]} rivals
 * @returns {Entry | undefined}
 */
const pickAmong = (logged, { targets, index }, rivals) =>
  pickForSlot(logged, rivals.map(i => targets[i].weight ?? 0), rivals.indexOf(index))

/**
 * @param {Workout} workout
 * @param {Partial<Target>} cfg
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ found: boolean, entry: Entry | undefined }}
 */
function readStream(workout, cfg, slot, unit, catalogue) {
  const logged = entriesOf(workout, cfg.id).map(e => candidateOf(e, workout, cfg, unit, catalogue)).filter(c => c.matches)
  if (!logged.length) return { found: false, entry: undefined }
  const at = slot ?? { targets: [cfg], index: 0 }
  const mode = plannedMode(cfg, catalogue)
  const peers = slotsOf(cfg.id, at).filter(i => {
    const target = at.targets[i]
    return i === at.index || inStream({ mode: plannedMode(target, catalogue), target }, cfg, mode, catalogue)
  })
  return { found: true, entry: pickAmong(logged, at, peers) }
}

/**
 * @param {Workout} workout
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {Entry | undefined}
 */
function unclaimedEntry(workout, exId, slot, unit, catalogue) {
  const entries = entriesOf(workout, exId)
  /**
   * @param {Entry} entry
   * @param {number} i
   */
  const inSlot = (entry, i) => candidateOf(entry, workout, slot.targets[i], unit, catalogue).matches
  const slots = slotsOf(exId, slot)
  const others = slots.filter(i => i !== slot.index)
  const spare = entries.filter(e => !others.some(i => inSlot(e, i))).map(e => candidateOf(e, workout, slot.targets[slot.index], unit, catalogue))
  const rivals = slots.filter(i => i === slot.index || !entries.some(e => inSlot(e, i)))
  return pickAmong(spare, slot, rivals)
}

/**
 * @param {Workout} workout
 * @param {string | undefined} exId
 * @param {Partial<Target> | null | undefined} cfg
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {Entry | undefined}
 */
function entryForSlot(workout, exId, cfg, slot, unit, catalogue) {
  const first = entriesOf(workout, exId)[0]
  if (!cfg) return first
  const { found, entry } = readStream(workout, { ...cfg, id: exId }, slot, unit, catalogue)
  return found ? entry : first
}

/**
 * @param {Entry} entry
 * @param {Workout} workout
 * @param {Partial<Target>} fallback
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {WorkoutReading}
 */
function readingOf(entry, workout, fallback, unit, catalogue) {
  const from = entryUnit(entry, workout, unit)
  return {
    date: workout.date,
    ...readWorkout(entry, fallback, workout, unit, catalogue),
    target: targetIn(entry.target || null, from, unit),
    prescriptionRecord: prescriptionRecordIn(entry?.plan ?? null, from, unit),
  }
}

/**
 * @param {Workout} workout
 * @param {Entry} entry
 * @param {WorkoutReading} reading
 * @param {Unit} unit
 * @returns {StreamWorkout}
 */
function streamWorkoutOf(workout, entry, reading, unit) {
  const from = entryUnit(entry, workout, unit)
  return streamWorkout(workout.date, doneWorkSets(entry), reading, from, unit)
}

/**
 * @param {string} date
 * @param {SetRow[]} sets
 * @param {WorkoutReading} reading
 * @param {Unit} from
 * @param {Unit} unit
 * @returns {StreamWorkout}
 */
function streamWorkout(date, sets, reading, from, unit) {
  return {
    date,
    sets: sets.map(set => setIn(set, from, unit)),
    target: reading.target ?? null,
    prescriptionRecord: reading.prescriptionRecord ?? null,
    reading,
  }
}

/**
 * @param {Partial<Profile>} S
 * @param {Partial<Target>} cfg
 * @param {string | null | undefined} routineId
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {(workout: Workout) => Entry[]}
 */
function prefillEntriesFor(S, cfg, routineId, slot, unit, catalogue) {
  /** @param {Entry | undefined} entry */
  const only = entry => (entry ? [entry] : [])
  /** @param {Workout} workout */
  const streamEntry = workout => readStream(workout, cfg, slot, unit, catalogue).entry

  if (slotsOf(cfg.id, slot).length === 1) {
    return workout => {
      const entry = streamEntry(workout)
      return entry && hasWorkSet(entry) ? [entry] : entriesOf(workout, cfg.id)
    }
  }
  const trained = (S.workouts || []).some(w => (!routineId || w?.routineId === routineId)
    && (w?.entries || []).some(e => e?.id === cfg.id && hasWorkSet(e) && candidateOf(e, w, cfg, unit, catalogue).matches))
  return trained
    ? workout => only(streamEntry(workout))
    : workout => only(unclaimedEntry(workout, cfg.id, slot, unit, catalogue))
}

/**
 * @param {Workout} workout
 * @returns {number}
 */
const startOf = workout => {
  const t = workoutTimestamp(workout)
  return Number.isFinite(t) ? t : 0
}

/**
 * @param {Workout} a
 * @param {Workout | null} b
 * @returns {boolean}
 */
const isLater = (a, b) => {
  if (!b) return true
  const da = String(a.date ?? '')
  const db = String(b.date ?? '')
  if (da !== db) return da > db
  return startOf(a) >= startOf(b)
}

/**
 * @param {Workout} workout
 * @param {Entry[]} entries
 * @param {Partial<Target>} fallback
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {StreamWorkout | null}
 */
function workoutFromEntries(workout, entries, fallback, unit, catalogue) {
  /** @type {Entry | null} */
  let first = null
  /** @type {SetRow[]} */
  let sets = []
  for (const entry of entries) {
    const performed = doneWorkSets(entry)
    if (!performed.length) continue
    if (!first) first = entry
    sets = sets.concat(performed)
  }
  if (!first) return null
  const reading = readingOf(first, workout, fallback, unit, catalogue)
  const from = entryUnit(first, workout, unit)
  return streamWorkout(workout.date, sets, reading, from, unit)
}

/**
 * @param {Partial<Profile>} S
 * @param {{ target: Partial<Target>, routineId?: string | null, at?: Position | null }} options
 * @returns {Stream}
 */
export function streamOf(S, { target, at }) {
  const unit = profileUnit(S)
  const catalogue = catalogueOfProfile(S)
  const slot = slotOfPosition(at, target)
  const mode = plannedMode(target, catalogue)
  /** @type {StreamWorkout[]} */
  const workouts = []
  for (const workout of S.workouts || []) {
    const entry = entryForSlot(workout, target.id, target, slot, unit, catalogue)
    if (!entry || !workSets(entry).length) continue
    const reading = readingOf(entry, workout, target, unit, catalogue)
    if (!inStream(reading, target, mode, catalogue)) continue
    workouts.push(streamWorkoutOf(workout, entry, reading, unit))
  }
  return { workouts, latest: workouts[workouts.length - 1] ?? null }
}
/**
 * @param {Position} at
 * @param {string} exId
 * @returns {Partial<Target>}
 */
function replacementTarget(at, exId) {
  const held = targetAt(at)
  return held?.id === exId ? { ...held, id: exId } : { id: exId }
}

/**
 * @param {Partial<Profile>} S
 * @param {{ target: Partial<Target>, routineId?: string | null, at?: Position | null }} options
 * @returns {StreamWorkout | null}
 */
export function prefillOf(S, { target, routineId, at }) {
  const unit = profileUnit(S)
  const catalogue = catalogueOfProfile(S)
  const slot = slotOfPosition(at, target)
  const pick = prefillEntriesFor(S, target, routineId, slot, unit, catalogue)
  /** @type {StreamWorkout | null} */
  let latest = null
  /** @type {Workout | null} */
  let latestWorkout = null
  for (const workout of S.workouts || []) {
    if (!workout || (routineId && workout.routineId !== routineId)) continue
    const read = workoutFromEntries(workout, pick(workout), target, unit, catalogue)
    if (read && isLater(workout, latestWorkout)) {
      latest = read
      latestWorkout = workout
    }
  }
  return latest
}

/**
 * @param {Partial<Profile>} S
 * @param {{ exId: string, routineId?: string | null, at: Position | null | undefined }} options
 * @returns {StreamWorkout | null}
 */
export function replacementOf(S, { exId, routineId, at }) {
  if (!at) return null
  const target = replacementTarget(at, exId)
  return prefillOf(S, { target, routineId, at: { ...at, replacement: target } })
}