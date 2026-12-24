import { isWarmupRow } from './set-row.ts'
import type { activeEntriesView } from './active-workout.ts'

type EntryView = ReturnType<typeof activeEntriesView>[number]
export type WeightDoubt = { kind: 'heavy', weight: number, best: number } | { kind: 'missing' } | null

const LOADED = new Set<string | undefined>([
  'barbell', 'olympic barbell', 'ez barbell', 'trap bar', 'dumbbell', 'kettlebell', 'cable', 'leverage machine', 'smith machine',
])
const FAR_ABOVE = 1.5
const MARGIN = { kg: 20, lb: 45 }
const NEVER_LOGGED_LIMIT = { kg: 400, lb: 880 }

const takesWeight = ({ mode, columns }: EntryView) => mode !== 'cardio' && (columns.col1.f === 'weight' || columns.col2?.f === 'weight')

const heaviestUsual = (top: number, unit: EntryView['unit']) => (top > 0 ? Math.max(top * FAR_ABOVE, top + MARGIN[unit]) : NEVER_LOGGED_LIMIT[unit])

export function weightDoubt(view: EntryView, setIdx: number): WeightDoubt {
  const { entry, ex, mode, last, best, unit } = view
  const set = entry.sets[setIdx]
  if (!set || set.done || !takesWeight(view)) return null
  const weight = set.weight ?? 0
  const logged = entry.sets.filter(s => s.done && !isWarmupRow(s))
  const top = Math.max(best, ...logged.map(s => s.weight ?? 0))
  if (weight > 0) {
    return weight > heaviestUsual(top, unit) ? { kind: 'heavy', weight, best: top } : null
  }
  const usesNone = top === 0 && (!!last || logged.length > 0)
  return mode === 'reps' && LOADED.has(ex.eq) && !usesNone ? { kind: 'missing' } : null
}
