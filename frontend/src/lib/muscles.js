
import { smOf, mgOf, isCardio } from './exercises.js'
import { exerciseFor } from './catalogue.js'
import { t } from './i18n.js'
import { DELT_HEADS, isPlainShoulders, muscleKey } from './muscle-spelling.js'

/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').MuscleSnapshot} MuscleSnapshot */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {CustomExercise | Entry | MuscleSnapshot | Target} MuscleSource */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

export const MUSCLES = [
  'trapezius', 'front-delts', 'side-delts', 'rear-delts', 'chest', 'upper-back', 'lats', 'serratus',
  'biceps', 'triceps', 'forearm',
  'abs', 'obliques', 'lower-back',
  'gluteal', 'quadriceps', 'hamstring', 'adductors', 'hip-flexors',
  'calves', 'tibialis',
]

/** Filter chip that matches any shoulder head. Not a muscle: nothing is credited to it. */
export const SHOULDERS = 'shoulders'

/**
 * Expands a plain Shoulders (the filter chip, or a spelling naming no head) into the three heads.
 * @param {unknown} value - Muscle spelling or filter.
 * @returns {string[]|null} The heads, or null when the value is not plain Shoulders.
 */
const shoulderHeadsOf = value => isPlainShoulders(value) ? DELT_HEADS : null


/** @param {boolean} asPrimary @returns {Array<[string, number]>} */
const plainShouldersWeights = asPrimary => asPrimary
  ? [['front-delts', 1], ['side-delts', 0.4], ['rear-delts', 0.4]]
  : [['front-delts', 0.4]]

export const INERT = ['head', 'hair', 'neck', 'hands', 'feet', 'knees', 'ankles']

/** @type {Record<string, string>} */
const MUSCLE_NAME = {
  trapezius: 'Traps', shoulders: 'Shoulders',
  'front-delts': 'Front delts', 'side-delts': 'Side delts', 'rear-delts': 'Rear delts', chest: 'Chest', 'upper-back': 'Upper back',
  lats: 'Lats', serratus: 'Serratus', biceps: 'Biceps', triceps: 'Triceps', forearm: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', 'lower-back': 'Lower back', gluteal: 'Glutes',
  quadriceps: 'Quads', hamstring: 'Hamstrings', adductors: 'Adductors',
  'hip-flexors': 'Hip flexors', calves: 'Calves', tibialis: 'Shins',
  cardio: 'Cardio',
}

/**
 * The one reading of a muscle's display name; views and training logic never index the table.
 * @param {string | null | undefined} slug - Muscle slug.
 * @returns {string} The name, the slug itself when it has none, '' when there is no slug.
 */
export const muscleName = slug => (slug ? t(MUSCLE_NAME[slug] || slug) : '')

/** Muscles a lifter can pick for a custom exercise: the 21 plus cardio. */
export const PICKABLE_MUSCLES = [...MUSCLES, 'cardio']

/** Library and picker filter chips: the 21 plus cardio, with a Shoulders chip before the heads. */
export const FILTER_MUSCLES = [...MUSCLES.slice(0, 1), SHOULDERS, ...MUSCLES.slice(1), 'cardio']

/** @type {Record<string, string>} */
const MUSCLE_TO_BODYPART = {
  trapezius: 'neck',
  'front-delts': 'shoulders',
  'side-delts': 'shoulders',
  'rear-delts': 'shoulders',
  chest: 'chest',
  'upper-back': 'back',
  lats: 'back',
  serratus: 'chest',
  biceps: 'upper arms',
  triceps: 'upper arms',
  forearm: 'lower arms',
  abs: 'waist',
  obliques: 'waist',
  'lower-back': 'back',
  gluteal: 'upper legs',
  quadriceps: 'upper legs',
  hamstring: 'upper legs',
  adductors: 'upper legs',
  'hip-flexors': 'upper legs',
  calves: 'lower legs',
  tibialis: 'lower legs',
  cardio: 'cardio',
}

