/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * @param {{ id: string, name: string, bodyPart: string, tg?: string, sm?: string[] | string | null, desc?: string, eq?: string }} draft
 * @param {{ dropEmpty?: boolean }} [opts]
 * @returns {CustomExercise}
 */
export function customExRecord(draft, { dropEmpty = false } = {}) {
  const keep = (/** @type {string | undefined} */ v) => dropEmpty ? !!v : v !== undefined
  const sm = draft.sm == null || draft.sm === '' ? null : Array.isArray(draft.sm) ? draft.sm : [draft.sm]
  return {
    id: draft.id,
    name: draft.name,
    bodyPart: draft.bodyPart,
    ...(keep(draft.tg) ? { tg: draft.tg } : {}),
    ...(sm ? { sm } : {}),
    ...(keep(draft.desc) ? { desc: draft.desc } : {}),
    eq: draft.eq || 'custom',
    custom: true,
  }
}
