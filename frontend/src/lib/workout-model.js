
import { catalogueOf } from './catalogue.js'
import { best, lastExerciseWorkout, lastExerciseWorkoutInRoutine } from './training-log.js'
import { replacementPick, slotTargets, policyFor, defaultBottomReps } from './progression.js'
import {
  plannedMode,
  makeRow,
  ROW_DEFAULTS,
  SETS_DEFAULTS,
  isPerformed,
  workSets,
  doneWorkSets,
  isBodyweight,
  isPerSide,
} from './set-row.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */
/** @typedef {import('./progression.js').Slot} Slot */


/** @type {readonly LoggingMode[]} */
const EVERY_MODE = ['reps', 'time', 'cardio']
/**
 * Which Modes carry each Target field. An empty list marks a field that stays out of a
 * Target's carried fields. Typed by `keyof Target`, so typecheck fails until a new field is listed.
 * @type {Readonly<Record<keyof Target, readonly LoggingMode[]>>}
 */
const FIELD_MODES = {
  id: EVERY_MODE,
  sets: EVERY_MODE,
  mode: EVERY_MODE,
  bodyweight: EVERY_MODE,
  rest: EVERY_MODE,
  sg: EVERY_MODE,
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
  rowId: [],
  name: [],
  n: [],
}
/**
 * The fields of `target` that a Mode carries, without the absent ones. Value rules stay with the caller.
 * @param {Partial<Record<keyof Target, unknown>>} target
 * @param {LoggingMode} mode
 * @returns {Target}
 */
export const pickTargetFields = (target, mode) => /** @type {Target} */ (Object.fromEntries(
  Object.entries(target).filter(([key, value]) => value != null && FIELD_MODES[/** @type {keyof Target} */ (key)]?.includes(mode))
))
/**
 * The number in a field, or null when the field holds none.
 * @param {unknown} v
 * @returns {number | null}
 */
const typedNumber = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
/**
 * A count: a 0 becomes 1, the nearest valid value; only a missing one takes `fallback`.
 * @param {unknown} v
 * @param {number} fallback
 * @returns {number}
 */
const countOr = (v, fallback) => { const n = typedNumber(v); return n === null ? fallback : Math.max(1, Math.round(n)) }

/** @param {unknown} v @returns {number | undefined} */
const positiveOrUndefined = v => (Number(v) > 0 ? Number(v) : undefined)
/**
 * The bottom of a rep range, clamped to [1, reps]; a missing one takes the default bottom.
 * @param {unknown} repsMin
 * @param {number} reps
 * @returns {number}
 */
const bottomRepsWithin = (repsMin, reps) => Math.min(reps, Math.max(1, Math.round(Number(repsMin)) || Math.max(1, defaultBottomReps(reps))))
/**
 * The top of a rep range, raised to at least `reps`; undefined when none is set.
 * @param {unknown} repsMax
 * @param {number} reps
 * @returns {number | undefined}
 */
const topRepsAtLeast = (repsMax, reps) => (Number(repsMax) > 0 ? Math.max(reps, Math.round(Number(repsMax))) : undefined)

/**
 * The valid Target for a typed or imported one: the value rules the exercise-config sheet and Plan-file import share.
 * Per-side reps round up to even; `repsMin` is clamped to [1, reps] under double progression only; `repsMax` stays
 * only for unloaded bodyweight and is raised to at least `reps`; weight and speed are not negative; the note is clean.
 * Carries only the fields of `mode`, and never `id`.
 * @param {Partial<Target> & { id: string }} cfg - The Target to clean; `id` finds the exercise in `catalogue`.
 * @param {LoggingMode} mode
 * @param {Catalogue} catalogue
 * @param {import('./types.js').Routine | null} [routine] - The Routine whose progression the Target follows when it sets none.
 * @returns {Target}
 */
export function cleanTarget(cfg, mode, catalogue, routine) {
  const cardio = mode === 'cardio'
  const bodyweight = !cardio && isBodyweight(cfg, catalogue)
  const typed = countOr(cfg.reps, ROW_DEFAULTS.reps.reps)
  const perSide = isPerSide(cfg)
  const reps = perSide ? Math.ceil(typed / 2) * 2 : typed
  const weight = Math.max(0, Number(cfg.weight) || 0)
  const double = mode === 'reps' && policyFor(cfg, routine, 'reps') === 'double'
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
    repsMin: double ? bottomRepsWithin(cfg.repsMin, reps) : undefined,
    repsMax: bodyweight && !(weight > 0) ? topRepsAtLeast(cfg.repsMax, reps) : undefined,
    rest: ownRest(cfg),
    notes: cleanNote(cfg.notes),
  }, mode)
}
/** The Rest durations, in seconds, that Settings and an exercise's config offer. */
export const REST_CHOICES = Object.freeze([60, 90, 120, 150, 180])
/**
 * An exercise's own Rest duration in seconds, or null when it follows the Profile's (ADR 0029).
 * @param {Partial<Target> | null | undefined} cfg - A Target (`ExCfg`).
 * @returns {number | null}
 */
