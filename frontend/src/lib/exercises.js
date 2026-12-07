import { EXDB } from './exercises-data.js'
import { withShoulderHeads } from './shoulder-heads.js'
import { muscleKey } from './muscle-spelling.js'
import { LOWER_BODY_CORRECTIONS, UPPER_BODY_CORRECTIONS, curationsByIdOf } from './catalogue-corrections.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Target} Target */

export { EXDB }

/**
 * Reviewed catalogue curations by id (ADR 0012, ADR 0025); see catalogue-corrections.js.
 * @type {Record<string, { tg?: string, smAdd?: string[], smRemove?: string[] }>}
 */
export const CATALOGUE_CURATIONS = curationsByIdOf([...LOWER_BODY_CORRECTIONS, ...UPPER_BODY_CORRECTIONS])

/** @param {CustomExercise | null | undefined} ex */
const removedBy = ex => new Set((CATALOGUE_CURATIONS[ex?.id ?? '']?.smRemove || []).map(muscleKey))

/**
 * Lists an exercise's secondary muscles with the catalogue curation applied.
 * @param {CustomExercise | null | undefined} ex - Catalogue or custom exercise; nullish yields an empty list.
 * @returns {string[]} Catalogue `sm` plus curated additions, minus curated removals.
 */
export const smOf = ex => {
  const base = Array.isArray(ex?.sm) ? ex.sm : (ex?.sm ? [ex.sm] : [])
  const removed = removedBy(ex)
  return [...new Set([...base, ...(CATALOGUE_CURATIONS[ex?.id ?? '']?.smAdd || [])])]
    .filter(m => !removed.has(muscleKey(m)))
}

/**
 * Reads an exercise's catalogue main-group muscle, dropped when a curation removes it.
 * @param {CustomExercise | null | undefined} ex - Catalogue or custom exercise.
 * @returns {string|undefined} The `mg` muscle, or undefined when absent or removed.
 */
export const mgOf = ex => (ex?.mg && !removedBy(ex).has(muscleKey(ex.mg)) ? ex.mg : undefined)

/**
 * Repairs a garbled degree sign in a pinned catalogue name. Upstream spells "45°" as "45в°" in a few
 * names (UTF-8 read as Windows-1251); the dataset file itself stays untouched (ADR 0012).
 * @param {CustomExercise} e - Catalogue exercise.
 * @returns {CustomExercise} The same exercise, or a copy with the name repaired.
 */
const withRepairedName = e => (e.name?.includes('в°') ? { ...e, name: e.name.replaceAll('в°', '°') } : e)

/**
 * The built-in exercises by id, curated. Frozen: custom exercises live only in a Catalogue derived
 * from a Profile (ADR 0038), never in this shared index.
 * @type {Readonly<Record<string, CustomExercise>>}
 */
export const EXIDX = Object.freeze(Object.fromEntries(EXDB.map(withRepairedName).map(e => {
  const curation = CATALOGUE_CURATIONS[e.id]
  if (curation) {
    const curated = curation.tg ? { ...e, tg: curation.tg } : { ...e }
    curated.sm = smOf(curated)
    if (curated.mg && !mgOf(curated)) delete curated.mg
    return [e.id, withShoulderHeads(curated)]
  }
  return [e.id, withShoulderHeads(e)]
})))
export const BODYPARTS = [...new Set(EXDB.map(e => e.bodyPart))].sort()

/**
 * Distinct equipment tags in `list`, ordered by descending frequency then alphabetically.
 * @param {CustomExercise[]} list
 * @returns {string[]}
 */
export function equipmentOf(list) {
  /** @type {Record<string, number>} */
  const c = {}
  list.forEach(e => { if (e.eq) c[e.eq] = (c[e.eq] || 0) + 1 })
  return Object.keys(c).sort((a, b) => c[b] - c[a] || String(a).localeCompare(String(b)))
}

/** @param {CustomExercise | Partial<Entry> | Target | null | undefined} ex @returns {boolean} */
export const isCardio = ex => {
  if (!ex) return false
  if ('bodyPart' in ex && ex.bodyPart === 'cardio') return true
  const tg = String('tg' in ex ? ex.tg || '' : '').toLowerCase().trim()
  return tg === 'cardio' || tg === 'cardiovascular system'
}

/** @param {CustomExercise | null | undefined} ex @returns {boolean} */
export const isBodyweightEq = ex => ex?.eq === 'body weight'
