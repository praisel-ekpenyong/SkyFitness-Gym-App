import { WEIGHT_NUDGE } from './units.js'
import { EFFORT } from './effort-scales.js'

/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./types.js').SetPhase} SetPhase */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/** @type {readonly LoggingMode[]} */
const MODES = Object.freeze(['reps', 'time', 'cardio'])

export const ROW_DEFAULTS = Object.freeze({
  cardio: Object.freeze({ min: 20, speed: 8 }),
  time: Object.freeze({ sec: 45, weight: 0 }),
  reps: Object.freeze({ reps: 10, weight: 0 }),
})

export const SETS_DEFAULTS = Object.freeze({ cardio: 1, time: 3, reps: 3 })

/**
 * Reads any set-like value as a plain object for phase or mode inspection.
 * @param {unknown} value
 * @returns {Record<string, unknown>}
 */
function ensurePlainObject(value) {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? /** @type {Record<string, unknown>} */ (value)
    : {}
}

/**
 * Parse a candidate value as a canonical logging mode, or null when unrecognized.
 * @param {unknown} value
 * @returns {LoggingMode | null}
 */
function asMode(value) {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : ''
  return token === 'reps' || token === 'time' || token === 'cardio' ? token : null
}

/** @param {unknown} value @returns {LoggingMode} */
function normalizeMode(value) {
  return asMode(value) ?? 'reps'
}

/** @param {unknown} value @returns {LoggingMode | null} */
function modeFromUnit(value) {
  const token = typeof value === 'string' ? value.trim().toLowerCase() : ''
  if (['rep', 'reps', 'repetition', 'repetitions'].includes(token)) return 'reps'
  if (['sec', 'secs', 'second', 'seconds'].includes(token)) return 'time'
  if (['min', 'mins', 'minute', 'minutes'].includes(token)) return 'cardio'
  return null
}

/** @param {Record<string, unknown>} obj @returns {LoggingMode | null} */
function explicitMode(obj) {
  return asMode(obj.mode) || modeFromUnit(obj.unit)
}

/** @param {unknown} value @returns {LoggingMode | null} */
function inferredMode(value) {
  const obj = ensurePlainObject(value)
  const explicit = explicitMode(obj)
  if (explicit) return explicit
  if (String(obj.mode || '').trim().toLowerCase() === 'amrap') return 'reps'
  if (obj.min != null || obj.speed != null) return 'cardio'
  if (obj.sec != null || obj.seconds != null || obj.durationSec != null) return 'time'
  if (obj.r != null || obj.reps != null || obj.actualReps != null) return 'reps'
  return null
}

/**
 * @param {unknown} value
 * @returns {value is Entry}
 */
function isEntryLike(value) {
  return !!value && typeof value === 'object' && !Array.isArray(value) && ('target' in value || ('sets' in value && Array.isArray(value.sets)))
}

/**
 * Unpack an Entry into its normalized source, target, and set rows.
 * @param {Entry | Partial<Entry> | Record<string, unknown> | null | undefined} entry
 * @returns {{ source: Record<string, unknown>, target: Record<string, unknown>, sets: SetRow[] }}
 */
function unpackEntry(entry) {
  const source = ensurePlainObject(entry)
  const target = ensurePlainObject(source.target || source)
  /** @type {SetRow[]} */
  const sets = Array.isArray(source.sets) ? source.sets : []
  return { source, target, sets }
}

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

/**
 * Resolve the logging mode planned for a Target, Entry, or exercise record.
 * @param {Partial<Target> | Entry | CustomExercise | null | undefined} source - Target config, Entry (reads `target.mode` and `id`), or exercise record.
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @returns {LoggingMode} Explicit mode when valid, else `'cardio'` for cardio exercises, else `'reps'`.
 */
export function plannedMode(source, catalogue) {
  const obj = ensurePlainObject(source)
  const cfg = isEntryLike(source)
    ? { ...ensurePlainObject(obj.target), id: obj.id ?? ensurePlainObject(obj.target).id }
    : obj
  const mode = asMode(cfg.mode)
  if (mode) return mode
  return catalogue.isCardio(typeof cfg.id === 'string' ? cfg.id : undefined) ? 'cardio' : 'reps'
}

/**
 * @param {Partial<SetRow> | Record<string, unknown> | null | undefined} set
 * @param {Partial<Target> | Record<string, unknown> | null | undefined} [target]
 * @returns {LoggingMode}
 */
function modeForSet(set, target = {}) {
  return explicitMode(ensurePlainObject(set)) || inferredMode(target) || inferredMode(set) || 'reps'
}

/**
 * @param {Entry | Partial<Entry> | Record<string, unknown> | null | undefined} entry
 * @returns {LoggingMode | null}
 */
