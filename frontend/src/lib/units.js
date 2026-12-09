
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */

export const LB_TO_KG = 0.45359237

/**
 * @param {number} w
 * @returns {number}
 */
export const round1 = w => Math.round(Number(w) * 10) / 10

/**
 * @param {unknown} unit
 * @returns {Unit}
 */
export function sanitizeUnit(unit) {
  if (!unit || typeof unit !== 'string') return 'kg'
  const u = unit.trim().toLowerCase()
  if (u === 'lb' || u === 'lbs' || u === 'pound' || u === 'pounds') return 'lb'
  return 'kg'
}

/**
 * @param {unknown} val
 * @param {unknown} fromUnit
 * @param {unknown} toUnit
 * @returns {number}
 */
export function normalizeWeight(val, fromUnit, toUnit) {
  const n = Number(val)
  if (!Number.isFinite(n) || n === 0) return 0
  const from = sanitizeUnit(fromUnit)
  const to = sanitizeUnit(toUnit)
  if (from === to) return n
  if (from === 'lb' && to === 'kg') return round1(n * LB_TO_KG)
  if (from === 'kg' && to === 'lb') return round1(n / LB_TO_KG)
  return n
}

/**
 * @param {Partial<Profile> | null | undefined} S
 * @returns {Unit}
 */
export function profileUnit(S) {
  return S?.unit || 'kg'
}

export const WEIGHT_NUDGE = 2.5

/**
 * @template {Unit | null} F
 * @param {Entry | null | undefined} entry
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @param {F} fallback
 * @returns {Unit | F}
 */
export function entryUnit(entry, workout, fallback) {
  return entry?.unit ?? workout?.unit ?? fallback
}

/**
 * @param {SetRow | null | undefined} set
 * @param {Entry | null | undefined} entry
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @param {Unit} targetUnit
 * @returns {number}
 */
export function resolveSetWeight(set, entry, workout, targetUnit) {
  const w = Number(set?.weight)
  if (!Number.isFinite(w) || w <= 0) return 0
  const rawUnit = set?.unit ?? entryUnit(entry, workout, targetUnit)
  return normalizeWeight(w, rawUnit, targetUnit)
}

export const PLATE_STEP = { kg: 1.25, lb: 2.5 }

/**
 * @param {number} inc
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {number}
 */
function convertIncrement(inc, from, to) {
  if (!isLoad(inc) || sanitizeUnit(from) === sanitizeUnit(to)) return inc
  const step = PLATE_STEP[sanitizeUnit(to)]
  const exact = Number(inc) * (sanitizeUnit(to) === 'kg' ? LB_TO_KG : 1 / LB_TO_KG)
  return Math.max(1, Math.round(exact / step)) * step
}

/**
 * @param {unknown} a
 * @param {unknown} b
 * @returns {boolean}
 */
const sameUnit = (a, b) => sanitizeUnit(a) === sanitizeUnit(b)
/**
 * @param {unknown} v
 * @returns {boolean}
 */
const isLoad = v => Number.isFinite(Number(v)) && Number(v) !== 0

/**
 * @param {Partial<Target> | null | undefined} cfg
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {Partial<Target>}
 */
function targetPatch(cfg, from, to) {
  /** @type {Partial<Target>} */
  const patch = {}
  if (!cfg || sameUnit(from, to)) return patch
  if (isLoad(cfg.weight) && cfg.weight != null) patch.weight = normalizeWeight(cfg.weight, from, to)
  if (cfg.mode !== 'time' && isLoad(cfg.inc) && cfg.inc != null) patch.inc = convertIncrement(cfg.inc, from, to)
  return patch
}

/**
 * @overload
 * @param {Target} cfg
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {Target}
 */
/**
 * @overload
 * @param {Partial<Target> | null} cfg
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {Partial<Target> | null}
 */
/**
 * @param {Partial<Target> | null | undefined} cfg
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {Partial<Target> | null | undefined}
 */
export function targetIn(cfg, from, to) {
  const patch = targetPatch(cfg, from, to)
  return Object.keys(patch).length ? { ...cfg, ...patch } : cfg
}

/**
 * @param {SetRow} set
 * @param {Unit | string} from
 * @param {Unit | string} to
 * @returns {SetRow}
 */
export function setIn(set, from, to) {
  if (!set || !isLoad(set.weight)) return set
  const own = set.unit ?? from
  if (sameUnit(own, to)) return set
  return { ...set, weight: normalizeWeight(set.weight, own, to), ...(set.unit != null ? { unit: sanitizeUnit(to) } : {}) }
}

/**
 * @param {SetRow} set
 * @param {Entry | null | undefined} entry
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @param {Unit} targetUnit
 * @returns {SetRow}
 */
export function readSet(set, entry, workout, targetUnit) {
  return setIn(set, entryUnit(entry, workout, targetUnit), targetUnit)
}

/**
 * @param {Profile} S
 * @param {Unit | string} unit
 * @returns {boolean}
 */
export function switchUnit(S, unit) {
  const from = sanitizeUnit(S.unit)
  const to = sanitizeUnit(unit)
  if (from === to || S.active) return false
  for (const routine of S.routines || []) {
    for (const cfg of routine?.ex || []) Object.assign(cfg, targetPatch(cfg, from, to))
  }
  if (isLoad(S.targetW)) S.targetW = normalizeWeight(S.targetW, from, to)
  for (const workout of S.workouts || []) if (workout && workout.unit == null) workout.unit = from
  for (const weighIn of S.bodyweight || []) if (weighIn && weighIn.unit == null) weighIn.unit = from
  S.unit = to
  return true
}