/** @type {Record<string, string | null>} */
const ALIAS = {
  abs: 'abs', pectorals: 'chest', biceps: 'biceps', glutes: 'gluteal', delts: 'front-delts',
  triceps: 'triceps', 'upper back': 'upper-back', lats: 'lats', calves: 'calves',
  quads: 'quadriceps', forearms: 'forearm', hamstrings: 'hamstring', spine: 'lower-back',
  traps: 'trapezius', adductors: 'adductors', 'serratus anterior': 'serratus',
  abductors: 'gluteal', 'levator scapulae': 'trapezius', 'cardiovascular system': null,
  shoulders: 'front-delts', deltoids: 'front-delts', 'rear deltoids': 'rear-delts',
  'front delts': 'front-delts', 'side delts': 'side-delts', 'rear delts': 'rear-delts',
  'front deltoids': 'front-delts', 'side deltoids': 'side-delts', 'lateral deltoids': 'side-delts',
  'rotator cuff': 'rear-delts', quadriceps: 'quadriceps', core: 'abs', abdominals: 'abs',
  'lower abs': 'abs', chest: 'chest', 'upper chest': 'chest', 'hip flexors': 'hip-flexors',
  obliques: 'obliques', 'lower back': 'lower-back', rhomboids: 'upper-back',
  trapezius: 'trapezius', back: 'upper-back', 'latissimus dorsi': 'lats', latissimus: 'lats',
  brachialis: 'biceps', soleus: 'calves', shins: 'tibialis', wrists: 'forearm',
  'wrist flexors': 'forearm', 'wrist extensors': 'forearm', 'grip muscles': 'forearm',
  groin: 'adductors', 'inner thighs': 'adductors',
  ankles: null, feet: null, hands: null, 'ankle stabilizers': null,
  sternocleidomastoid: null,
}
const SECONDARY = 0.4

/**
 * The Body part fallback: the part's main muscle is the Primary (1) and its others are
 * Secondaries (0.4), the one attribution every reading uses (ADR 0040). Key order names the
 * main muscle.
 * @type {Record<string, Record<string, number>>}
 */
const BY_BODYPART = {
  chest: { chest: 1 },
  back: { lats: 1, 'upper-back': SECONDARY, 'lower-back': SECONDARY },
  shoulders: { 'front-delts': 1, 'side-delts': SECONDARY, 'rear-delts': SECONDARY },
  'upper arms': { biceps: 1, triceps: SECONDARY },
  'lower arms': { forearm: 1 },
  waist: { abs: 1, obliques: SECONDARY },
  'upper legs': { quadriceps: 1, hamstring: SECONDARY, gluteal: SECONDARY },
  'lower legs': { calves: 1, tibialis: SECONDARY },
  neck: { trapezius: 1 },
  cardio: {},
}

/** @param {unknown} value @returns {string[]} */
const arrayOf = value => Array.isArray(value) ? value : value == null || value === '' ? [] : [String(value)]

/** @param {unknown} ex @returns {boolean} */
const hasDirectMuscleMeta = ex => !!ex && typeof ex === 'object' && (
  ['muscleGroups', 'muscles', 'targetMuscles'].some(key => Object.prototype.hasOwnProperty.call(ex, key))
  || [/** @type {CustomExercise} */ (ex).tg, /** @type {CustomExercise} */ (ex).mg, ...arrayOf(/** @type {CustomExercise} */ (ex).sm)].some(value => value != null && value !== '')
)

/** @param {MuscleSource | null | undefined} ex @returns {MuscleSource | null | undefined} */
function metadataOf(ex) {
  if (!ex || typeof ex !== 'object') return ex
  return !hasDirectMuscleMeta(ex) && 'muscleSnapshot' in ex && ex.muscleSnapshot && typeof ex.muscleSnapshot === 'object' && !Array.isArray(ex.muscleSnapshot)
    ? ex.muscleSnapshot
    : ex
}

/** @param {unknown} ex @returns {boolean} */
const hasOwnMuscleMeta = ex =>
  hasDirectMuscleMeta(ex) || (!!ex && typeof ex === 'object' && 'muscleWeights' in ex && !!ex.muscleWeights
    && typeof ex.muscleWeights === 'object' && !Array.isArray(ex.muscleWeights)
    && Object.keys(ex.muscleWeights).length > 0)

