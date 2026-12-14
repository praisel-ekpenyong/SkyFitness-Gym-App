import { catalogueOfProfile } from './catalogue.js'
import { best } from './training-log.js'
import { policyFor, policyHasRepRange, defaultBottomReps } from './progression.js'
import { prefillOf, previousWorkoutOf, replacementOf, targetInStream } from './progression-stream.js'
import { isEntryIndex } from './session-progress.js'
import {
  plannedMode,
  makeRow,
  ROW_DEFAULTS,
  SETS_DEFAULTS,
  isBodyweight,
  isPerSide,
} from './set-row.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */
/** @typedef {import('./progression-stream.js').Position} Position */

/** @type {readonly LoggingMode[]} */
const EVERY_MODE = ['reps', 'time', 'cardio']
/** @type {Readonly<Record<keyof Target, readonly LoggingMode[]>>} */
const FIELD_MODES = {
  id: EVERY_MODE,
  sets: EVERY_MODE,
  mode: EVERY_MODE,
  bodyweight: EVERY_MODE,
  rest: EVERY_MODE,
  group: EVERY_MODE,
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
}

/**
 * @param {Partial<Record<keyof Target, unknown>>} target
 * @param {LoggingMode} mode
 * @returns {Target}
 */
export const pickTargetFields = (target, mode) => /** @type {Target} */ (Object.fromEntries(
  Object.entries(target).filter(([key, value]) => value != null && FIELD_MODES[/** @type {keyof Target} */ (key)]?.includes(mode))
))

/**
 * @param {unknown} v
 * @returns {number | null}
 */
const typedNumber = v => v == null || v === '' || !Number.isFinite(Number(v)) ? null : Number(v)
/**
 * @param {unknown} v
 * @param {number} fallback
 * @returns {number}
 */
const countOr = (v, fallback) => { const n = typedNumber(v); return n === null ? fallback : Math.max(1, Math.round(n)) }

/**
 * @param {unknown} v
 * @returns {number | undefined}
 */
const positiveOrUndefined = v => (Number(v) > 0 ? Number(v) : undefined)
/**
 * @param {unknown} repsMin
 * @param {number} reps
 * @returns {number}
 */
const bottomRepsWithin = (repsMin, reps) => Math.min(reps, Math.max(1, Math.round(Number(repsMin)) || Math.max(1, defaultBottomReps(reps))))
/**
 * @param {unknown} repsMax
 * @param {number} reps
 * @returns {number | undefined}
 */
const topRepsAtLeast = (repsMax, reps) => (Number(repsMax) > 0 ? Math.max(reps, Math.round(Number(repsMax))) : undefined)

/**
 * @param {Partial<Target> & { id: string }} cfg
 * @param {LoggingMode} mode
 * @param {Catalogue} catalogue
 * @param {import('./types.js').Routine | null} [routine]
 * @returns {Target}
 */
export function cleanTarget(cfg, mode, catalogue, routine) {
  const cardio = mode === 'cardio'
  const bodyweight = !cardio && isBodyweight(cfg, catalogue)
  const typed = countOr(cfg.reps, ROW_DEFAULTS.reps.reps)
  const perSide = isPerSide(cfg)
  const reps = perSide ? Math.ceil(typed / 2) * 2 : typed
  const weight = Math.max(0, Number(cfg.weight) || 0)
  const hasRange = mode === 'reps' && policyHasRepRange(policyFor(cfg, routine, 'reps'))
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
    repsMin: hasRange ? bottomRepsWithin(cfg.repsMin, reps) : undefined,
    repsMax: bodyweight && !(weight > 0) ? topRepsAtLeast(cfg.repsMax, reps) : undefined,
    rest: ownRest(cfg),
    notes: cleanNote(cfg.notes),
  }, mode)
}

export const REST_CHOICES = Object.freeze([60, 90, 120, 150, 180])

/**
 * @param {Partial<Target> | null | undefined} cfg
 * @returns {number | null}
 */
export const ownRest = cfg => (cfg?.rest != null && Number.isFinite(cfg.rest) && cfg.rest > 0 ? cfg.rest : null)

/**
 * @param {string} id
 * @param {Catalogue} catalogue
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
 * @param {unknown} value
 * @returns {string | undefined}
 */
export function cleanNote(value) {
  if (typeof value !== 'string') return undefined
  const trimmed = value.trim()
  return trimmed.length > 0 ? trimmed.slice(0, 500) : undefined
}

/**
 * @param {Profile} S
 * @param {Target} cfg
 * @returns {Target}
 */
export function freestyleConfig(S, cfg) {
  const last = previousWorkoutOf(S, { target: cfg, routineId: null })
  if (!last) return { ...cfg }
  return {
    ...cfg,
    ...(last.target || {}),
    id: cfg.id,
    sets: Math.max(1, last.sets.length),
  }
}

/**
 * @param {Position | null | undefined} position
 * @returns {Position | undefined}
 */
function replacementSlot(position) {
  if (!position || typeof position !== 'object' || !Array.isArray(position.entries)) return undefined
  return isEntryIndex(position.entries, position.index)
    ? { entries: position.entries, index: position.index }
    : undefined
}

