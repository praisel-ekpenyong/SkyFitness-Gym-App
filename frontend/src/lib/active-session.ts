import { buildSets, defaultConfig, cleanNote } from './target-config.ts'
import { liveActive } from './session-progress.ts'
import { nextPrescription, applyPrescription, routineAtStart } from './progression.ts'
import { withSetId } from './active-sets.ts'
import { uid } from './format.ts'
import { todayISO } from './dates.ts'
import { t } from './i18n.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { profileUnit } from './units.ts'
import { cloneProfile } from './profile/plain.ts'
import type { Profile, ActiveWorkout, Entry, Target, SetRow, Prescription } from './types.ts'
import type { Position } from './progression-stream.ts'

function seedSets(S: Profile, cfg: Target, routineId: string | null | undefined, prescription: Prescription, at: Position, repeatReps = false): SetRow[] {
  const guided = !repeatReps && prescription.kind !== 'off' && (cfg.reps ?? 0) > 0
  return buildSets(S, cfg, {
    routineId,
    seedWeightOnly: prescription.kind === 'first' || guided,
    at,
  })
}

export function createActiveWorkout(S: Profile, routineId: string | null | undefined, bw: number | null | undefined, { repeatReps = false }: { repeatReps?: boolean } = {}): ActiveWorkout {
  const routine = routineId ? (S.routines || []).find(r => r.id === routineId) : null
  const targets = routine ? routine.ex : []
  const entries = targets.map((cfg, index) => {
    const at = { entries: targets, index }
    const prescription = nextPrescription(S, cfg, routine, at)
    const sets = applyPrescription(seedSets(S, cfg, routine?.id, prescription, at, repeatReps), prescription).map(withSetId)
    const target: Target = cloneProfile(cfg)
    const entry: Entry = { id: cfg.id ?? '', group: cfg.group, target, sets, plan: prescription }
    const note = cleanNote(cfg.notes)
    if (note) {
      entry.notes = note
      target.notes = note
    } else {
      delete entry.notes
      delete target.notes
    }
    return entry
  })
  return {
    id: uid(),
    date: todayISO(),
    start: Date.now(),
    routineId: routine ? routine.id : null,
    ...(routine ? { routineProg: routine.prog ?? null } : {}),
    name: routine ? routine.name : t('Freestyle'),
    bw: bw || null,
    unit: profileUnit(S),
    cur: 0,
    entries,
  }
}

export function setActiveIndex(S: Profile, idx: number) {
  liveActive(S).cur = idx
}

export function discardActiveWorkout(S: Profile) {
  S.active = null
}

function activeSlot(S: Profile, target: Partial<Target>, index?: number): Position {
  const entries = S?.active?.entries || []
  return { entries, index: index ?? entries.length, replacement: target }
}

export function buildActiveEntry(S: Profile, exId: string, targetCfg: Partial<Target> = {}, index?: number): Entry {
  const routine = S?.active ? routineAtStart(S.active, S.routines) : null
  const freestyle = !S?.active?.routineId
  const full = { ...defaultConfig(exId, catalogueOfProfile(S)), ...targetCfg, id: exId }
  const at = activeSlot(S, { ...targetCfg, id: exId }, index)
  const prescription = freestyle ? null : nextPrescription(S, full, routine, at)
  const baseSets = prescription
    ? seedSets(S, full, S?.active?.routineId, prescription, at)
    : buildSets(S, full, { preferLast: true, at })
  const sets = (freestyle ? baseSets : applyPrescription(baseSets, prescription)).map(withSetId)
  const target: Partial<Target> = cloneProfile(targetCfg)
  const entry: Entry = { id: exId, target, sets, plan: prescription }
  const note = cleanNote(targetCfg.notes)
  if (note) {
    entry.notes = note
    target.notes = note
  } else {
    delete entry.notes
    delete target.notes
  }
  return entry
}

export function addActiveExercise(S: Profile, exId: string, targetCfg: Partial<Target> = {}): Entry {
  const A = liveActive(S)
  const cleanTarget = { ...targetCfg }
  delete cleanTarget.notes
  const entry = buildActiveEntry(S, exId, cleanTarget)
  A.entries.push(entry)
  A.cur = A.entries.length - 1
  return entry
}

export function removeActiveExercise(S: Profile, idx: number) {
  const A = liveActive(S)
  A.entries.splice(idx, 1)
  if (idx < A.cur) A.cur--
  if (A.cur >= A.entries.length) {
    A.cur = Math.max(0, A.entries.length - 1)
  }
}

export function replaceActiveExercise(S: Profile, idx: number, newExId: string, targetCfg: Partial<Target> = {}): Entry | null {
  if (!newExId) return null

  const A = liveActive(S)
  const oldEntry = A.entries[idx]
  const entry = buildActiveEntry(S, newExId, targetCfg, idx)
  if (oldEntry && oldEntry.group != null) {
    entry.group = oldEntry.group
  }

  A.entries[idx] = entry
  A.cur = Math.max(0, Math.min(idx, A.entries.length - 1))
  return entry
}

export function updateActiveExerciseNote(S: Profile, entryIdx: number, noteText: string) {
  const entry = liveActive(S).entries[entryIdx]
  const clean = cleanNote(noteText)
  if (clean) {
    entry.notes = clean
  } else {
    delete entry.notes
  }
}

export function moveActiveExercise(S: Profile, idx: number, dir: number): boolean {
  if (dir !== -1 && dir !== 1) return false
  const A = liveActive(S)
  const targetIdx = idx + dir
  if (targetIdx < 0 || targetIdx >= A.entries.length) return false

  const entries = A.entries
  const temp = entries[idx]
  entries[idx] = entries[targetIdx]
  entries[targetIdx] = temp

  A.cur = targetIdx

  return true
}

