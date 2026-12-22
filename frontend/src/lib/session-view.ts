import { supersetGroups } from './supersetFlow.ts'
import { sessionProgress } from './session-progress.ts'
import { isWarmupRow, workSets, doneWorkSets, isPerformed, plannedMode, columnsFor } from './set-row.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { effortOf } from './effort.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { best } from './training-log.ts'
import { previousWorkoutOf } from './progression-stream.ts'
import { profileUnit } from './units.ts'
import type { ActiveWorkout, Entry, Profile, SetRow } from './types.ts'

const setsOf = (e: Entry | null | undefined): SetRow[] => (Array.isArray(e?.sets) ? e.sets : [])

export function activeWorkoutView(active: (Pick<ActiveWorkout, 'entries'> & Partial<Pick<ActiveWorkout, 'cur'>>) | null | undefined) {
  const entries = Array.isArray(active?.entries) ? active.entries : []
  const { steps, entryProgress } = readSteps(entries)
  const cur = Math.min(active?.cur ?? 0, Math.max(0, entries.length - 1))
  const stepIdx = steps.findIndex(s => s.entries.includes(cur))
  const step = steps[stepIdx] ?? null
  const nextStep = step?.isDone ? steps[stepIdx + 1] ?? null : null
  const progress = sessionProgress({ entries })
  const canPrev = stepIdx > 0
  const canNext = stepIdx >= 0 && stepIdx < steps.length - 1
  const hasPerformed = entries.map(e => setsOf(e).some(isPerformed))
  return { steps, cur, stepIdx, step, nextStep, canPrev, canNext, progress, entryProgress, hasPerformed, finishGate: finishGate(entries, progress) }
}

export function activeEntriesView(S: Profile | null | undefined) {
  if (!S?.active?.entries?.length) return []
  const entries = S.active.entries
  const catalogue = catalogueOfProfile(S)
  const unit = profileUnit(S)
  const effort = effortOf(S)
  const prospective = readProspectivePrescription(S.active, S)
  return entries.map((entry, entryIdx) => {
    const ex = catalogue.getOrUnknown(entry.id)
    const mode = plannedMode(entry, catalogue)
    return {
      entry,
      ex,
      mode,
      columns: columnsFor(entry, catalogue, { unit, effort }),
      last: previousWorkoutOf(S, {
        target: { ...(entry.target || {}), id: entry.id },
        routineId: S.active?.routineId ?? null,
        at: { entries, index: entryIdx },
      }),
      best: mode === 'cardio' ? 0 : best(S, entry.id),
      reading: prospective.items[entryIdx] ?? null,
      milestone: (setIdx: number) => prospective.milestone(entryIdx, setIdx),
      unit,
    }
  })
}

function readSteps(entries: Entry[]) {
  const entryProgress = entries.map(e => ({ done: doneWorkSets(e).length, total: workSets(e).length }))
  const groups = supersetGroups(entries)
  const steps = groups.map((idxs, k) => {
    const done = idxs.reduce((n, i) => n + entryProgress[i].done, 0)
    const total = idxs.reduce((n, i) => n + entryProgress[i].total, 0)
    return { entries: idxs, done, total, isDone: total > 0 && done === total, isLast: k === groups.length - 1 }
  })
  return { steps, entryProgress }
}

export function stepOf(entries: Entry[] | null | undefined, entryIdx: number): { entries: number[], done: number, total: number, isDone: boolean, isLast: boolean } | null {
  return readSteps(Array.isArray(entries) ? entries : []).steps.find(s => s.entries.includes(entryIdx)) ?? null
}

function finishGate(entries: Entry[], progress: { done: number, remaining: number }): 'warmups-only' | 'empty' | 'early' | 'complete' {
  if (!progress.done) {
    const warmupLogged = entries.some(e => setsOf(e).some(s => isPerformed(s) && isWarmupRow(s)))
    return warmupLogged ? 'warmups-only' : 'empty'
  }
  return progress.remaining > 0 ? 'early' : 'complete'
}
