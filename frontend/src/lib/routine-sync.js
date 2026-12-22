
import { cleanNote } from './target-config.js'
import { doneWorkSets } from './set-row.js'
import { cleanupSg, supersetGroups } from './supersetFlow.js'
import { uid } from './format.js'

/** @typedef {import('./types.ts').Profile} Profile */
/** @typedef {import('./types.ts').Routine} Routine */
/** @typedef {import('./types.ts').Target} Target */
/** @typedef {import('./types.ts').Entry} Entry */
/** @typedef {import('./types.ts').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.ts').Workout} Workout */

/**
 * @typedef {Object} SyncChange
 * @property {'replaced' | 'reordered' | 'superset' | 'unlinkedSuperset' | 'added' | 'removed' | 'sets' | 'noteUpdated' | 'noteRemoved'} kind
 * @property {string[]} ids
 * @property {number} [from]
 * @property {number} [to]
 */

/**
 * @param {string | undefined} str
 * @returns {string}
 */
export function toTitleCase(str) {
  if (!str) return ''
  return String(str)
    .split(' ')
    .map(word => (word ? word[0].toUpperCase() + word.slice(1) : ''))
    .join(' ')
}

/**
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

  /**
   * @param {string[]} rSlice
   * @param {string[]} wSlice
   */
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
 * @param {Target[]} routineExercises
 * @param {Target[]} projectedExercises
 * @param {Array<{ from: string, to: string }>} replacements
 * @returns {SyncChange[]}
 */
