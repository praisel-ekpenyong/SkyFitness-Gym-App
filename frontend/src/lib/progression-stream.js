/**
 * The Progression stream: one pure reading of a Target's sessions, in the Profile's unit, plus the
 * slot's pre-fill session. Policy lives in `progression.js`; this module only reads and matches.
 * No cache.
 */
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

/** The floor of a hold, in seconds. */
export const MIN_TIME_SEC = 5

/**
 * @typedef {{
 *   mode: LoggingMode,
 *   top: number,                  // the Target top: reps (or seconds in time mode) every planned set aims for; 0 when the Target has none
 *   allPlannedLogged: boolean,    // every planned set is present in the Entry's work sets
 *   weight: number | null,
 *   weakest: number,              // the weakest planned work set: fewest reps (or seconds), 0 for an unperformed set
 *   hit: boolean,                 // the Hit: all planned sets logged and every one reached the Target top
 *   held?: number[],
 *   best?: number,
 *   reps?: number[],
 *   firstPerformed?: boolean,
 *   count?: number,
 *   amrap?: number,
 *   date?: string,
 *   target?: Partial<Target> | null,
 *   prescriptionRecord?: PrescriptionRecord | Prescription | null,
 * }} WorkoutReading
 */

/**
 * One slot among a session's or a Routine's Targets, each carrying its exercise id, in order. An
 * exercise can hold several slots, and an Entry has no identity of its own (ADR 0032).
 * @typedef {{ targets: Array<Partial<Target>>, index: number }} Slot
 */

/**
 * The one position shape callers pass: the owner's Entries or Targets, the slot's index, and the
 * Target that will occupy a slot not yet inserted (an add, or a replacement's new Target).
 * @typedef {{
 *   entries: Array<Entry | Partial<Target>>,
 *   index: number,
 *   replacement?: Partial<Target> | null,
 * }} Position
 */

/**
 * One session of a Target's stream. The sets are the slot's performed Work sets and every number is
 * in the Profile's unit (ADR 0031).
 * @typedef {{
 *   date: string,
 *   sets: SetRow[],
 *   target: Partial<Target> | null,
 *   prescriptionRecord: PrescriptionRecord | Prescription | null,
 *   reading: WorkoutReading,
 * }} StreamWorkout
 */

/** @typedef {{ workouts: StreamWorkout[], latest: StreamWorkout | null }} Stream */

/**
 * What a Prescription asks, as a WorkoutReading carries it or `prescribedOf` reads it off an Entry.
 * @typedef {{ prescriptionRecord?: PrescriptionRecord | Prescription | null, target?: Partial<Target> | null, top?: number }} Prescribed
 */

/** @param {unknown} v @returns {number | null} */
export const positive = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

/** @param {Partial<Entry> | null | undefined} entry @returns {Prescribed} */
export const prescribedOf = entry => ({ prescriptionRecord: entry?.plan ?? null, target: entry?.target })

/** @param {Prescribed} prescribed @returns {number | null} */
export function prescribedSeconds(prescribed) {
  const record = prescribed.prescriptionRecord
  if (record && record.kind !== 'first' && record.kind !== 'off' && positive(record.sec)) return positive(record.sec)
  return positive(prescribed.target?.sec) ?? null
}

/**
 * The Prescription's rep target for an Entry or a WorkoutReading: the Prescription record's reps,
 * then the top (a WorkoutReading's `top`, else the Target's reps), then the config's reps.
 * The Milestone cue judges against it too, so the two never disagree (ADR 0018).
 * @param {Prescribed} prescribed
 * @param {Partial<Target>} cfg
 * @returns {number}
 */
export function prescribedReps(prescribed, cfg) {
  return positive(prescribed.prescriptionRecord?.reps) ?? positive(prescribed.top) ?? positive(prescribed.target?.reps) ?? positive(cfg.reps) ?? 0
}

/** @param {Prescribed} prescribed @param {Partial<Target>} target @param {number} fallbackCount @returns {number} */
export function plannedSetCount(prescribed, target, fallbackCount) {
  return positive(prescribed.prescriptionRecord?.sets) ?? positive(target.sets) ?? fallbackCount
}