export const ownRest = cfg => (cfg?.rest != null && Number.isFinite(cfg.rest) && cfg.rest > 0 ? cfg.rest : null)

/**
 * Says whether an index points at one of a workout's or Routine's Entries.
 * @param {readonly unknown[] | null | undefined} entries - The Entries; anything but an array has none.
 * @param {unknown} idx - Candidate index; only a whole number within 0..length-1 counts.
 * @returns {boolean} True when `entries[idx]` is an Entry slot.
 */
export const isEntryIndex = (entries, idx) =>
  Array.isArray(entries) && typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < entries.length

/**
 * The Active workout of a Profile that `act` has already checked has one (ADR 0032).
 * @param {import('./types.js').Profile} S
 * @returns {import('./types.js').ActiveWorkout}
 */
export const liveActive = S => /** @type {import('./types.js').ActiveWorkout} */ (S.active)

/**
 * Default Target configuration for an exercise id and optional mode.
 * @param {string} id
 * @param {Catalogue} catalogue - The exercises the id is looked up in when no mode is given.
 * @param {LoggingMode} [mode]
 * @returns {Target}
 */
export function defaultConfig(id, catalogue, mode) {
  const m = mode || plannedMode({ id }, catalogue)
  if (m === 'cardio') return { sets: SETS_DEFAULTS.cardio, min: ROW_DEFAULTS.cardio.min, speed: ROW_DEFAULTS.cardio.speed }
  if (m === 'time') return { sets: SETS_DEFAULTS.time, sec: ROW_DEFAULTS.time.sec, weight: ROW_DEFAULTS.time.weight, mode: 'time' }
  return { sets: SETS_DEFAULTS.reps, reps: ROW_DEFAULTS.reps.reps, weight: ROW_DEFAULTS.reps.weight, mode: 'reps' }
}

/**
 * Build a freestyle entry config seeded from the exercise's last logged target.
 *
 * @param {Profile} S - App state holding the workouts history.
 * @param {Target} cfg - Fresh exercise config providing defaults and id.
 * @returns {Target} Copy of cfg overlaid with the last target, keeping cfg.id and at least one set.
 */
export function freestyleConfig(S, cfg) {
  const last = lastExerciseWorkout(S, cfg.id)
  if (!last) return { ...cfg }
  return {
    ...cfg,
    ...(last.target || {}),
    id: cfg.id,
    sets: Math.max(1, last.sets.length)
  }
}

/**
 * Build initial SetRows for an Entry based on history and Target config.
 * @param {Profile} S
 * @param {Target} cfg
 * @param {{ routineId?: string | null, preferLast?: boolean, seedWeightOnly?: boolean, pick?: (workout: Workout) => Entry[] }} [options] -
 *   `pick` chooses the past Entries that seed the rows (see `prefillPick`); without it, all of the exercise's.
 * @returns {SetRow[]}
 */
export function buildSets(S, cfg, options = {}) {
  const routineId = options.routineId || null
  const last = lastExerciseWorkoutInRoutine(S, cfg.id, routineId, options.pick)
  const n = Math.max(1, cfg.sets || 1)
  const mode = plannedMode(cfg, catalogueOf(S.customEx))
  const preferLast = !!options.preferLast
  const seedWeightOnly = !!options.seedWeightOnly
  // Best spans every slot, so it seeds nothing for a slot with no history of its own.
  const useExWeights = !routineId && (!!last || !lastExerciseWorkout(S, cfg.id))
  /** @type {SetRow[]} */
  const sets = []
  /** @param {number} i @returns {SetRow | null} */
  const prevAt = i => (last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null)

  if (mode === 'cardio') {
    for (let i = 0; i < n; i++) {
      const prev = prevAt(i)
      sets.push(makeRow('cardio', cfg, { prev }))
    }
    return sets
  }
  if (mode === 'time') {
    for (let i = 0; i < n; i++) {
      const prev = prevAt(i)
      const usable = prev && (prev.sec ?? 0) > 0 ? prev : null
      const carried = seedWeightOnly && usable ? { w: usable.w } : usable
      sets.push(makeRow('time', cfg, { prev: carried }))
    }
    return sets
  }
  const bestWeight = useExWeights ? best(S, cfg.id) : 0
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && (prev.r ?? 0) > 0 ? prev : null
    const w = preferLast && usable ? usable.w : (bestWeight > 0 ? bestWeight : (usable ? usable.w : cfg.weight))
    const r = seedWeightOnly ? cfg.reps : (usable ? usable.r : cfg.reps)
    const row = makeRow('reps', { ...cfg, reps: r, weight: w }, { prev: null })
    sets.push(row)
  }
  return sets
}

