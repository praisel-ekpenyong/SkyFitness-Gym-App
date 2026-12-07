import { doneWorkSets, hasWorkSet } from './set-row.js'
import { exerciseFor } from './catalogue.js'
import { workoutTimestamp } from './dates.js'
import { round1 } from './units.js'
import {
  MUSCLES,
  MUSCLE_NAME,
  canonicalMuscle,
  muscleWeightsOf,
  musclesOf,
  primaryMuscleOf,
  secondaryMusclesOf,
} from './muscles.js'

/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').MuscleSnapshot} MuscleSnapshot */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {CustomExercise | Entry | MuscleSnapshot | Target} MuscleSource */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/** @param {Array<{ id?: string, ex?: MuscleSource, sets?: number }>} items @param {Catalogue} catalogue @returns {Record<string, number>} */
export function loadOf(items, catalogue) {
  /** @type {Record<string, number>} */
  const load = {}
  items.forEach(item => {
    const { sets } = item || {}
    if (!sets) return
    const m = muscleWeightsOf(item.ex || /** @type {MuscleSource} */ (item), catalogue)
    for (const slug in m) load[slug] = (load[slug] || 0) + m[slug] * sets
  })
  return load
}

/**
 * @param {Workout[] | null | undefined} workouts
 * @param {Catalogue} catalogue
 * @param {(set: SetRow) => boolean} [pick]
 * @returns {Record<string, number>}
 */
export const loadOfWorkouts = (workouts, catalogue, pick) =>
  loadOf((workouts || []).flatMap(w =>
    (w.entries || []).map(e => ({ id: e.id, ex: e, sets: doneWorkSets(e).filter(s => !pick || pick(s)).length }))), catalogue)

/** @param {Routine | null | undefined} routine @param {Catalogue} catalogue @returns {Record<string, number>} */
export const loadOfRoutine = (routine, catalogue) =>
  loadOf((routine?.ex || []).map(c => ({ id: c.id, ex: c, sets: c.sets || 1 })), catalogue)

/** @param {ActiveWorkout | null | undefined} active @param {Catalogue} catalogue @returns {Record<string, number>} */
export const loadOfActive = (active, catalogue) =>
  loadOf((active?.entries || []).map(e => ({ id: e.id, ex: e, sets: doneWorkSets(e).length })), catalogue)

/** @param {Workout[] | null | undefined} workouts @param {Catalogue} catalogue @returns {Record<string, number>} */
export function lastTrainedByMuscle(workouts, catalogue) {
  /** @type {Record<string, number>} */
  const latest = {}
  for (const workout of workouts || []) {
    const timestamp = workoutTimestamp(workout)
    if (!Number.isFinite(timestamp)) continue
    for (const entry of workout.entries || []) {
      if (!hasWorkSet(entry)) continue
      for (const slug of Object.keys(muscleWeightsOf(entry, catalogue))) {
        if (latest[slug] == null || timestamp > latest[slug]) latest[slug] = timestamp
      }
    }
  }
  return latest
}

/**
 * @param {Record<string, number>} load
 * @param {Array<{ at: number, level: number, exclusive?: boolean }>} [thresholds]
 * @returns {Record<string, number>}
 */
export function levelsOf(load, thresholds) {
  if (thresholds) {
    /** @type {Record<string, number>} */
    const lv = {}
    MUSCLES.forEach(m => {
      const value = Number(load[m] || 0)
      let level = 0
      for (const rule of thresholds) {
        const matches = rule.exclusive ? value > rule.at : value >= rule.at
        if (matches) level = Math.max(0, Math.min(4, rule.level))
      }
      lv[m] = level
    })
    return lv
  }

  const max = Math.max(0, ...MUSCLES.map(m => load[m] || 0))
  /** @type {Record<string, number>} */
  const lv = {}
  MUSCLES.forEach(m => {
    const v = load[m] || 0
    lv[m] = !v ? 0 : max <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(v / max * 4)))
  })
  return lv
}

/** @param {Record<string, number>} load @returns {{ worked: string[], missed: string[] }} */
export function rankOf(load) {
  const worked = MUSCLES.filter(m => (load[m] || 0) > 0).toSorted((a, b) => load[b] - load[a])
  const missed = MUSCLES.filter(m => !(load[m] > 0))
  return { worked, missed }
}

