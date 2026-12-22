import { EXDB } from './exercises-data.js'
import { withShoulderHeads } from './shoulder-heads.ts'
import { muscleKey } from './muscle-spelling.ts'
import { LOWER_BODY_CORRECTIONS, UPPER_BODY_CORRECTIONS, curationsByIdOf } from './catalogue-corrections.ts'

import type { CustomExercise, Entry, Target } from './types.ts'

export { EXDB }

export const CATALOGUE_CURATIONS: Record<string,{ tg?: string; smAdd?: string[]; smRemove?: string[] }> = curationsByIdOf([...LOWER_BODY_CORRECTIONS, ...UPPER_BODY_CORRECTIONS])

const removedBy = (ex: CustomExercise | null | undefined) => new Set((CATALOGUE_CURATIONS[ex?.id ?? '']?.smRemove || []).map(muscleKey))

export const smOf = (ex: CustomExercise | null | undefined): string[] => {
  const base = Array.isArray(ex?.sm) ? ex.sm : (ex?.sm ? [ex.sm] : [])
  const removed = removedBy(ex)
  return [...new Set([...base, ...(CATALOGUE_CURATIONS[ex?.id ?? '']?.smAdd || [])])]
    .filter(m => !removed.has(muscleKey(m)))
}

export const mgOf = (ex: CustomExercise | null | undefined): string | undefined => (ex?.mg && !removedBy(ex).has(muscleKey(ex.mg)) ? ex.mg : undefined)

export const EXIDX: Readonly<Record<string, CustomExercise>> = Object.freeze(Object.fromEntries(EXDB.map(e => {
  const curation = CATALOGUE_CURATIONS[e.id]
  if (curation) {
    const curated = (curation.tg ? { ...e, tg: curation.tg } : { ...e }) as CustomExercise
    curated.sm = smOf(curated)
    if (curated.mg && !mgOf(curated)) delete curated.mg
    return [e.id, withShoulderHeads(curated)]
  }
  return [e.id, withShoulderHeads(e)]
})))
export const BODYPARTS = [...new Set(EXDB.map(e => e.bodyPart))].sort()

export function equipmentOf(list: CustomExercise[]): string[] {
  const c: Record<string, number> = {}
  list.forEach(e => { if (e.eq) c[e.eq] = (c[e.eq] || 0) + 1 })
  return Object.keys(c).sort((a, b) => c[b] - c[a] || String(a).localeCompare(String(b)))
}

export const isCardio = (ex: CustomExercise | Partial<Entry> | Target | null | undefined): boolean => {
  if (!ex) return false
  if ('bodyPart' in ex && ex.bodyPart === 'cardio') return true
  const tg = String('tg' in ex ? ex.tg || '' : '').toLowerCase().trim()
  return tg === 'cardio' || tg === 'cardiovascular system'
}

export const isBodyweightEq = (ex: CustomExercise | null | undefined): boolean => ex?.eq === 'body weight'
