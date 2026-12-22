import { EXDB } from './exercises-data.js'
import { withShoulderHeads } from './shoulder-heads.ts'
import { muscleKey } from './muscle-spelling.ts'
import { LOWER_BODY_CORRECTIONS, UPPER_BODY_CORRECTIONS, curationsByIdOf } from './catalogue-corrections.ts'

/** @typedef {import('./types.ts').CustomExercise} CustomExercise */
/** @typedef {import('./types.ts').Entry} Entry */
/** @typedef {import('./types.ts').Target} Target */

export { EXDB }

/** @type {Record<string, { tg?: string, smAdd?: string[], smRemove?: string[] }>} */
export const CATALOGUE_CURATIONS = curationsByIdOf([...LOWER_BODY_CORRECTIONS, ...UPPER_BODY_CORRECTIONS])

/** @param {CustomExercise | null | undefined} ex */
const removedBy = ex => new Set((CATALOGUE_CURATIONS[ex?.id ?? '']?.smRemove || []).map(muscleKey))

/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string[]}
 */
export const smOf = ex => {
  const base = Array.isArray(ex?.sm) ? ex.sm : (ex?.sm ? [ex.sm] : [])
  const removed = removedBy(ex)
  return [...new Set([...base, ...(CATALOGUE_CURATIONS[ex?.id ?? '']?.smAdd || [])])]
    .filter(m => !removed.has(muscleKey(m)))
}

/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {string|undefined}
 */
export const mgOf = ex => (ex?.mg && !removedBy(ex).has(muscleKey(ex.mg)) ? ex.mg : undefined)

/** @type {Readonly<Record<string, CustomExercise>>} */
export const EXIDX = Object.freeze(Object.fromEntries(EXDB.map(e => {
  const curation = CATALOGUE_CURATIONS[e.id]
  if (curation) {
    const curated = /** @type {CustomExercise} */ (curation.tg ? { ...e, tg: curation.tg } : { ...e })
    curated.sm = smOf(curated)
    if (curated.mg && !mgOf(curated)) delete curated.mg
    return [e.id, withShoulderHeads(curated)]
  }
  return [e.id, withShoulderHeads(e)]
})))
export const BODYPARTS = [...new Set(EXDB.map(e => e.bodyPart))].sort()

/**
 * @param {CustomExercise[]} list
 * @returns {string[]}
 */
export function equipmentOf(list) {
  /** @type {Record<string, number>} */
  const c = {}
  list.forEach(e => { if (e.eq) c[e.eq] = (c[e.eq] || 0) + 1 })
  return Object.keys(c).sort((a, b) => c[b] - c[a] || String(a).localeCompare(String(b)))
}

/**
 * @param {CustomExercise | Partial<Entry> | Target | null | undefined} ex
 * @returns {boolean}
 */
export const isCardio = ex => {
  if (!ex) return false
  if ('bodyPart' in ex && ex.bodyPart === 'cardio') return true
  const tg = String('tg' in ex ? ex.tg || '' : '').toLowerCase().trim()
  return tg === 'cardio' || tg === 'cardiovascular system'
}

/**
 * @param {CustomExercise | null | undefined} ex
 * @returns {boolean}
 */
export const isBodyweightEq = ex => ex?.eq === 'body weight'