/**
 * Count every completed set in a workout, warm-ups included.
 * Not a metric: lifter-facing set counts read Work sets through the Workout summary (`workout-summary.js`).
 * The Active workout uses this to ask whether anything at all was performed.
 *
 * @param {Workout | ActiveWorkout | null | undefined} w - Workout with an entries array of set rows; nullish yields 0.
 * @returns {number} Number of performed sets (truthy `done`), including warm-ups.
 */
export function setsDone(w) {
  let n = 0
  ;(w?.entries || []).forEach(e => (e.sets || []).forEach(s => { if (isPerformed(s)) n++ }))
  return n
}

/** @param {{ entries?: Entry[] } | null | undefined} w @returns {number} */
export function workSetsDone(w) {
  return (w?.entries || []).reduce((n, e) => n + doneWorkSets(e).length, 0)
}

/**
 * @param {Entry | Entry[] | null | undefined} entryOrEntries
 * @param {number | null} [idx]
 * @returns {boolean}
 */
export const hasWork = (entryOrEntries, idx) => {
  const entry = Array.isArray(entryOrEntries) ? (idx == null ? undefined : entryOrEntries[idx]) : entryOrEntries
  return workSets(entry).some(set => !isPerformed(set))
}

/** @param {Entry | null | undefined} entry @returns {boolean} */
export function isExerciseDone(entry) {
  if (!entry || !Array.isArray(entry.sets)) return false
  return !hasWork(entry)
}

/** @param {{ entries?: Entry[] } | null | undefined} A */
export function sessionProgress(A) {
  const entries = A?.entries || []
  const total = entries.reduce((n, e) => n + workSets(e).length, 0)
  const done = workSetsDone(A)
  const exDone = entries.filter(isExerciseDone).length
  const exTotal = entries.length
  return { done, total, remaining: total - done, exDone, exTotal, allDone: exTotal > 0 && exDone === exTotal }
}

/**
 * Resolve the replaced slot from an active-session entry list or an index into the Routine or Active workout.
 * @param {Profile} S
 * @param {string | null | undefined} routineId
 * @param {number | { entries: Entry[], index: number } | null} slot
 * @returns {Slot | undefined}
 */
function replacementSlot(S, routineId, slot) {
  if (slot && typeof slot === 'object') {
    const targets = slotTargets(slot.entries)
    return isEntryIndex(targets, slot.index) ? { targets, index: slot.index } : undefined
  }
  if (typeof slot !== 'number') return undefined
  const targets = routineId
    ? (S.routines || []).find(r => r.id === routineId)?.ex
    : (S.active?.entries ? slotTargets(S.active.entries) : undefined)
  return isEntryIndex(targets, slot)
    ? { targets: /** @type {Array<Partial<Target>>} */ (targets), index: slot }
    : undefined
}

/**
 * Build a Target seed when replacing an exercise in a Routine or ActiveWorkout.
 * With a Routine, only that Routine's history seeds, else the default config (ADR 0011);
 * without one, the last session seeds, with Best over the weight for loaded exercises.
 * @param {Profile} S
 * @param {string} exId
 * @param {string | null | undefined} routineId
 * @param {number | null | undefined} setsCount
 * @param {number | { entries: Entry[], index: number } | null} slot
 * @returns {Target}
 */
export function seedForReplacement(S, exId, routineId, setsCount, slot) {
  const catalogue = catalogueOf(S.customEx)
  const base = defaultConfig(exId, catalogue)
  const at = replacementSlot(S, routineId, slot)
  const pick = at ? replacementPick(S, exId, routineId, at) : undefined
  const last = pick || routineId ? lastExerciseWorkoutInRoutine(S, exId, routineId, pick) : lastExerciseWorkout(S, exId)
  const duplicate = !!at && at.targets.some((target, i) => i !== at.index && target?.id === exId)
  const bestWeight = routineId || duplicate ? 0 : best(S, exId)
  const seed = {
    ...base,
    ...(last?.target || {}),
    ...(bestWeight > 0 && !isBodyweight({ id: exId }, catalogue) ? { weight: bestWeight } : {}),
    sets: setsCount ?? base.sets,
  }
  delete seed.notes
  return seed
}

/**
 * Trim and bound an exercise note to 500 characters, returning undefined when blank.
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function cleanNote(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed.slice(0, 500) : undefined
}