function strictEntryMode(entry) {
  const { source, target, sets } = unpackEntry(entry)
  const work = sets.filter(isWorkSet)
  const observed = work.length ? work : sets
  const modes = [...new Set(observed.map(set => modeForSet(set, target)))]
  if (modes.length > 1) return null
  if (modes.length === 1) return modes[0]
  return inferredMode(target) || modeForSet(source, target)
}

/**
 * @overload
 * @param {Partial<SetRow> | null | undefined} source
 * @param {{ target?: Partial<Target> | Record<string, unknown> | null }} [options]
 * @returns {LoggingMode}
 */
/**
 * @overload
 * @param {Entry | Partial<Entry>} source
 * @param {{ metric?: boolean }} [options]
 * @returns {LoggingMode | null}
 */
/**
 * Resolve the logging mode logged on a Set row or an Entry.
 * For an Entry, returns `null` when work rows mix modes unless `{ metric: true }` asks for the headline metric mode.
 * @param {Partial<SetRow> | Entry | Partial<Entry> | Record<string, unknown> | null | undefined} source
 * @param {{ target?: Partial<Target> | Record<string, unknown> | null, metric?: boolean }} [options]
 * @returns {LoggingMode | null}
 */
export function loggedMode(source, options = {}) {
  if (!isEntryLike(source)) return modeForSet(source, options?.target)
  if (options?.metric) {
    for (const mode of MODES) {
      if (performedRowsForMode(source, mode).length) return mode
    }
  }
  return strictEntryMode(source)
}

/**
 * Reads a set row's phase. `admit` upgrades old rows on the way into the Profile (ADR 0027).
 * @param {Partial<SetRow> | Record<string, unknown> | null | undefined} set
 * @returns {SetPhase}
 */
function phaseForSet(set) {
  const source = ensurePlainObject(set)
  const token = typeof source.phase === 'string' ? source.phase.trim().toLowerCase() : ''
  return token === 'warmup' || token === 'warm-up' || token === 'warm_up' ? 'warmup' : 'work'
}

/**
 * Tells callers whether a set row counts as warm-up rather than counted work.
 * @param {Partial<SetRow> | Record<string, unknown> | null | undefined} set
 * @returns {boolean}
 */
export function isWarmupRow(set) {
  return phaseForSet(set) === 'warmup'
}

/** @param {Partial<SetRow> | null | undefined} set @returns {boolean} */
export const isWorkSet = set => !isWarmupRow(set)

/** @param {Partial<SetRow> | null | undefined} set @returns {boolean} */
export const isPerformed = set => !!set?.done

/** @param {Entry | Partial<Entry> | null | undefined} entry @returns {SetRow[]} */
export const workSets = entry => (Array.isArray(entry?.sets) ? entry.sets : []).filter(isWorkSet)

/** @param {Entry | Partial<Entry> | null | undefined} entry @returns {SetRow[]} */
export const doneWorkSets = entry => workSets(entry).filter(isPerformed)

/** @param {Entry | Partial<Entry> | null | undefined} entry @returns {boolean} */
export const hasWorkSet = entry => doneWorkSets(entry).length > 0

/**
 * @param {Entry | Partial<Entry> | null | undefined} entry
 * @param {LoggingMode} mode
 * @returns {SetRow[]}
 */
function performedRowsForMode(entry, mode) {
  const { target, sets } = unpackEntry(entry)
  const expectedMode = normalizeMode(mode)
  return sets.filter(set => isWorkSet(set) && isPerformed(set) && modeForSet(set, target) === expectedMode)
}

/**
 * Select the performed work rows that score an Entry's headline metric.
 * @param {Entry | Partial<Entry> | null | undefined} entry
 * @param {LoggingMode | string} [mode]
 * @returns {SetRow[]}
 */
export function metricRowsForEntry(entry, mode) {
  if (!entry) return []
  const resolved = asMode(mode) ?? loggedMode(entry, { metric: true })
  return resolved ? performedRowsForMode(entry, resolved) : []
}

/**
 * @param {Partial<Target>} target
 * @param {Partial<SetRow> | null} prev
 * @param {SetRow} base
 * @returns {SetRow}
 */
function makeCardioRow(target, prev, base) {
  const min = prev?.min ?? target.min ?? ROW_DEFAULTS.cardio.min
  const speed = prev?.speed ?? target.speed ?? ROW_DEFAULTS.cardio.speed
  return { min, speed, ...base }
}

/**
 * @param {Partial<Target>} target
 * @param {Partial<SetRow> | null} prev
 * @param {SetRow} base
 * @returns {SetRow}
 */
function makeTimeRow(target, prev, base) {
  const sec = prev?.sec ?? target.sec ?? ROW_DEFAULTS.time.sec
  const w = prev?.w ?? target.weight ?? ROW_DEFAULTS.time.weight
  return { sec, w, ...base }
}

/**
 * @param {Partial<Target>} target
 * @param {Partial<SetRow> | null} prev
 * @param {SetRow} base
 * @returns {SetRow}
 */
