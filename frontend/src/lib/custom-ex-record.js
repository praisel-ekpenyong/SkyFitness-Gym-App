/** @typedef {import('./types.js').CustomExercise} CustomExercise */

/**
 * Build a clean Custom exercise record from a draft. The one place the
 * Custom exercise field list lives: create, Plan export, Plan import and CSV
 * import all go through it. `tg` and `desc` keep whatever the draft gives
 * (an empty string stays), except with `dropEmpty`, which Plan files use to
 * leave empty ones out.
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