/**
 * Muscle weights for an Entry, exercise, or muscle snapshot.
 * @param {MuscleSource | null | undefined} entry
 * @param {Catalogue} catalogue - Where an Entry without its own muscles finds its exercise.
 * @returns {Record<string, number>}
 */
export function muscleWeightsOf(entry, catalogue) {
  return musclesOf(muscleSourceOf(entry, catalogue))
}

/**
 * What an Entry's muscles are read from: the Entry when it carries its own, else its exercise
 * (see `exerciseFor`).
 * @param {MuscleSource | null | undefined} entry
 * @param {Catalogue} catalogue
 * @returns {MuscleSource | null}
 */
function muscleSourceOf(entry, catalogue) {
  const source = entry && typeof entry === 'object' ? entry : null
  if (!source) return null
  return hasOwnMuscleMeta(source) ? source : exerciseFor(source, catalogue)
}

/** @param {unknown} ex @returns {string[] | null} */
function explicitGroupsOf(ex) {
  if (!ex || typeof ex !== 'object') return null
  if (Object.prototype.hasOwnProperty.call(ex, 'muscleGroups')) {
    const groups = arrayOf(/** @type {CustomExercise} */ (ex).muscleGroups)
    return groups.length ? groups : null
  }
  if (Object.prototype.hasOwnProperty.call(ex, 'muscles')) {
    const groups = arrayOf(/** @type {CustomExercise} */ (ex).muscles)
    return groups.length ? groups : null
  }
  if (Object.prototype.hasOwnProperty.call(ex, 'targetMuscles')) {
    const groups = arrayOf(/** @type {CustomExercise} */ (ex).targetMuscles)
    return groups.length ? groups : null
  }
  return null
}

/** @param {MuscleSource | null | undefined} ex @returns {boolean} */
function hasExplicitMuscleMetadata(ex) {
  const source = metadataOf(ex)
  if (!source || typeof source !== 'object') return false
  const groups = explicitGroupsOf(source)
  if (groups && groups.some(value => canonicalMuscle(value))) return true
  const s = /** @type {CustomExercise} */ (source)
  return [s.tg, s.mg, ...arrayOf(s.sm)].some(value => canonicalMuscle(value))
}

/**
 * Resolves any muscle spelling onto the slug the body map draws.
 * @param {string | null | undefined} value - Muscle name, alias, slug, or cardio; blank or undrawable yields null.
 * @returns {string|null} Canonical slug such as `quadriceps`, `cardio` for the cardiovascular system, or null when unknown.
 */
export function canonicalMuscle(value) {
  const name = muscleKey(value)
  if (name === 'cardio' || name === 'cardiovascular system') return 'cardio'
  if (MUSCLES.includes(name)) return name
  return ALIAS[name] || null
}

/** @param {string | null | undefined} value @returns {string | null} */
export function resolveMuscleSlug(value) {
  if (shoulderHeadsOf(value)) return SHOULDERS
  return canonicalMuscle(value) || muscleKey(value) || null
}

/** @param {string | null | undefined} muscle @returns {string} */
export function bodypartForMuscle(muscle) {
  const slug = resolveMuscleSlug(muscle)
  return (slug && MUSCLE_TO_BODYPART[slug]) || (slug && BY_BODYPART[slug] ? slug : 'chest')
}

/** @param {MuscleSource | null | undefined} exercise @returns {CustomExercise | null} */
function resolveMuscleSource(exercise) {
  if (!exercise || typeof exercise !== 'object') return null
  const source = metadataOf(exercise)
  return source && typeof source === 'object' ? /** @type {CustomExercise} */ (source) : null
}

