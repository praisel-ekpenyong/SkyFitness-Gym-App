import { buildSets, defaultConfig, cleanNote } from './target-config.js'
import { liveActive } from './session-progress.js'
import { nextPrescription, applyPrescription } from './progression.js'
import { prefillOf } from './progression-stream.js'
import { withSetId } from './active-sets.js'
import { uid } from './format.js'
import { todayISO } from './dates.js'
import { t } from './i18n.js'
import { catalogueOfProfile } from './catalogue.js'
import { profileUnit } from './units.js'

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
 * @param {import('./progression-stream.js').Position} at
 * @returns {SetRow[]}
 */
function seedSets(S, cfg, routineId, prescription, at) {
  return buildSets(S, cfg, {
    routineId,
    seedWeightOnly: prescription.kind === 'first',
    last: prefillOf(S, { target: cfg, routineId, at }),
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
    const at = { entries: targets, index }
    const prescription = nextPrescription(S, cfg, routine, at)
    const sets = applyPrescription(seedSets(S, cfg, routine?.id, prescription, at), prescription).map(withSetId)
    /** @type {Target} */
    const target = { ...cfg }
    /** @type {Entry} */
    const entry = { id: cfg.id ?? '', group: cfg.group, target, sets, plan: prescription }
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
 * The position a new Entry takes in the Active workout: at `index`, else at the end.
 * @param {Profile} S
 * @param {Partial<Target>} target - The Target that will occupy the slot.
 * @param {number} [index]
 * @returns {import('./progression-stream.js').Position}
 */
function activeSlot(S, target, index) {
  const entries = S?.active?.entries || []
  return { entries, index: index ?? entries.length, replacement: target }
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
  const full = { ...defaultConfig(exId, catalogueOfProfile(S)), ...targetCfg, id: exId }
  const at = activeSlot(S, { ...targetCfg, id: exId }, index)
  const prescription = freestyle ? null : nextPrescription(S, full, routine, at)
  const baseSets = prescription
    ? seedSets(S, full, S?.active?.routineId, prescription, at)
    : buildSets(S, full, { preferLast: true, last: prefillOf(S, { target: full, routineId: null, at }) })
  const sets = (freestyle ? baseSets : applyPrescription(baseSets, prescription)).map(withSetId)
  /** @type {Partial<Target>} */
  const target = { ...targetCfg }
  /** @type {Entry} */
  const entry = { id: exId, target, sets, plan: prescription }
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
  if (oldEntry && oldEntry.group != null) {
    entry.group = oldEntry.group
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

  A.cur = targetIdx

  return true
}

