import { EXDB } from '../exercises-data.js'
import { uid } from '../format.ts'
import { isRecord } from './plain.ts'
import { exerciseIdText, mapArray, mapExerciseIds } from './exercise-ids.ts'

const BUILT_IN_IDS = new Set(EXDB.map(ex => ex.id))

export function renameClashingCustomIds(S: Record<string, unknown>): Record<string, unknown> {
  const renamed: Map<string, string> = new Map()
  const customEx = mapArray(S.customEx, ex => {
    if (!isRecord(ex)) return ex
    const key = exerciseIdText(ex.id)
    if (key === null || !BUILT_IN_IDS.has(key)) return ex
    const id = renamed.get(key) ?? 'c' + uid()
    renamed.set(key, id)
    return { ...ex, id }
  })
  if (!renamed.size) return S

  return mapExerciseIds({ ...S, customEx }, id => renamed.get(exerciseIdText(id) ?? '') ?? id)
}
