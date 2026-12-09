import { dateLocale, t } from './i18n.js'
import { isBodyweight, isPerSide, sideReps } from './set-row.js'
import { plannedMode, ROW_DEFAULTS } from './set-row.js'

/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/**
 * @param {number} ms
 * @returns {[string, string][]}
 */
export function fmtDurParts(ms) {
  const m = Math.floor(ms / 60000)
  return m >= 60 ? [[fmtNum(Math.floor(m / 60)), 'h'], [String(m % 60), 'm']] : [[fmtNum(m), ' min']]
}
/**
 * @param {number} ms
 * @returns {string}
 */
export const fmtDur = ms => fmtDurParts(ms).map(p => p.join('')).join(' ')
/** @param {number} ms */
export const durPart = ms => (ms >= 60000 ? [fmtDur(ms)] : [])
/** @param {number} n */
export const fmtNum = n => (Math.round(n * 10) / 10).toLocaleString(dateLocale())
export const NBSP = '\u00a0'
/** @param {number} value @param {number} whole @returns {string} */
export const barWidth = (value, whole) => Math.round(Math.min(1, value / whole) * 100) + '%'
/**
 * @param {number} v
 * @param {string} unit
 * @returns {string}
 */
export const fmtVol = (v, unit) => fmtNum(v) + NBSP + unit

export const MINUS = '\u2212'
/**
 * @param {number | null | undefined} n
 * @param {(v: number) => string} [fmt=fmtNum]
 * @returns {string}
 */
export function fmtSigned(n, fmt = fmtNum) {
  const v = Number(n) || 0
  const body = fmt(Math.abs(v))
  if (!/[1-9]/.test(body)) return body
  return (v < 0 ? MINUS : '+') + body
}

/** @type {Record<string, string>} */
const PROPER = { ez: 'EZ', bosu: 'BOSU', skierg: 'SkiErg' }
const UNIT = /^(kg|lb|lbs|km\/h|min|s|h|m)$/
/** @param {unknown} s */
export function sentenceCase(s) {
  const words = String(s ?? '').split(' ')
  const fixed = words.map(w => PROPER[w.toLowerCase()] || w)
  const [first = ''] = fixed
  if (!UNIT.test(first) && first === words[0]) fixed[0] = first.charAt(0).toUpperCase() + first.slice(1)
  return fixed.join(' ')
}
/** @param {number} n */
export const exCount = n => t(n === 1 ? '{0} exercise' : '{0} exercises', n)

/** @returns {string} */
export const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 7)

export const ACCENT_KEYS = ['lime', 'sky', 'violet', 'pink', 'teal']

/** @param {number} n */
const clockText = n => Math.floor(n / 60) + ':' + String(n % 60).padStart(2, '0')

/**
 * @param {number} sec
 * @returns {string}
 */
export function fmtSec(sec) {
  return clockText(Math.max(0, Math.round(Number(sec) || 0)))
}

/** @param {number} sec */
export function fmtElapsed(sec) {
  return clockText(Math.max(0, Math.floor(Number(sec) || 0)))
}

/**
 * @param {Target} cfg
 * @param {Unit | string} unit
 * @param {Catalogue} catalogue
 * @returns {string}
 */
export function exLine(cfg, unit, catalogue) {
  const mode = plannedMode(cfg, catalogue)
  const n = cfg.sets || 1
  const load = cfg.weight ? ' · ' + (isBodyweight(cfg, catalogue) ? fmtSigned(cfg.weight) : fmtNum(cfg.weight)) + ' ' + unit : ''
  if (mode === 'cardio') {
    const body = `${cfg.min || ROW_DEFAULTS.cardio.min} min @ ${fmtNum(cfg.speed ?? ROW_DEFAULTS.cardio.speed)} km/h`
    return n > 1 ? `${n} × ${body}` : body
  }
  if (mode === 'time') return `${n} × ${fmtSec(cfg.sec || ROW_DEFAULTS.time.sec)}${load}`
  const reps = cfg.reps ?? ROW_DEFAULTS.reps.reps
  const split = isPerSide(cfg) ? ' · ' + t('{0}/side', fmtNum(sideReps(reps))) : ''
  return `${n} × ${reps}${load}${split}`
}