/** @param {WorkoutReading} reading @param {Partial<Target>} cfg @returns {number} */
export function workoutSeconds(reading, cfg) {
  return prescribedSeconds(reading) ?? positive(cfg.sec) ?? MIN_TIME_SEC
}

/** @param {WorkoutReading} reading @returns {number} */
export function weakestPerformed(reading) {
  const held = (reading.held || []).filter(v => v > 0)
  return held.length ? Math.min(...held) : 0
}

/**
 * The reading of a hold session.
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
 * The reading of a reps or cardio session.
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
 * Read a logged Entry into a normalized progression reading.
 * @param {Entry | null | undefined} entry
 * @param {Partial<Target> | null | undefined} fallback
 * @param {Workout | ActiveWorkout | null} workout
 * @param {Unit} targetUnit
 * @param {Catalogue} catalogue - The exercises the Entry's id is looked up in.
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
 * A Prescription record in the Profile unit (ADR 0031); the stored one is never rewritten.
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
 * Whether a reading is in the slot's stream: the same Mode and Target shape (ADR 0011).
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

/** @param {Entry | Partial<Target> | null | undefined} entry @returns {Partial<Target>} */
const targetOfEntry = entry => {
  if (!entry) return {}
  const base = 'target' in entry ? (entry.target || {}) : entry
  return { ...base, id: entry.id }
}

/**
 * A Workout's Entries, or a Routine's Targets, as the Targets of their slots.
 * @param {Array<Entry | Partial<Target>>} entries
 * @returns {Array<Partial<Target>>}
 */
const slotTargets = entries => entries.map(targetOfEntry)

/**
 * The Target currently in a slot: the owner's own Entry or Target at the index. Callers that
 * replace the slot supply the replacement separately, so this never reads one.
 * @param {Position | null | undefined} at
 * @returns {Partial<Target> | null}
 */
function targetAt(at) {
  if (!at) return null
  const entry = Array.isArray(at.entries) ? at.entries[at.index] : null
  return entry ? targetOfEntry(entry) : null
}

/**
 * Build the slot list the matching reads, from the one position shape.
 * @param {Position | null | undefined} at
 * @param {Partial<Target>} fallback - The only slot's Target when no position is given.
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
 * Pick one slot's Entry among a Workout's Entries of the same stream. Slots take the Entry at
 * their own Target weight first; the rest take, in order, the Entries no slot's weight claims.
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {number[]} wanted - Each slot's Target weight, in slot order.
 * @param {number} mine - The position of the slot being read in `wanted`.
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
 * A Workout's Entry as a candidate for the slot with Target `cfg`: its Target weight, and whether it
 * is in that slot's stream (ADR 0011).
 * @param {Entry} entry
 * @param {Workout} workout
 * @param {Partial<Target>} cfg - Carrying its exercise id.
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ entry: Entry, weight: number, matches: boolean }}
 */
function candidateOf(entry, workout, cfg, unit, catalogue) {
  const target = targetIn(entry.target || null, entryUnit(entry, workout, unit), unit)
  const reading = { mode: plannedMode({ ...(entry.target || cfg), id: entry.id }, catalogue), target }
  return { entry, weight: target?.weight ?? 0, matches: inStream(reading, cfg, plannedMode(cfg, catalogue), catalogue) }
}

/** @param {Workout} workout @param {string | undefined} exId @returns {Entry[]} */
const entriesOf = (workout, exId) => (workout.entries || []).filter(e => e?.id === exId)

/**
 * The positions of the exercise's slots, the one being read included.
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @returns {number[]}
 */
const slotsOf = (exId, { targets, index }) => targets.flatMap((target, i) => (i === index || target.id === exId ? [i] : []))

/**
 * Pick the read slot's Entry among those it competes for with the `rivals` slots.
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {Slot} slot
 * @param {number[]} rivals - Slot positions, `slot.index` among them.
 * @returns {Entry | undefined}
 */
const pickAmong = (logged, { targets, index }, rivals) =>
  pickForSlot(logged, rivals.map(i => targets[i].weight ?? 0), rivals.indexOf(index))

/**
 * A Workout read against one slot's stream. Progression and row pre-filling both pick through this.
 * @param {Workout} workout
 * @param {Partial<Target>} cfg - The slot's Target, carrying its exercise id.
 * @param {Slot} slot - Without it, the only one.
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ found: boolean, entry: Entry | undefined }} Whether any Entry is in the stream, and
 *   the one this slot takes, if one is left for it.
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
 * The Entry a duplicate slot takes from a Workout when its stream was never trained: one in no other
 * slot's stream, by Target weight and then order among the slots that have none there either.
 * @param {Workout} workout
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {Entry | undefined}
 */
