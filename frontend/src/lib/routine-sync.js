
import { cleanNote } from './target-config.js'
import { doneWorkSets } from './set-row.js'
import { cleanupSg, supersetGroups } from './supersetFlow.js'
import { uid } from './format.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Workout} Workout */

/**
 * One difference between a Routine and the Workout that came from it, as data: the UI turns
 * each kind into a label. `ids` are the exercise ids involved, in display order (`replaced` is
 * old then new). `from` and `to` are the planned and performed set counts of a `sets` change.
 * @typedef {Object} SyncChange
 * @property {'replaced' | 'reordered' | 'superset' | 'unlinkedSuperset' | 'added' | 'removed' | 'sets' | 'noteUpdated' | 'noteRemoved'} kind
 * @property {string[]} ids
 * @property {number} [from]
 * @property {number} [to]
 */

/** @param {string | undefined} str @returns {string} */
export function toTitleCase(str) {
  if (!str) return ''
  return String(str)
    .split(' ')
    .map(word => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ')
}

/**
 * Detect replacements, additions, removals, and reorderings between a Routine and an ActiveWorkout.
 * @param {Target[]} routineExercises
 * @param {Entry[]} workoutEntries
 */
export function detectStructuralChanges(routineExercises, workoutEntries) {
  const rIds = routineExercises.map(e => e.id ?? '')
  const wIds = workoutEntries.map(e => e.id)

  const trulyRemoved = rIds.filter(id => !wIds.includes(id))
  const trulyAdded = wIds.filter(id => !rIds.includes(id))

  const commonR = rIds.filter(id => wIds.includes(id))
  const commonW = wIds.filter(id => rIds.includes(id))
  const isReordered = commonR.some((id, idx) => id !== commonW[idx])

  /** @type {Array<{ from: string, to: string }>} */
  const replacements = []
  /** @type {string[]} */
  const additions = []
  /** @type {string[]} */
  const removals = []

  const matchedRemoved = new Set()
  const matchedAdded = new Set()

  /** @param {string[]} rSlice @param {string[]} wSlice */
  function pairSegments(rSlice, wSlice) {
    const rSeg = rSlice.filter(id => trulyRemoved.includes(id) && !matchedRemoved.has(id))
    const wSeg = wSlice.filter(id => trulyAdded.includes(id) && !matchedAdded.has(id))
    const pairCount = Math.min(rSeg.length, wSeg.length)
    for (let k = 0; k < pairCount; k++) {
      replacements.push({ from: rSeg[k], to: wSeg[k] })
      matchedRemoved.add(rSeg[k])
      matchedAdded.add(wSeg[k])
    }
  }

  if (rIds.length === wIds.length) {
    for (let i = 0; i < rIds.length; i++) {
      if (trulyRemoved.includes(rIds[i]) && trulyAdded.includes(wIds[i])) {
        replacements.push({ from: rIds[i], to: wIds[i] })
        matchedRemoved.add(rIds[i])
        matchedAdded.add(wIds[i])
      }
    }
  } else {
    let rIdx = 0
    let wIdx = 0
    for (const commonId of commonR) {
      const nextR = rIds.indexOf(commonId, rIdx)
      const nextW = wIds.indexOf(commonId, wIdx)
      pairSegments(rIds.slice(rIdx, nextR), wIds.slice(wIdx, nextW))
      rIdx = nextR + 1
      wIdx = nextW + 1
    }
    pairSegments(rIds.slice(rIdx), wIds.slice(wIdx))
  }

  for (const id of trulyRemoved) {
    if (!matchedRemoved.has(id)) removals.push(id)
  }
  for (const id of trulyAdded) {
    if (!matchedAdded.has(id)) additions.push(id)
  }

  /** @type {SyncChange[]} */
  const changes = [
    ...replacements.map(rep => ({ kind: /** @type {const} */ ('replaced'), ids: [rep.from, rep.to] })),
    ...additions.map(id => ({ kind: /** @type {const} */ ('added'), ids: [id] })),
    ...removals.map(id => ({ kind: /** @type {const} */ ('removed'), ids: [id] })),
  ]
  if (isReordered) changes.push({ kind: 'reordered', ids: [] })

  return {
    replacements,
    additions,
    removals,
    isReordered,
    changes,
  }
}

/**
 * Detect superset pairings added or unlinked between a Routine and an ActiveWorkout.
 * @param {Target[]} routineExercises
 * @param {Target[]} syncedExercises
 * @param {Array<{ from: string, to: string }>} replacements
 * @returns {SyncChange[]}
 */
export function detectSupersetChanges(
  routineExercises,
  syncedExercises,
  replacements
) {
  const repMap = new Map(replacements.map(r => [r.from, r.to]))
  const routineGroups = supersetGroups(routineExercises).filter(g => g.length >= 2)
  const workoutGroups = supersetGroups(syncedExercises).filter(g => g.length >= 2)

  const routineSupersets = routineGroups.map(g => g.map(idx => {
    const origId = routineExercises[idx].id ?? ''
    return repMap.get(origId) || origId
  }))
  const workoutSupersets = workoutGroups.map(g => g.map(idx => syncedExercises[idx].id ?? ''))

  /** @param {string[]} ids */
  const keyOf = ids => ids.join('+')
  const routineKeys = new Set(routineSupersets.map(keyOf))
  const workoutKeys = new Set(workoutSupersets.map(keyOf))

  /** @type {SyncChange[]} */
  const changes = []

  for (const ids of workoutSupersets) {
    if (!routineKeys.has(keyOf(ids))) changes.push({ kind: 'superset', ids })
  }

  for (let i = 0; i < routineSupersets.length; i++) {
    if (!workoutKeys.has(keyOf(routineSupersets[i]))) {
      changes.push({ kind: 'unlinkedSuperset', ids: routineGroups[i].map(idx => routineExercises[idx].id ?? '') })
    }
  }

  return changes
}

/**
 * Match each workout entry (excluding additions and replacements) to its original routine slot.
 * @param {Target[]} routineExercises
 * @param {Entry[]} workoutEntries
 * @param {string[]} additions
 * @param {Array<{ from: string, to: string }>} replacements
 * @returns {Array<{ orig: Target, entry: Entry }>}
 */
function matchedRoutineEntries(routineExercises, workoutEntries, additions, replacements) {
  const matchedIndices = new Set()
  /** @type {Array<{ orig: Target, entry: Entry }>} */
  const pairs = []
  for (let wIdx = 0; wIdx < workoutEntries.length; wIdx++) {
    const entry = workoutEntries[wIdx]
    if (additions.includes(entry.id)) continue
    if (replacements.some(r => r.to === entry.id)) continue

    let origIdx = -1
    if (
      routineExercises.length === workoutEntries.length &&
      routineExercises[wIdx]?.id === entry.id &&
      !matchedIndices.has(wIdx)
    ) {
      origIdx = wIdx
    } else {
      origIdx = routineExercises.findIndex(
        (e, i) => e.id === entry.id && !matchedIndices.has(i)
      )
    }
    if (origIdx === -1) continue
    matchedIndices.add(origIdx)
    pairs.push({ orig: routineExercises[origIdx], entry })
  }
  return pairs
}

/**
 * Compute the Routine sync diff and projected `ex` list from an ActiveWorkout.
 * @param {Routine | null | undefined} routine
 * @param {ActiveWorkout | Workout | null | undefined} activeWorkout
 * @returns {{ hasDiff: boolean, changes: SyncChange[], syncedEx: Target[] }}
 */
export function diffRoutineWithWorkout(routine, activeWorkout) {
  if (
    !routine ||
    !Array.isArray(routine.ex) ||
    !activeWorkout ||
    !activeWorkout.routineId ||
    !Array.isArray(activeWorkout.entries)
  ) {
    return {
      hasDiff: false,
      changes: [],
      syncedEx: routine && Array.isArray(routine.ex) ? [...routine.ex] : [],
    }
  }

  if (routine.id && activeWorkout.routineId !== routine.id) {
    return {
      hasDiff: false,
      changes: [],
      syncedEx: [...routine.ex],
    }
  }

  const syncedEx = activeWorkout.entries.map(entry => {
    const target = entry.target || {}
    const doneCount = doneWorkSets(entry).length
    const sets = doneCount > 0 ? doneCount : (target.sets || 3)

    /** @type {Target} */
    const projected = {
      ...target,
      id: entry.id,
      sets,
    }

    if (entry.group) {
      projected.group = entry.group
    } else {
      delete projected.group
    }

    const note = cleanNote(entry.notes)
    if (note) {
      projected.notes = note
    } else {
      delete projected.notes
    }

    return projected
  })

  cleanupSg(syncedEx)

  const routineExercises = routine.ex
  const workoutEntries = activeWorkout.entries

  const {
    replacements,
    additions,
    changes: structuralChanges,
  } = detectStructuralChanges(routineExercises, workoutEntries)

  const supersetChanges = detectSupersetChanges(
    routineExercises,
    syncedEx,
    replacements
  )

  const matchedPairs = matchedRoutineEntries(routineExercises, workoutEntries, additions, replacements)

  /** @type {SyncChange[]} */
  const setCountChanges = []
  for (const { orig, entry } of matchedPairs) {
    const doneCount = doneWorkSets(entry).length
    if (doneCount > 0 && doneCount !== orig.sets) {
      setCountChanges.push({ kind: 'sets', ids: [entry.id], from: orig.sets, to: doneCount })
    }
  }

  /** @type {SyncChange[]} */
  const noteChanges = []
  for (const { orig, entry } of matchedPairs) {
    const workoutNote = cleanNote(entry.notes)
    const origNote = cleanNote(orig.notes)

    if (workoutNote !== origNote) {
      noteChanges.push({ kind: workoutNote ? 'noteUpdated' : 'noteRemoved', ids: [entry.id] })
    }
  }

  const changes = [
    ...structuralChanges,
    ...supersetChanges,
    ...setCountChanges,
    ...noteChanges,
  ]

  const hasDiff = changes.length > 0

  return {
    hasDiff,
    changes,
    syncedEx,
  }
}

/**
 * Replace `routine.ex` with `syncedEx`.
 * @param {Profile} S
 * @param {string} routineId
 * @param {Target[]} syncedEx
 * @returns {boolean}
 */
export function syncRoutineFromWorkout(S, routineId, syncedEx) {
  if (!S || !Array.isArray(S.routines) || !routineId || !Array.isArray(syncedEx)) {
    return false
  }
  const routine = S.routines.find(r => r && r.id === routineId)
  if (!routine) return false

  routine.ex = syncedEx.map(e => ({ ...e, rowId: typeof e?.rowId === 'string' && e.rowId ? e.rowId : uid() }))
  return true
}
