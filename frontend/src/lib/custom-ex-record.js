/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * Build a clean Custom exercise record from a draft. The one place the
 * Custom exercise field list lives: create, Plan export, Plan import and CSV
 * import all go through it.
 * @param {{ id: string, n: string, bp: string, tg?: string, sm?: string[] | string | null, desc?: string, eq?: string }} draft
 * @returns {CustomExercise}
 */
export function customExRecord(draft) {
  const sm = draft.sm == null || draft.sm === '' ? null : Array.isArray(draft.sm) ? draft.sm : [draft.sm]
  return {
    id: draft.id,
    n: draft.n,
    bp: draft.bp,
    ...(draft.tg ? { tg: draft.tg } : {}),
    ...(sm ? { sm } : {}),
    ...(draft.desc ? { desc: draft.desc } : {}),
    eq: draft.eq || 'custom',
    custom: true,
  }
}
