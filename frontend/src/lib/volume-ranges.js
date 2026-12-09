
import { t } from './i18n.js'

/** @typedef {import('./types.js').TrainingStyle} TrainingStyle */
/** @typedef {import('./types.js').Profile} Profile */

/** @type {TrainingStyle} */
export const DEFAULT_STYLE = 'standard'

/** @type {Record<TrainingStyle, Record<string, [number, number]>>} */
export const STYLE_RANGES = {
  low: {
    chest: [4, 10], lats: [4, 10], 'upper-back': [3, 8],
    'front-delts': [0, 6], 'side-delts': [4, 10], 'rear-delts': [3, 8],
    biceps: [3, 8], triceps: [3, 8],
    quadriceps: [4, 10], hamstring: [3, 8], gluteal: [2, 8], calves: [4, 8],
    abs: [3, 8],
  },
  standard: {
    chest: [10, 20], lats: [10, 20], 'upper-back': [6, 16],
    'front-delts': [0, 12], 'side-delts': [8, 20], 'rear-delts': [6, 16],
    biceps: [8, 18], triceps: [6, 16],
    quadriceps: [8, 18], hamstring: [6, 16], gluteal: [4, 16], calves: [8, 16],
    abs: [6, 16],
  },
  high: {
    chest: [14, 26], lats: [14, 26], 'upper-back': [10, 22],
    'front-delts': [0, 16], 'side-delts': [12, 26], 'rear-delts': [10, 22],
    biceps: [12, 22], triceps: [10, 20],
    quadriceps: [12, 22], hamstring: [10, 20], gluteal: [8, 20], calves: [12, 20],
    abs: [10, 20],
  },
}

export const RANGED_MUSCLES = Object.keys(STYLE_RANGES[DEFAULT_STYLE])

/**
 * @param {string} slug
 * @returns {boolean}
 */
export const lowPinned = slug => slug === 'front-delts'

/** @type {TrainingStyle[]} */
export const TRAINING_STYLES = ['low', 'standard', 'high']

/** @type {Record<TrainingStyle, string>} */
const STYLE_NAME = { low: 'Low volume', standard: 'Standard', high: 'High volume' }

/**
 * @param {TrainingStyle} style
 * @returns {string}
 */
export const trainingStyleName = style => t(STYLE_NAME[style] || STYLE_NAME[DEFAULT_STYLE])

/**
 * @param {{trainingStyle?: unknown} | null | undefined} S
 * @returns {TrainingStyle}
 */
export function trainingStyleOf(S) {
  const style = S?.trainingStyle
  return TRAINING_STYLES.find(candidate => candidate === style) || DEFAULT_STYLE
}

export const RANGE_MAX = 40

/**
 * @param {unknown} n
 * @returns {n is number}
 */
const isWhole = n => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= RANGE_MAX

/**
 * @param {string} slug
 * @param {*} value
 * @returns {[number, number]|null}
 */
export function validRangeEdit(slug, value) {
  if (!RANGED_MUSCLES.includes(slug) || !Array.isArray(value) || value.length !== 2) return null
  const [low, high] = value
  if (!isWhole(low) || !isWhole(high) || low > high) return null
  return [lowPinned(slug) ? 0 : low, high]
}

/**
 * @param {Profile | null | undefined} S
 * @param {string} slug
 * @returns {{range: [number, number]|null, edited: boolean}}
 */
export function volumeRangeOf(S, slug) {
  const style = STYLE_RANGES[trainingStyleOf(S)][slug]
  if (!style) return { range: null, edited: false }
  const edit = validRangeEdit(slug, S?.volumeRanges?.[slug])
  return edit ? { range: edit, edited: true } : { range: [...style], edited: false }
}

/**
 * @param {*} value
 * @returns {Record<string, [number, number]>}
 */
export function cleanVolumeRanges(value) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  /** @type {Record<string, [number, number]>} */
  const out = {}
  const record = /** @type {Record<string, unknown>} */ (value)
  for (const slug of RANGED_MUSCLES) {
    const edit = validRangeEdit(slug, record[slug])
    if (edit) out[slug] = edit
  }
  return out
}

/**
 * @param {Profile} S
 * @param {string} slug
 * @param {[number, number]} range
 */
export function setVolumeRange(S, slug, range) {
  const edit = validRangeEdit(slug, range)
  if (!edit) return
  const style = STYLE_RANGES[trainingStyleOf(S)][slug]
  const next = { ...(S.volumeRanges || {}) }
  if (edit[0] === style[0] && edit[1] === style[1]) delete next[slug]
  else next[slug] = edit
  S.volumeRanges = next
}

/** @param {Profile} S */
export function clearVolumeRanges(S) {
  S.volumeRanges = {}
}

/**
 * @param {Profile} S
 * @param {TrainingStyle} style
 */
export function switchTrainingStyle(S, style) {
  if (!TRAINING_STYLES.includes(style)) return
  S.trainingStyle = style
  S.volumeRanges = {}
}

/**
 * @param {Profile | null | undefined} S
 * @returns {boolean}
 */
export function hasRangeEdits(S) {
  return RANGED_MUSCLES.some(slug => volumeRangeOf(S, slug).edited)
}

/**
 * @param {number} sets
 * @param {[number, number]|null} range
 * @param {string} slug
 * @returns {'below'|'in'|'above'|null}
 */
export function verdictOf(sets, range, slug) {
  if (!range) return null
  if (sets < range[0] && !lowPinned(slug)) return 'below'
  if (sets > range[1]) return 'above'
  return 'in'
}
