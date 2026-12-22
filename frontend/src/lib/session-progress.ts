import { isPerformed, workSets, doneWorkSets } from './set-row.ts'

import type { Workout, ActiveWorkout, Entry, Profile } from './types.ts'

export const isEntryIndex = (entries: readonly unknown[] | null | undefined, idx: unknown): boolean =>
  Array.isArray(entries) && typeof idx === 'number' && Number.isInteger(idx) && idx >= 0 && idx < entries.length

export const liveActive = (S: Profile): ActiveWorkout => S.active as ActiveWorkout

export function setsDone(w: Workout | ActiveWorkout | null | undefined): number {
  let n = 0
  ;(w?.entries || []).forEach(e => (e.sets || []).forEach(s => { if (isPerformed(s)) n++ }))
  return n
}

export function workSetsDone(w: { entries?: Entry[] } | null | undefined): number {
  return (w?.entries || []).reduce((n, e) => n + doneWorkSets(e).length, 0)
}

export const hasWork = (entryOrEntries: Entry | Entry[] | null | undefined, idx?: number | null): boolean => {
  const entry = Array.isArray(entryOrEntries) ? (idx == null ? undefined : entryOrEntries[idx]) : entryOrEntries
  return workSets(entry).some(set => !isPerformed(set))
}

export function isExerciseDone(entry: Entry | null | undefined): boolean {
  if (!entry || !Array.isArray(entry.sets)) return false
  return !hasWork(entry)
}

export function sessionProgress(active: { entries?: Entry[] } | null | undefined) {
  const entries = active?.entries || []
  const total = entries.reduce((n, e) => n + workSets(e).length, 0)
  const done = workSetsDone(active)
  const exDone = entries.filter(isExerciseDone).length
  const exTotal = entries.length
  return { done, total, remaining: total - done, exDone, exTotal, allDone: exTotal > 0 && exDone === exTotal }
}