function makeRepsRow(target, prev, base) {
  const w = prev?.w ?? target.weight ?? ROW_DEFAULTS.reps.weight
  const r = prev?.r ?? target.reps ?? ROW_DEFAULTS.reps.reps
  return { w, r, ...base }
}

/**
 * Create a new SetRow seeded from `prev` or `target` defaults.
 * @param {LoggingMode | string} mode
 * @param {Partial<Target>} [target={}]
 * @param {{ prev?: Partial<SetRow> | null, warmup?: boolean }} [options]
 * @returns {SetRow}
 */
export function makeRow(mode, target = {}, { prev = null, warmup = false } = {}) {
  const m = normalizeMode(mode)
  /** @type {SetRow} */
  const base = warmup ? { done: false, phase: 'warmup' } : { done: false }
  if (m === 'cardio') return makeCardioRow(target, prev, base)
  if (m === 'time') return makeTimeRow(target, prev, base)
  return makeRepsRow(target, prev, base)
}

/**
 * Propagate weight from `from` to subsequent unchecked sets of the same phase.
 * @param {SetRow[]} rows
 * @param {number} from
 * @param {number | null | undefined} value
 * @returns {SetRow[]}
 */
export function cascadeWeight(rows, from, value) {
  const warm = isWarmupRow(rows[from])
  const next = rows.slice()
  for (let j = from + 1; j < next.length; j++) {
    if (isWarmupRow(next[j]) === warm && !isPerformed(next[j])) {
      next[j] = { ...next[j] }
      if (value == null) delete next[j].w
      else next[j].w = value
    }
  }
  return next
}

/**
 * Insert a warm-up row just before the first work row.
 * @param {SetRow[]} rows
 * @param {LoggingMode | string} mode
 * @param {Partial<Target>} [target={}]
 * @returns {SetRow[]}
 */
export function insertWarmupRow(rows, mode, target = {}) {
  const firstWork = rows.findIndex(isWorkSet)
  const at = firstWork === -1 ? rows.length : firstWork
  const l = rows[at - 1] || rows[rows.length - 1]
  const warm = makeRow(mode, target, { prev: l || null, warmup: true })
  const next = rows.slice()
  next.splice(at, 0, warm)
  return next
}

/**
 * Remove the row at index `i`, keeping at least one row.
 * @param {SetRow[]} rows
 * @param {number} i
 * @returns {SetRow[]}
 */
export function removeRowAt(rows, i) {
  if (rows.length <= 1) return rows.slice()
  const next = rows.slice()
  next.splice(i, 1)
  return next
}

/**
 * One input column of a Set row. `hd` and, when `unitKey` is true, `unit` are translation keys;
 * `hdArg` fills the `{0}` in `hd`.
 * @typedef {{ f: string, step: number, dec: boolean, hd: string, hdArg?: string, unit: string, unitKey?: boolean, min?: number, max?: number, eff?: string, opt?: boolean }} RowColumn
 */

/**
 * Decide which input columns an Entry's Set rows show, and each column's step.
 * @param {Entry} entry
 * @param {Catalogue} catalogue
 * @param {{ unit: string, effort: 'none' | 'rir' | 'rpe' }} options - Weight unit and the effort scale the Profile logs.
 * @returns {{ col1: RowColumn, col2: RowColumn | null, col3: RowColumn | null }}
 */
export function columnsFor(entry, catalogue, { unit, effort }) {
  const mode = plannedMode(entry, catalogue)
  const cfg = { ...(entry.target || {}), id: entry.id }
  const bw = mode !== 'cardio' && isBw(cfg, catalogue)
  const added = bw && entry.sets.some(s => (s.w ?? 0) > 0)
  /** @type {RowColumn} */
  const loadCol = { f: 'w', step: WEIGHT_NUDGE, dec: true, hd: bw ? 'Added ({0})' : 'Weight ({0})', hdArg: unit, unit }
  /** @type {RowColumn} */
  const repCol = { f: 'r', step: repStep(cfg), dec: false, hd: 'Reps', unit: 'reps', unitKey: true }
  const loadless = bw && !added
  if (mode === 'cardio') {
    return {
      col1: { f: 'min', step: 1, dec: false, hd: 'Duration (min)', unit: 'min', unitKey: true },
      col2: { f: 'speed', step: 0.5, dec: true, hd: 'Speed (km/h)', unit: 'km/h', unitKey: true },
      col3: null,
    }
  }
  if (mode === 'time') {
    return {
      col1: { f: 'sec', step: 5, dec: false, hd: 'Seconds', unit: 'sec', unitKey: true },
      col2: loadless ? null : loadCol,
      col3: null,
    }
  }
  const scale = effort === 'none' ? null : EFFORT[effort]
  return {
    col1: loadless ? repCol : loadCol,
    col2: loadless ? null : repCol,
    col3: scale ? { ...scale, eff: effort, dec: true, opt: true, unit: scale.hd, unitKey: true } : null,
  }
}
