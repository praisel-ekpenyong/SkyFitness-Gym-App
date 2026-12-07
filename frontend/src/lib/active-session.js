import { buildSets, defaultConfig, cleanNote, liveActive } from './workout-model.js'
import { nextPrescription, slotTargets, prefillPick, applyPrescription } from './progression.js'
import { withSetId } from './active-sets.js'
import { uid } from './format.js'
import { todayISO } from './dates.js'
import { t } from './i18n.js'
import { cleanupSg } from './supersetFlow.js'
import { catalogueOf } from './catalogue.js'
import { profileUnit } from './units.js'
import { writePrescriptionRecord } from './prescription-record.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Prescription} Prescription */

/**
 * @param {Profile} S
 * @param {Target} cfg
 * @param {string | null | undefined} routineId
 * @param {Prescription} prescription
 * @param {import('./progression.js').Slot} slot
 * @returns {SetRow[]}
 */
function seedSets(S, cfg, routineId, prescription, slot) {
  return buildSets(S, cfg, {
    routineId,
    seedWeightOnly: prescription.kind === 'first',
    pick: prefillPick(S, cfg, routineId, slot),
  })
}

/**
 * Create a new ActiveWorkout from a Routine (or Freestyle when `routineId` is null).
 * @param {Profile} S
 * @param {string | null | undefined} routineId
 * @param {number | null | undefined} bw
 * @returns {ActiveWorkout}
 */
export function createActiveWorkout(S, routineId, bw) {
  const routine = routineId ? (S.routines || []).find(r => r.id === routineId) : null
  const targets = routine ? routine.ex : []
  const entries = targets.map((cfg, index) => {
    const slot = { targets, index }
    const prescription = nextPrescription(S, cfg, routine, slot)
    const sets = applyPrescription(seedSets(S, cfg, routine?.id, prescription, slot), prescription).map(withSetId)
    /** @type {Target} */
    const target = { ...cfg }
    /** @type {Entry} */
    const entry = writePrescriptionRecord({ id: cfg.id ?? '', sg: cfg.sg, target, sets }, prescription)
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
    d: todayISO(),
    start: Date.now(),
    routineId: routine ? routine.id : null,
    name: routine ? routine.name : t('Freestyle'),
    bw: bw || null,
    unit: profileUnit(S),
    cur: 0,
    entries,
  }
}

/**
 * @param {Profile} S
 * @param {number} idx
 */
export function setActiveIndex(S, idx) {
  liveActive(S).cur = idx
}

/**
 * @param {Profile} S
 */
export function discardActiveWorkout(S) {
  S.active = null
}

/**
 * The slot a new Entry takes in the Active workout: at `index`, else at the end.
 * @param {Profile} S
 * @param {Partial<Target>} target
 * @param {number} [index]
 * @returns {import('./progression.js').Slot}
 */
function activeSlot(S, target, index) {
  const targets = slotTargets(S?.active?.entries || [])
  const at = index ?? targets.length
  targets[at] = target
  return { targets, index: at }
}

/**
 * Build a fresh ActiveWorkout Entry for `exId`.
 * @param {Profile} S
 * @param {string} exId
 * @param {Partial<Target>} [targetCfg={}]
 * @param {number} [index] - The position the Entry takes; at the end by default.
 * @returns {Entry}
 */
export function buildActiveEntry(S, exId, targetCfg = {}, index) {
  const routine = S?.active?.routineId ? (S.routines || []).find(r => r.id === S.active?.routineId) : null
  const freestyle = !S?.active?.routineId
  const full = { ...defaultConfig(exId, catalogueOf(S?.customEx)), ...targetCfg, id: exId }
  const slot = activeSlot(S, { ...targetCfg, id: exId }, index)
  const prescription = freestyle ? null : nextPrescription(S, full, routine, slot)
  const baseSets = prescription
    ? seedSets(S, full, S?.active?.routineId, prescription, slot)
    : buildSets(S, full, { preferLast: true, pick: prefillPick(S, full, null, slot) })
  const sets = (freestyle ? baseSets : applyPrescription(baseSets, prescription)).map(withSetId)
  /** @type {Partial<Target>} */
  const target = { ...targetCfg }
  /** @type {Entry} */
  const entry = writePrescriptionRecord({ id: exId, target, sets }, prescription)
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

/**
 * @param {Profile} S
 * @param {string} exId
 * @param {Partial<Target>} [targetCfg={}]
 * @returns {Entry}
 */
export function addActiveExercise(S, exId, targetCfg = {}) {
  const A = liveActive(S)
  const cleanTarget = { ...targetCfg }
  delete cleanTarget.notes
  const entry = buildActiveEntry(S, exId, cleanTarget)
  delete entry.notes
  if (entry.target) delete entry.target.notes
  A.entries.push(entry)
  A.cur = A.entries.length - 1
  return entry
}

/**
 * @param {Profile} S
 * @param {number} idx
 */
export function removeActiveExercise(S, idx) {
  const A = liveActive(S)
  A.entries.splice(idx, 1)
  cleanupSg(A.entries)
  if (idx < A.cur) A.cur--
  if (A.cur >= A.entries.length) {
    A.cur = Math.max(0, A.entries.length - 1)
  }
}

/**
 * @param {Profile} S
 * @param {number} idx
 * @param {string} newExId
 * @param {Partial<Target>} [targetCfg={}]
 * @returns {Entry | null}
 */
export function replaceActiveExercise(S, idx, newExId, targetCfg = {}) {
  if (!newExId) return null

  const A = liveActive(S)
  const oldEntry = A.entries[idx]
  const note = cleanNote(targetCfg.notes)
  const cleanTarget = { ...targetCfg }
  if (note) {
    cleanTarget.notes = note
  } else {
    delete cleanTarget.notes
  }
  const entry = buildActiveEntry(S, newExId, cleanTarget, idx)
  if (note) {
    entry.notes = note
    if (entry.target) entry.target.notes = note
  } else {
    delete entry.notes
    if (entry.target) delete entry.target.notes
  }
  if (oldEntry && oldEntry.sg != null) {
    entry.sg = oldEntry.sg
  }

  A.entries[idx] = entry
  A.cur = Math.max(0, Math.min(idx, A.entries.length - 1))
  return entry
}

/**
 * @param {Profile} S
 * @param {number} entryIdx
 * @param {string} noteText
 */
export function updateActiveExerciseNote(S, entryIdx, noteText) {
  const entry = liveActive(S).entries[entryIdx]
  const clean = cleanNote(noteText)
  if (clean) {
    entry.notes = clean
  } else {
    delete entry.notes
  }
}

/**
 * @param {Profile} S
 * @param {number} idx
 * @param {number} dir
 * @returns {boolean}
 */
export function moveActiveExercise(S, idx, dir) {
  if (dir !== -1 && dir !== 1) return false
  const A = liveActive(S)
  const targetIdx = idx + dir
  if (targetIdx < 0 || targetIdx >= A.entries.length) return false

  const entries = A.entries
  const temp = entries[idx]
  entries[idx] = entries[targetIdx]
  entries[targetIdx] = temp

  cleanupSg(entries)

  A.cur = targetIdx

  return true
}

