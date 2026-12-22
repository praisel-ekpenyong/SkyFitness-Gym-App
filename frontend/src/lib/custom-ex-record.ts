import type { CustomExercise } from './types.ts'

export function customExRecord(draft: { id: string; name: string; bodyPart: string; tg?: string; sm?: string[] | string | null; desc?: string; eq?: string }, { dropEmpty = false }: { dropEmpty?: boolean } = {}): CustomExercise {
  const keep = (v: string | undefined) => dropEmpty ? !!v : v !== undefined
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