export function detectSupersetChanges(
  routineExercises,
  projectedExercises,
  replacements
) {
  const repMap = new Map(replacements.map(r => [r.from, r.to]))
  const routineGroups = supersetGroups(routineExercises).filter(g => g.length >= 2)
  const workoutGroups = supersetGroups(projectedExercises).filter(g => g.length >= 2)

  const routineSupersets = routineGroups.map(g => g.map(idx => {
    const origId = routineExercises[idx].id ?? ''
    return repMap.get(origId) || origId
  }))
  const workoutSupersets = workoutGroups.map(g => g.map(idx => projectedExercises[idx].id ?? ''))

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
 * @param {Target[]} routineExercises
 * @param {Entry[]} workoutEntries
 * @returns {Array<{ orig: Target, entry: Entry }>}
 */
function matchedRoutineEntries(routineExercises, workoutEntries) {
  const matchedIndices = new Set()
  /** @type {Array<{ orig: Target, entry: Entry }>} */
  const pairs = []
  for (let wIdx = 0; wIdx < workoutEntries.length; wIdx++) {
    const entry = workoutEntries[wIdx]
    const inPlace =
      routineExercises.length === workoutEntries.length &&
      routineExercises[wIdx]?.id === entry.id &&
      !matchedIndices.has(wIdx)
    const origIdx = inPlace
      ? wIdx
      : routineExercises.findIndex((e, i) => e.id === entry.id && !matchedIndices.has(i))
    if (origIdx === -1) continue
    matchedIndices.add(origIdx)
    pairs.push({ orig: routineExercises[origIdx], entry })
  }
  return pairs
}

/**
 * @param {Entry} entry
 * @returns {Target}
 */
function projectWorkoutEntry(entry) {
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
}

/**
 * @param {Routine | null | undefined} routine
 * @param {ActiveWorkout | Workout | null | undefined} activeWorkout
 * @returns {{ hasDiff: boolean, changes: SyncChange[] }}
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
    }
  }

  if (routine.id && activeWorkout.routineId !== routine.id) {
    return {
      hasDiff: false,
      changes: [],
    }
  }

  const projected = activeWorkout.entries.map(projectWorkoutEntry)

  cleanupSg(projected)

  const routineExercises = routine.ex
  const workoutEntries = activeWorkout.entries

  const {
    replacements,
    changes: structuralChanges,
  } = detectStructuralChanges(routineExercises, workoutEntries)

  const supersetChanges = detectSupersetChanges(
    routineExercises,
    projected,
    replacements
  )

  const matchedPairs = matchedRoutineEntries(routineExercises, workoutEntries)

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
  }
}

/**
 * @param {Target[]} routineEx
 * @param {Entry[]} entries
 * @returns {string[]}
 */
export function removedRoutineRowIds(routineEx, entries) {
  const matched = new Set()
  entries.forEach((entry, wIdx) => {
    const rowId = entry.target?.rowId
    let idx = typeof rowId === 'string' && rowId
      ? routineEx.findIndex((e, i) => e.rowId === rowId && e.id === entry.id && !matched.has(i))
      : -1
    if (idx === -1) {
      const inPlace =
        routineEx.length === entries.length &&
        routineEx[wIdx]?.id === entry.id &&
        !matched.has(wIdx)
      idx = inPlace
        ? wIdx
        : routineEx.findIndex((e, i) => e.id === entry.id && !matched.has(i))
    }
    if (idx !== -1) matched.add(idx)
  })
  routineEx.forEach(row => {
    if (typeof row.rowId !== 'string' || !row.rowId) row.rowId = uid()
  })
  return routineEx.filter((_, i) => !matched.has(i)).map(row => /** @type {string} */ (row.rowId))
}

/**
 * @param {Profile} S
 * @param {string} workoutId
 * @returns {boolean}
 */
export function syncRoutineFromWorkout(S, workoutId) {
  if (!S || !Array.isArray(S.routines) || !Array.isArray(S.workouts) || !workoutId) {
    return false
  }
  const workout = S.workouts.find(w => w && w.id === workoutId)
  if (!workout?.routineId || !Array.isArray(workout.entries)) return false
  const routine = S.routines.find(r => r && r.id === workout.routineId)
  if (!routine || !Array.isArray(routine.ex)) return false

  const entries = workout.entries
  const removed = new Set(
    (Array.isArray(workout.removedRoutineRowIds) ? workout.removedRoutineRowIds : [])
      .filter(id => typeof id === 'string' && id),
  )
  const routineEx = removed.size
    ? routine.ex.filter(row => !(typeof row.rowId === 'string' && removed.has(row.rowId)))
    : routine.ex
  const projected = entries.map(projectWorkoutEntry)

  const matchedByRoutine = new Map()
  const usedRoutine = new Set()
  entries.forEach((entry, wIdx) => {
    const inPlace =
      routineEx.length === entries.length &&
      routineEx[wIdx]?.id === entry.id &&
      !usedRoutine.has(wIdx)
    const rIdx = inPlace
      ? wIdx
      : routineEx.findIndex((e, i) => e?.id === entry.id && !usedRoutine.has(i))
    if (rIdx === -1) return
    usedRoutine.add(rIdx)
    matchedByRoutine.set(rIdx, wIdx)
  })

  const matchedWorkout = new Set(matchedByRoutine.values())

  const working = routineEx.map((row, rIdx) => {
    const wIdx = matchedByRoutine.get(rIdx)
    if (wIdx === undefined) {
      return { row: { ...row }, wIdx: null }
    }
    const entry = entries[wIdx]
    const merged = { ...row }
    const doneCount = doneWorkSets(entry).length
    if (doneCount > 0) merged.sets = doneCount
    const workoutNote = cleanNote(entry.notes)
    if (workoutNote) merged.notes = workoutNote
    else delete merged.notes
    if (entry.group) merged.group = entry.group
    else delete merged.group
    return { row: merged, wIdx }
  })

  const placed = new Set(matchedWorkout)
  entries.forEach((entry, wIdx) => {
    if (placed.has(wIdx)) return
    const item = { row: { ...projected[wIdx] }, wIdx }
    let anchor = -1
    for (let prev = wIdx - 1; prev >= 0; prev--) {
      const at = working.findIndex(other => other.wIdx === prev)
      if (at !== -1) { anchor = at; break }
    }
    if (anchor !== -1) {
      working.splice(anchor + 1, 0, item)
    } else {
      let before = -1
      for (let next = wIdx + 1; next < entries.length; next++) {
        const at = working.findIndex(other => other.wIdx === next)
        if (at !== -1) { before = at; break }
      }
      if (before !== -1) working.splice(before, 0, item)
      else working.push(item)
    }
    placed.add(wIdx)
  })

  const trained = working.filter(item => item.wIdx !== null).toSorted((a, b) => a.wIdx - b.wIdx)
  let slot = 0
  const ex = working.map(item => item.wIdx === null ? item.row : trained[slot++].row)
  for (const row of ex) {
    if (typeof row.rowId !== 'string' || !row.rowId) row.rowId = uid()
  }
  cleanupSg(ex)
  routine.ex = ex
  return true
}
