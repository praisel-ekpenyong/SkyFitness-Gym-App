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

export function deleteCustomEx(S: Profile, ex: CustomExercise): { ok: boolean, reason: string | null } {
  if (isUsedByActiveWorkout(S, ex.id)) return { ok: false, reason: 'active' }
  ;(S.workouts || []).forEach(w => (w.entries || []).forEach(e => {
    if (e.id === ex.id && !e.muscleSnapshot?.name && !e.name) e.name = ex.name
  }))
  S.customEx = (S.customEx || []).filter(x => x.id !== ex.id)
  actRoutine(S, { type: 'purgeExercise', exId: ex.id })
  S.favorites = (S.favorites || []).filter(id => id !== ex.id)
  return { ok: true, reason: null }
}

export function upsertCustomEx(S: Profile, draft: { id?: string, name: string, tg?: string, sm?: string[], desc?: string }): string {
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