/** @param {MuscleSource | null | undefined} exercise - An exercise or muscle snapshot; an Entry's muscles are read with `muscleWeightsOf`. @returns {string | null} */
export function primaryMuscleOf(exercise) {
  const s = resolveMuscleSource(exercise)
  if (!s) return null
  if (isCardio(s)) return 'cardio'
  const explicit = explicitGroupsOf(s)
  if (explicit && explicit.length > 0) {
    const first = canonicalMuscle(explicit[0])
    if (first) return first
  }
  if (s.tg) {
    const slug = canonicalMuscle(s.tg)
    if (slug) return slug
  }
  const bpMuscles = Object.keys((s.bodyPart && BY_BODYPART[s.bodyPart]) || {})
  return bpMuscles[0] || null
}

/** @param {MuscleSource | null | undefined} exercise @returns {string} */
export function primaryMuscleName(exercise) {
  const primary = primaryMuscleOf(exercise)
  if (primary && Object.hasOwn(MUSCLE_NAME, primary)) return muscleName(primary)
  const c = exercise && typeof exercise === 'object' ? /** @type {CustomExercise} */ (exercise) : null
  return (c && (c.tg || c.bodyPart)) || ''
}

/** @param {MuscleSource | null | undefined} exercise - An exercise or muscle snapshot; an Entry's muscles are read with `muscleWeightsOf`. @returns {string[]} */
export function secondaryMusclesOf(exercise) {
  const s = resolveMuscleSource(exercise)
  if (!s || isCardio(s)) return []
  const primary = primaryMuscleOf(s)
  const explicit = explicitGroupsOf(s)
  /** @type {string[]} */
  const out = []
  /** @param {string | undefined} val */
  const add = val => {
    const slug = canonicalMuscle(val)
    if (slug && slug !== 'cardio' && slug !== primary && !out.includes(slug)) {
      out.push(slug)
    }
  }
  if (explicit) {
    shoulderHeadsOf(explicit[0])?.forEach(add)
    explicit.slice(1).forEach(add)
    return out
  }
  const rawSm = smOf(s)
  const hasSm = Array.isArray(s.sm) ? s.sm.length > 0 : s.sm != null
  const hasMg = s.mg != null
  if (s.tg || hasSm || hasMg || rawSm.length > 0) {
    shoulderHeadsOf(s.tg)?.forEach(add)
    const mg = mgOf(s)
    if (mg) add(mg)
    rawSm.forEach(add)
    return out
  }
  if (!s.tg && s.bodyPart && BY_BODYPART[s.bodyPart]) {
    Object.keys(BY_BODYPART[s.bodyPart]).forEach(add)
  }
  return out
}

/** @param {CustomExercise | null | undefined} ex @param {string | null | undefined} filter @returns {boolean} */
export function matchesMuscleFilter(ex, filter) {
  if (!filter) return true
  const heads = shoulderHeadsOf(filter)
  if (heads) return heads.some(head => matchesMuscleFilter(ex, head))
  const target = resolveMuscleSlug(filter)
  if (!target) return true
  if (!ex) return false
  if (target === 'cardio') {
    return ex.bodyPart === 'cardio' || primaryMuscleOf(ex) === 'cardio'
  }
  const primary = primaryMuscleOf(ex)
  if (primary === target) return true
  const secondaries = secondaryMusclesOf(ex)
  if (secondaries.includes(target)) return true
  return false
}

/** @param {CustomExercise | null | undefined} ex @param {string | null | undefined} filter @returns {boolean} */
export function isSecondaryMuscleMatch(ex, filter) {
  if (!filter || filter === 'cardio' || filter === 'favorites') return false
  const heads = shoulderHeadsOf(filter)
  if (heads) {
    const p = primaryMuscleOf(ex)
    return !(p && heads.includes(p)) && heads.some(head => isSecondaryMuscleMatch(ex, head))
  }
  const target = resolveMuscleSlug(filter)
  if (!target || target === 'cardio') return false
  const primary = primaryMuscleOf(ex)
  if (primary === target) return false
  return secondaryMusclesOf(ex).includes(target)
}

