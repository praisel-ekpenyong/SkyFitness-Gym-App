import { isExerciseDone, liveActive } from './session-progress.ts'
import { ownRest } from './target-config.ts'
import { plannedMode, isWorkSet, doneWorkSets } from './set-row.ts'
import { setProgressHighWater, supersetFlowStep } from './supersetFlow.ts'
import { stepOf } from './session-view.ts'
import { catalogueOfProfile } from './catalogue.ts'
import type { Profile, Entry } from './types.ts'

export type LoggedNotice = 'cardio' | 'timed'

function stepRest(S: Profile, entries: Entry[], stepEntries: number[]): number | null {
  const own = stepEntries.map(i => ownRest(entries[i]?.target))
  if (!own.some(sec => sec != null)) return null
  const profile = S.restSec > 0 ? S.restSec : 0
  return Math.max(...own.map(sec => sec ?? profile))
}

function settleUntick(entry: Entry, seededHw: number, undo: boolean) {
  if (undo) entry.hw = Math.min(seededHw, doneWorkSets(entry).length)
  else if (typeof entry.hw !== 'number') entry.hw = seededHw
}

export function toggleActiveSet(S: Profile, entryIdx: number, setIdx: number, undo = false) {
  const A = liveActive(S)
  const entry = A.entries[entryIdx]

  const set = entry.sets[setIdx]
  const preFlipDone = doneWorkSets(entry).length
  const seededHw = typeof entry.hw === 'number' ? entry.hw : preFlipDone
  set.done = !set.done
  const checked = set.done

  const mode = plannedMode(entry, catalogueOfProfile(S))
  const cardioEntry = mode === 'cardio'
  const timedEntry = mode === 'time'

  const step = stepOf(A.entries, entryIdx)
  const stepEntries = step?.entries ?? [entryIdx]
  const isLastStep = step?.isLast ?? true
  const stepDone = !!step?.isDone

  let exJustDone = false
  let workoutDone = false

  if (checked) {
    if (stepDone && isLastStep) {
      workoutDone = true
    }
    const hasWorkRows = entry.sets.some(isWorkSet)
    if (isExerciseDone(entry) && hasWorkRows) exJustDone = true
  }

  let newHighWater = seededHw
  let navigated = false
  let shouldRest = false
  let shouldStopRest = false

  if (checked) {
    const progress = setProgressHighWater(entry, seededHw)
    newHighWater = progress.highWater
    entry.hw = newHighWater
    if (progress.isNew) {
      if (stepDone) shouldStopRest = true
      if (!stepEntries || stepEntries.length <= 1) {
        if (!stepDone || !isLastStep) {
          shouldRest = true
        }
      } else {
        const flow = supersetFlowStep(A.entries, stepEntries, entryIdx)
        if (flow) {
          if (flow.groupDone) {
            if (!isLastStep) {
              shouldRest = true
            }
          } else {
            if (flow.nextIdx != null) {
              A.cur = flow.nextIdx
              navigated = true
            }
            if (flow.roundDone) {
              shouldRest = true
            }
          }
        }
      }
    }
  } else {
    settleUntick(entry, seededHw, undo)
  }

  let next
  if (workoutDone) next = { kind: 'open-finish', targetIdx: null }
  else if (navigated) next = { kind: 'advance-to', targetIdx: A.cur }
  else next = { kind: 'stay', targetIdx: null }

  const notice: LoggedNotice | null = exJustDone && cardioEntry ? 'cardio' : exJustDone && timedEntry ? 'timed' : null

  return {
    checked,
    mode,
    cur: A.cur,
    next,
    rest: { start: shouldRest, stop: shouldStopRest, sec: shouldRest ? stepRest(S, A.entries, stepEntries) : null },
    notice
  }
}
