
import { cleanSex } from '../sex.js'
import { cleanBirthYear } from '../birth-year.js'
import { sanitizeUnit } from '../units.js'
import { ACCENT_KEYS } from '../format.js'
import { trainingStyleOf, cleanVolumeRanges } from '../volume-ranges.js'
import { DEF } from './def.js'
import { sanitizeDisplayName } from './display-name.js'

/** @typedef {import('../types.js').Profile} Profile */

/** @type {{
  unit: (value: unknown) => Profile['unit'],
  restSec: (value: unknown) => Profile['restSec'],
  theme: (value: unknown) => Profile['theme'],
  accent: (value: unknown) => Profile['accent'],
  displayName: (value: unknown) => Profile['displayName'],
  sex: (value: unknown) => Profile['sex'],
  birthYear: (value: unknown, now: number) => Profile['birthYear'],
  trainingStyle: (value: unknown) => Profile['trainingStyle'],
  volumeRanges: (value: unknown) => Profile['volumeRanges']
}} */
export const PROFILE_CLEAN = {
  unit: value => sanitizeUnit(value),
  restSec: value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEF.restSec),
  theme: value => (value === 'light' ? 'light' : DEF.theme),
  accent: value => (typeof value === 'string' && ACCENT_KEYS.includes(value) ? value : DEF.accent),
  displayName: value => (typeof value === 'string' ? sanitizeDisplayName(value) : null),
  sex: value => cleanSex(value),
  birthYear: (value, now) => cleanBirthYear(value, now),
  trainingStyle: value => trainingStyleOf({ trainingStyle: value }),
  volumeRanges: value => cleanVolumeRanges(value),
}

/**
 * @param {Profile | Record<string, unknown> | null | undefined} raw
 * @param {number} now
 * @returns {Object}
 */
export function cleanProfileFields(raw, now) {
  const values = /** @type {Record<string, unknown>} */ (raw ?? {})
  return Object.fromEntries(Object.entries(PROFILE_CLEAN).map(([key, clean]) => [key, clean(values[key], now)]))
}
