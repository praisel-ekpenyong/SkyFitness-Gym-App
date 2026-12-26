import { bodypartForMuscle } from './muscles.ts'
import { actRoutine } from './routines.ts'
import { customExRecord } from './custom-ex-record.ts'
import { uid } from './format.ts'
import type { Profile, CustomExercise } from './types.ts'

export function toggleFavorite(S: Profile, id: string): boolean {
  const cur = S.favorites || []
  const star = !cur.includes(id)
  S.favorites = star ? [...cur, id] : cur.filter(x => x !== id)
  return star
}

export function isUsedByActiveWorkout(S: Profile, id: string): boolean {
  return !!S.active?.entries?.some(e => e.id === id)
}

export function keepNameInLog(S: Profile, ex: CustomExercise) {
  (S.workouts || []).forEach(w => (w.entries || []).forEach(e => {
    if (e.id === ex.id && !e.muscleSnapshot?.name && !e.name) e.name = ex.name
  }))
}

export function deleteCustomEx(S: Profile, ex: CustomExercise): { ok: boolean, reason: string | null } {
  if (isUsedByActiveWorkout(S, ex.id)) return { ok: false, reason: 'active' }
  keepNameInLog(S, ex)
  S.customEx = (S.customEx || []).filter(x => x.id !== ex.id)
  actRoutine(S, { type: 'purgeExercise', exId: ex.id })
  S.favorites = (S.favorites || []).filter(id => id !== ex.id)
  return { ok: true, reason: null }
}

type CustomExDraft = { id?: string, name: string, tg?: string, sm?: string[] | string, desc?: string }

function customExFromDraft(S: Profile, draft: CustomExDraft): CustomExercise | null {
  const bp = bodypartForMuscle(draft.tg)
  const fields = { name: draft.name, tg: draft.tg, sm: draft.sm, desc: draft.desc }
  if (!draft.id) return customExRecord({ ...fields, id: 'c' + uid(), bodyPart: bp })
  const entry = (S.customEx || []).find(x => x.id === draft.id)
  return entry ? customExRecord({ ...entry, ...fields, bodyPart: draft.tg ? bp : entry.bodyPart }) : null
}

export function upsertCustomEx(S: Profile, draft: CustomExDraft, accepts: (record: CustomExercise) => boolean): string | null {
  const record = customExFromDraft(S, draft)
  if (!record) return draft.id ?? null
  if (!accepts(record)) return null
  const entry = (S.customEx || []).find(x => x.id === record.id)
  if (!entry) {
    S.customEx = [...(S.customEx || []), record]
    return record.id
  }
  delete entry.tg
  delete entry.sm
  delete entry.desc
  Object.assign(entry, record)
  return record.id
}