/** @param {MuscleSource | null | undefined} ex @returns {string[]} */
function muscleGroupsOf(ex) {
  const sourceEx = metadataOf(ex)
  const s = sourceEx && typeof sourceEx === 'object' ? /** @type {CustomExercise} */ (sourceEx) : null
  const explicit = explicitGroupsOf(s)
  const source = explicit || [s?.tg, mgOf(s), ...arrayOf(smOf(s))]
  /** @type {string[]} */
  const out = []
  source.forEach(value => {
    const slug = canonicalMuscle(value)
    if (slug && MUSCLES.includes(slug) && !out.includes(slug)) out.push(slug)
  })
  if (!out.length && explicit == null) Object.keys((s?.bodyPart && BY_BODYPART[s.bodyPart]) || {}).forEach(slug => { if (!out.includes(slug)) out.push(slug) })
  return out
}

/** @param {MuscleSource} ex @returns {Record<string, number> | null} */
function readMuscleSnapshot(ex) {
  if (!('muscleWeights' in ex) || !ex.muscleWeights || typeof ex.muscleWeights !== 'object' || Array.isArray(ex.muscleWeights)) return null
  /** @type {Record<string, number>} */
  const snapshot = {}
  /** @param {string} slug @param {number} weight */
  const credit = (slug, weight) => { snapshot[slug] = Math.max(snapshot[slug] || 0, weight) }
  Object.entries(ex.muscleWeights).forEach(([key, value]) => {
    const weight = Number(value)
    if (!Number.isFinite(weight) || weight <= 0) return
    if (isPlainShoulders(key)) plainShouldersWeights(weight >= 1).forEach(([slug, w]) => credit(slug, w))
    else if (MUSCLES.includes(key)) credit(key, weight)
  })
  if (!Object.keys(snapshot).length) return null
  const isStaleBackSnapshot =
    !('lats' in snapshot) &&
    'bodyPart' in ex && ex.bodyPart === 'back' &&
    !explicitGroupsOf(ex) &&
    !hasExplicitMuscleMetadata(ex)
  return isStaleBackSnapshot ? null : snapshot
}

/** @param {MuscleSource | null | undefined} ex - An exercise or muscle snapshot; an Entry's muscles are read with `muscleWeightsOf`. @returns {Record<string, number>} */
export function musclesOf(ex) {
  if (!ex) return {}
  const sourceEx = hasOwnMuscleMeta(ex) ? ex : metadataOf(ex)
  if (sourceEx && sourceEx !== ex) return musclesOf(sourceEx)
  const snapshot = readMuscleSnapshot(ex)
  if (snapshot) return snapshot
  const c = /** @type {CustomExercise} */ (ex)
  /** @type {Record<string, number>} */
  const out = {}
  /** @param {string | undefined} name @param {number} w */
  const add = (name, w) => {
    const slug = canonicalMuscle(name)
    if (slug && MUSCLES.includes(slug)) out[slug] = Math.max(out[slug] || 0, w)
  }
  /** @param {string | undefined} name */
  const addPrimary = name => isPlainShoulders(name)
    ? plainShouldersWeights(true).forEach(([slug, w]) => add(slug, w))
    : add(name, 1)
  const explicit = explicitGroupsOf(c)
  if (explicit) explicit.forEach((m, i) => i === 0 ? addPrimary(m) : add(m, SECONDARY))
  else {
    addPrimary(c.tg)
    add(mgOf(c), SECONDARY)
    arrayOf(smOf(c)).forEach(m => add(m, SECONDARY))
  }
  if (!Object.keys(out).length) Object.assign(out, (c.bodyPart && BY_BODYPART[c.bodyPart]) || {})
  return out
}

/** @param {MuscleSource | null | undefined} ex @returns {MuscleSnapshot & { muscleGroups?: string[] }} */
export function exerciseMuscleSnapshot(ex) {
  if (!ex || typeof ex !== 'object') return {}
  /** @type {MuscleSnapshot & { muscleGroups?: string[] }} */
  const out = {}
  if ('name' in ex && ex.name != null) out.name = ex.name
  if ('bodyPart' in ex && ex.bodyPart != null) out.bodyPart = ex.bodyPart
  const weights = musclesOf(ex)
  if (Object.keys(weights).length) out.muscleWeights = { ...weights }
  if (hasExplicitMuscleMetadata(ex)) out.muscleGroups = [...muscleGroupsOf(ex)]
  return out
}