function unclaimedEntry(workout, exId, slot, unit, catalogue) {
  const entries = entriesOf(workout, exId)
  /** @param {Entry} entry @param {number} i */
  const inSlot = (entry, i) => candidateOf(entry, workout, slot.targets[i], unit, catalogue).matches
  const slots = slotsOf(exId, slot)
  const others = slots.filter(i => i !== slot.index)
  const spare = entries.filter(e => !others.some(i => inSlot(e, i))).map(e => candidateOf(e, workout, slot.targets[slot.index], unit, catalogue))
  const rivals = slots.filter(i => i === slot.index || !entries.some(e => inSlot(e, i)))
  return pickAmong(spare, slot, rivals)
}

/**
 * The Entry of a Workout that one slot reads (ADR 0011). A Workout with no Entry in the slot's
 * stream yields its first Entry of the exercise, which the stream filter then drops.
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
 * One Entry read in the Profile's unit, with its Target and Prescription record carried alongside
 * the computed reading (ADR 0031).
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
 * One Workout's session for the slot: its date, the slot's performed Work sets, its Target and
 * Prescription record, and the computed reading — all in the Profile's unit.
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
 * One session of the stream, with every Set and number in the Profile's unit.
 * @param {string} date
 * @param {SetRow[]} sets
 * @param {WorkoutReading} reading
 * @param {Unit} from - The unit the sets are stamped in.
 * @param {Unit} unit - The Profile's unit.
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
 * How one slot picks the past Entries that pre-fill its rows (ADR 0011). A lone slot reads its
 * stream's Entry of a Workout when that holds a performed Work set, else every Entry of the exercise.
 * @param {Partial<Profile>} S
 * @param {Partial<Target>} cfg - The slot's Target, carrying its exercise id.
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

/** @param {Workout} workout @returns {number} */
const startOf = workout => {
  const t = workoutTimestamp(workout)
  return Number.isFinite(t) ? t : 0
}

/** @param {Workout} a @param {Workout | null} b @returns {boolean} */
const isLater = (a, b) => {
  if (!b) return true
  const da = String(a.date ?? '')
  const db = String(b.date ?? '')
  if (da !== db) return da > db
  return startOf(a) >= startOf(b)
}

/**
 * One Workout's session from the Entries the slot picks: the first performed Entry's Target and
 * reading, with every picked Entry's performed Work sets, in the Profile's unit.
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
 * Read the Target's sessions for judgement, in the Profile's unit, and the latest session.
 * Judgement reads the whole Training log: a stream is the Target's shape, not a Routine (ADR 0011),
 * so `routineId` is accepted for the shared option shape but does not scope this reading.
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
 * The Target a replacement gives its slot: the slot's own Target when it already holds the exercise,
 * else the picked exercise's id alone (ADR 0011).
 * @param {Position} at
 * @param {string} exId
 * @returns {Partial<Target>}
 */
function replacementTarget(at, exId) {
  const held = targetAt(at)
  return held?.id === exId ? { ...held, id: exId } : { id: exId }
}

/**
 * The latest session that gives the slot a performed Work set, or null (ADR 0011). This is the
 * second reading over the Target's sessions: it keeps pre-fill's documented divergence from
 * judgement, scoping a duplicate slot to its own stream and a Routine to its own history.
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
 * The session a replacement seeds from (ADR 0011): the latest session that gives the replacing
 * exercise a performed Work set, read through the slot it will occupy. A slot that already holds
 * the exercise keeps its own Target and stream; a different exercise reads a performed Entry
 * outside the other slots' streams rather than their history. Returns null when no session qualifies.
 * @param {Partial<Profile>} S
 * @param {{ exId: string, routineId?: string | null, at: Position | null | undefined }} options
 * @returns {StreamWorkout | null}
 */
export function replacementOf(S, { exId, routineId, at }) {
  if (!at) return null
  const target = replacementTarget(at, exId)
  return prefillOf(S, { target, routineId, at: { ...at, replacement: target } })
}