/** @param {MuscleSource} ex @returns {boolean} */
function hasOwnMuscleMeta(ex) {
  if (['muscleGroups', 'muscles', 'targetMuscles'].some(key => Object.prototype.hasOwnProperty.call(ex, key))) return true
  const c = /** @type {CustomExercise} */ (ex)
  if (c.tg != null && c.tg !== '') return true
  if (c.mg != null && c.mg !== '') return true
  if (Array.isArray(c.sm) ? c.sm.some(v => v != null && v !== '') : c.sm != null && c.sm !== '') return true
  return 'muscleWeights' in ex && !!ex.muscleWeights && typeof ex.muscleWeights === 'object'
    && !Array.isArray(ex.muscleWeights) && Object.keys(ex.muscleWeights).length > 0
}

/**
 * @typedef {{ slug: string, primarySets: number, secondarySets: number, compoundSets: number, exercises: string[] }} MuscleDistAcc
 */

/**
 * @param {Record<string, MuscleDistAcc>} map
 * @param {string} slug
 * @param {number} count
 * @param {string} exName
 * @param {boolean} [isSecondary=false]
 */
function addMuscleSets(map, slug, count, exName, isSecondary = false) {
  const canonical = canonicalMuscle(slug)
  if (!canonical || canonical === 'cardio') return
  if (!map[canonical]) {
    map[canonical] = { slug: canonical, primarySets: 0, secondarySets: 0, compoundSets: 0, exercises: [] }
  }
  const acc = map[canonical]
  if (isSecondary) {
    acc.secondarySets += count
    acc.compoundSets += count
  } else {
    acc.primarySets += count
  }
  if (exName && !acc.exercises.includes(exName)) acc.exercises.push(exName)
}

/**
 * @param {Record<string, MuscleDistAcc>} map
 * @param {Entry} entry
 * @param {number} count
 * @param {Catalogue} catalogue
 */
function accumulateEntryMuscles(map, entry, count, catalogue) {
  const exName = catalogue.name(entry)
  const source = hasOwnMuscleMeta(entry) ? entry : exerciseFor(entry, catalogue)
  const primary = primaryMuscleOf(source)

  if (primary && primary !== 'cardio') {
    addMuscleSets(map, primary, count, exName)
    for (const sec of secondaryMusclesOf(source)) {
      if (sec && sec !== 'cardio' && sec !== primary) addMuscleSets(map, sec, count, exName, true)
    }
    return
  }

  const weightEntries = Object.entries(musclesOf(source)).filter(([slug, w]) => w > 0 && slug !== 'cardio')
  if (!weightEntries.length) return
  const hasPrimaryWeight = weightEntries.some(([, w]) => w >= 1)
  for (const [slug, weight] of weightEntries) {
    if (hasPrimaryWeight) addMuscleSets(map, slug, count, exName, weight < 1)
    else addMuscleSets(map, slug, count * weight, exName)
  }
}

/**
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @param {Catalogue} catalogue - Names the exercises.
 * @returns {Array<{ slug: string, name: string, effectiveSets: number, primarySets: number, secondarySets: number, assistSets: number, compoundSets: number, exercises: string[] }>}
 */
export function sessionMuscleDistribution(workout, catalogue) {
  if (!workout || !Array.isArray(workout.entries)) return []

  /** @type {Record<string, MuscleDistAcc>} */
  const map = {}
  let totalWorkSets = 0

  for (const entry of workout.entries) {
    if (!entry || typeof entry !== 'object') continue
    const count = doneWorkSets(entry).length
    if (count === 0) continue
    totalWorkSets += count
    accumulateEntryMuscles(map, entry, count, catalogue)
  }

  if (totalWorkSets === 0) return []

  const result = []
  for (const slug of Object.keys(map)) {
    const item = map[slug]
    const primarySets = round1(item.primarySets)
    const secondarySets = item.secondarySets
    const assistSets = round1(secondarySets * 0.4)
    const effectiveSets = round1(primarySets + assistSets)

    if (effectiveSets <= 0 && primarySets <= 0 && secondarySets <= 0) continue

    result.push({
      slug,
      name: MUSCLE_NAME[slug] || slug,
      effectiveSets,
      primarySets,
      secondarySets,
      assistSets,
      compoundSets: item.compoundSets,
      exercises: item.exercises,
    })
  }

  return result.toSorted((a, b) => {
    if (b.effectiveSets !== a.effectiveSets) return b.effectiveSets - a.effectiveSets
    if (b.primarySets !== a.primarySets) return b.primarySets - a.primarySets
    return String(a.name).localeCompare(String(b.name)) || String(a.slug).localeCompare(String(b.slug))
  })
}