/**
 * @param {Profile} S
 * @param {string} exId
 * @param {string | null | undefined} routineId
 * @param {number | null | undefined} setsCount
 * @param {Position | null | undefined} position
 * @returns {Target}
 */
export function seedForReplacement(S, exId, routineId, setsCount, position) {
  const catalogue = catalogueOfProfile(S)
  const base = defaultConfig(exId, catalogue)
  const at = replacementSlot(position)
  const last = at
    ? replacementOf(S, { exId, routineId, at })
    : prefillOf(S, { target: { ...base, id: exId }, routineId: routineId ?? null })
  const duplicate = !!at && at.entries.some((entry, i) => i !== at.index && entry?.id === exId)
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
 * @param {number} n
 * @param {Target} cfg
 * @param {(i: number) => SetRow | null} prevAt
 * @param {boolean} seedWeightOnly
 * @returns {SetRow[]}
 */
function buildTimeSets(n, cfg, prevAt, seedWeightOnly) {
  const sets = []
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && (prev.sec ?? 0) > 0 ? prev : null
    const carried = seedWeightOnly && usable ? { weight: usable.weight } : usable
    sets.push(makeRow('time', cfg, { prev: carried }))
  }
  return sets
}

/**
 * @param {{
  n: number,
  cfg: Target,
  prevAt: (i: number) => SetRow | null,
  bestWeight: number,
  preferLast: boolean,
  seedWeightOnly: boolean,
}} opts
 * @returns {SetRow[]}
 */
function buildRepsSets({ n, cfg, prevAt, bestWeight, preferLast, seedWeightOnly }) {
  const sets = []
  for (let i = 0; i < n; i++) {
    const prev = prevAt(i)
    const usable = prev && (prev.r ?? 0) > 0 ? prev : null
    const w = preferLast && usable ? usable.weight : (bestWeight > 0 ? bestWeight : (usable ? usable.weight : cfg.weight))
    const r = seedWeightOnly ? cfg.reps : (usable ? usable.r : cfg.reps)
    sets.push(makeRow('reps', { ...cfg, reps: r, weight: w }, { prev: null }))
  }
  return sets
}

/**
 * @param {Profile} S
 * @param {Target} cfg
 * @param {string | null} routineId
 * @param {Position | null | undefined} at
 * @param {{ sets: SetRow[] } | null | undefined} supplied
 * @param {Catalogue} catalogue
 * @returns {{ last: { sets: SetRow[] } | null, usePrevious: boolean, duplicate: boolean }}
 */
function seedWorkoutOf(S, cfg, routineId, at, supplied, catalogue) {
  const duplicate = !!at?.entries?.some((entry, i) => i !== at.index && entry?.id === cfg.id)
  if (supplied !== undefined) return { last: supplied, usePrevious: false, duplicate }
  const previous = at ? previousWorkoutOf(S, { target: cfg, routineId, at }) : null
  const prefill = prefillOf(S, { target: cfg, routineId, at })
  const usePrevious = !!previous?.inStream
    && previous.routineId !== routineId
    && (!prefill || targetInStream(cfg, prefill.target, catalogue))
  return { last: usePrevious ? previous : prefill, usePrevious, duplicate }
}

/**
 * @param {Profile} S
 * @param {Target} cfg
 * @param {string | null} routineId
 * @param {boolean} duplicate
 * @param {{ sets: SetRow[] } | null} last
 * @param {Position | null | undefined} at
 * @returns {number}
 */
function workingHintWeight(S, cfg, routineId, duplicate, last, at) {
  if (routineId || duplicate) return 0
  return last || !previousWorkoutOf(S, { target: cfg, routineId: null, at }) ? best(S, cfg.id) : 0
}

/**
 * @param {Profile} S
 * @param {Target} cfg
 * @param {{ routineId?: string | null, preferLast?: boolean, seedWeightOnly?: boolean, at?: Position | null, last?: import('./progression-stream.js').StreamWorkout | null }} [options]
 * @returns {SetRow[]}
 */
export function buildSets(S, cfg, options = {}) {
  const routineId = options.routineId || null
  const catalogue = catalogueOfProfile(S)
  const { last, usePrevious, duplicate } = seedWorkoutOf(S, cfg, routineId, options.at, options.last, catalogue)
  const n = Math.max(1, cfg.sets || 1)
  const mode = plannedMode(cfg, catalogue)
  /**
   * @param {number} i
   * @returns {SetRow | null}
   */
  const prevAt = i => (last ? (last.sets[i] || last.sets[last.sets.length - 1]) : null)

  if (mode === 'cardio') {
    return Array.from({ length: n }, (_, i) => makeRow('cardio', cfg, { prev: prevAt(i) }))
  }
  if (mode === 'time') {
    return buildTimeSets(n, cfg, prevAt, !!options.seedWeightOnly)
  }
  const bestWeight = workingHintWeight(S, cfg, routineId, duplicate, last, options.at)
  return buildRepsSets({
    n,
    cfg,
    prevAt,
    bestWeight,
    preferLast: !!options.preferLast,
    seedWeightOnly: !!options.seedWeightOnly || usePrevious,
  })
}
