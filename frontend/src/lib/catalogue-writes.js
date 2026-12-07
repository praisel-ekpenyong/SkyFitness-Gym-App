
import { bodypartForMuscle } from './muscles.js'
import { actRoutine } from './routines.js'
import { customExRecord } from './custom-ex-record.js'
import { uid } from './format.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * @param {Profile} S
 * @param {string} id
 * @returns {boolean}
 */
export function toggleFavorite(S, id) {
  const cur = S.favorites || []
  const star = !cur.includes(id)
  S.favorites = star ? [...cur, id] : cur.filter(x => x !== id)
  return star
}

/**
 * Whether the Active workout holds an entry for this exercise.
 * @param {Profile} S
 * @param {string} id
 * @returns {boolean}
 */
export function isUsedByActiveWorkout(S, id) {
  return !!S.active?.entries?.some(e => e.id === id)
}

/**
 * @param {Profile} S
 * @param {CustomExercise} ex
 * @returns {{ ok: boolean, reason: string | null }}
 */
export function deleteCustomEx(S, ex) {
  if (isUsedByActiveWorkout(S, ex.id)) return { ok: false, reason: 'active' }
  ;(S.workouts || []).forEach(w => (w.entries || []).forEach(e => {
    if (e.id === ex.id && !e.muscleSnapshot?.name && !e.name) e.name = ex.name
  }))
  S.customEx = (S.customEx || []).filter(x => x.id !== ex.id)
  actRoutine(S, { type: 'purgeExercise', exId: ex.id })
  S.favorites = (S.favorites || []).filter(id => id !== ex.id)
  return { ok: true, reason: null }
}

/**
 * @param {Profile} S
 * @param {{ id?: string, name: string, tg?: string, sm?: string[], desc?: string }} draft
 * @returns {string}
 */
export function upsertCustomEx(S, draft) {
  const bp = bodypartForMuscle(draft.tg)
  if (draft.id) {
    const entry = (S.customEx || []).find(x => x.id === draft.id)
    if (entry) {
      const rec = customExRecord({ ...entry, name: draft.name, bodyPart: draft.tg ? bp : entry.bodyPart, tg: draft.tg, sm: draft.sm, desc: draft.desc })
      delete entry.tg
      delete entry.sm
      delete entry.desc
      Object.assign(entry, rec)
    }
    return draft.id
  }
  const id = 'c' + uid()
  S.customEx = [...(S.customEx || []), customExRecord({ id, name: draft.name, bodyPart: bp, tg: draft.tg, sm: draft.sm, desc: draft.desc })]
  return id
}
