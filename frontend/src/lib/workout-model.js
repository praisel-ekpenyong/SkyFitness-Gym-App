
import { catalogueOf } from './catalogue.js'
import { best, lastSession, lastSessionInRoutine } from './training-log.js'
import {
  plannedMode,
  makeRow,
  ROW_DEFAULTS,
  SETS_DEFAULTS,
  isPerformed,
  workSets,
  doneWorkSets,
} from './set-row.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/**
 * Report whether an exercise is logged as bodyweight work.
 *
 * @param {Partial<Target> | null | undefined} cfg - Exercise config with optional bodyweight flag and id.
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @returns {boolean} Explicit bodyweight flag when present, else the catalogue bodyweight default.
 */
export const isBw = (cfg, catalogue) =>
  (cfg && cfg.bodyweight != null ? !!cfg.bodyweight : catalogue.isBodyweight(cfg && cfg.id))
/**
 * Report whether an exercise is logged per side.
 *
 * @param {Partial<Target> | null | undefined} cfg - Exercise config with optional side flag; nullish yields false.
 * @returns {boolean} True only when cfg.side is truthy.
 */
export const isPerSide = cfg => !!(cfg && cfg.side)
/**
 * Convert a logged total into per-side reps for unilateral work.
 *
 * @param {number | null | undefined} reps - Logged total reps across both sides; nullish counts as 0.
 * @returns {number} Half the total, preserving .5 for odd totals.
 */
export const sideReps = reps => (reps || 0) / 2
/**
 * Return the rep stepper increment that keeps unilateral totals splittable.
 *
 * @param {Partial<Target> | null | undefined} cfg - Exercise config with optional side flag.
 * @returns {number} 2 for per-side exercises, else 1.
 */
export const repStep = cfg => (isPerSide(cfg) ? 2 : 1)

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
 * @param {Array<Entry | Target> | null | undefined} entries - The Entries; anything but an array has none.
 * @param {unknown} idx - Candidate index; only a whole number within 0..length-1 counts.
 * @returns {boolean} True when `entries[idx]` is an Entry slot.
 */
export const isEntryIndex = (entries, idx) =>
  Array.isArray(entries) && typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < entries.length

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
  const last = lastSession(S, cfg.id)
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
  const last = lastSessionInRoutine(S, cfg.id, routineId, options.pick)
  const n = Math.max(1, cfg.sets || 1)
  const mode = plannedMode(cfg, catalogueOf(S.customEx))
  const preferLast = !!options.preferLast
  const seedWeightOnly = !!options.seedWeightOnly
  // Best spans every slot, so it seeds nothing for a slot with no history of its own.
  const useExWeights = !routineId && (!!last || !lastSession(S, cfg.id))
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
 * Build a Target seed when replacing an exercise in a Routine or ActiveWorkout.
 * With a Routine, only that Routine's history seeds, else the default config (ADR 0011);
 * without one, the last session seeds, with Best over the weight for loaded exercises.
 * @param {Profile} S
 * @param {string} exId
 * @param {string | null | undefined} routineId
 * @param {number | null | undefined} [setsCount]
 * @returns {Target}
 */
export function seedForReplacement(S, exId, routineId, setsCount) {
  const catalogue = catalogueOf(S.customEx)
  const base = defaultConfig(exId, catalogue)
  const last = routineId ? lastSessionInRoutine(S, exId, routineId) : lastSession(S, exId)
  const bestWeight = routineId ? 0 : best(S, exId)
  const seed = {
    ...base,
    ...(last?.target || {}),
    ...(bestWeight > 0 && !isBw({ id: exId }, catalogue) ? { weight: bestWeight } : {}),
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

