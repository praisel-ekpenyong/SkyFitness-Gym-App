import { smOf, mgOf, isCardio } from './exercises.ts'
import { exerciseFor } from './catalogue.ts'
import { t } from './i18n.ts'
import { DELT_HEADS, isPlainShoulders, muscleKey } from './muscle-spelling.ts'
import type { CustomExercise, Entry, MuscleSnapshot, Target } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export type MuscleSource = CustomExercise | Entry | MuscleSnapshot | Target

export const MUSCLES = [
  'trapezius', 'front-delts', 'side-delts', 'rear-delts', 'chest', 'upper-back', 'lats', 'serratus',
  'biceps', 'triceps', 'forearm',
  'abs', 'obliques', 'lower-back',
  'gluteal', 'quadriceps', 'hamstring', 'adductors', 'hip-flexors',
  'calves', 'tibialis',
]

export const SHOULDERS = 'shoulders'

const shoulderHeadsOf = (value: unknown): string[]|null => isPlainShoulders(value) ? DELT_HEADS : null

const plainShouldersWeights = (asPrimary: boolean): Array<[string, number]> => asPrimary
  ? [['front-delts', 1], ['side-delts', 0.4], ['rear-delts', 0.4]]
  : [['front-delts', 0.4]]

export const INERT = ['head', 'hair', 'neck', 'hands', 'feet', 'knees', 'ankles']

const MUSCLE_NAME: Record<string, string> = {
  trapezius: 'Traps', shoulders: 'Shoulders',
  'front-delts': 'Front delts', 'side-delts': 'Side delts', 'rear-delts': 'Rear delts', chest: 'Chest', 'upper-back': 'Upper back',
  lats: 'Lats', serratus: 'Serratus', biceps: 'Biceps', triceps: 'Triceps', forearm: 'Forearms',
  abs: 'Abs', obliques: 'Obliques', 'lower-back': 'Lower back', gluteal: 'Glutes',
  quadriceps: 'Quads', hamstring: 'Hamstrings', adductors: 'Adductors',
  'hip-flexors': 'Hip flexors', calves: 'Calves', tibialis: 'Shins',
  cardio: 'Cardio',
}

export const muscleName = (slug: string | null | undefined): string => (slug ? t(MUSCLE_NAME[slug] || slug) : '')

export const PICKABLE_MUSCLES = [...MUSCLES, 'cardio']

export const FILTER_MUSCLES = [...MUSCLES.slice(0, 1), SHOULDERS, ...MUSCLES.slice(1), 'cardio']

const MUSCLE_TO_BODYPART: Record<string, string> = {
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

const ALIAS: Record<string, string | null> = {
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

const BY_BODYPART: Record<string, Record<string, number>> = {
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

const arrayOf = (value: unknown): string[] => Array.isArray(value) ? value : value == null || value === '' ? [] : [String(value)]

const hasDirectMuscleMeta = (ex: unknown): boolean => !!ex && typeof ex === 'object' && (
  ['muscleGroups', 'muscles', 'targetMuscles'].some(key => Object.prototype.hasOwnProperty.call(ex, key))
  || [(ex as CustomExercise).tg, (ex as CustomExercise).mg, ...arrayOf((ex as CustomExercise).sm)].some(value => value != null && value !== '')
)

function metadataOf(ex: MuscleSource | null | undefined): MuscleSource | null | undefined {
  if (!ex || typeof ex !== 'object') return ex
  return !hasDirectMuscleMeta(ex) && 'muscleSnapshot' in ex && ex.muscleSnapshot && typeof ex.muscleSnapshot === 'object' && !Array.isArray(ex.muscleSnapshot)
    ? ex.muscleSnapshot
    : ex
}

const hasOwnMuscleMeta = (ex: unknown): boolean =>
  hasDirectMuscleMeta(ex) || (!!ex && typeof ex === 'object' && 'muscleWeights' in ex && !!ex.muscleWeights
    && typeof ex.muscleWeights === 'object' && !Array.isArray(ex.muscleWeights)
    && Object.keys(ex.muscleWeights).length > 0)

export function muscleWeightsOf(entry: MuscleSource | null | undefined, catalogue: Catalogue): Record<string, number> {
  return musclesOf(muscleSourceOf(entry, catalogue))
}

function muscleSourceOf(entry: MuscleSource | null | undefined, catalogue: Catalogue): MuscleSource | null {
  const source = entry && typeof entry === 'object' ? entry : null
  if (!source) return null
  return hasOwnMuscleMeta(source) ? source : exerciseFor(source, catalogue)
}

function explicitGroupsOf(ex: unknown): string[] | null {
  if (!ex || typeof ex !== 'object') return null
  if (Object.prototype.hasOwnProperty.call(ex, 'muscleGroups')) {
    const groups = arrayOf((ex as CustomExercise).muscleGroups)
    return groups.length ? groups : null
  }
  if (Object.prototype.hasOwnProperty.call(ex, 'muscles')) {
    const groups = arrayOf((ex as CustomExercise).muscles)
    return groups.length ? groups : null
  }
  if (Object.prototype.hasOwnProperty.call(ex, 'targetMuscles')) {
    const groups = arrayOf((ex as CustomExercise).targetMuscles)
    return groups.length ? groups : null
  }
  return null
}

function hasExplicitMuscleMetadata(ex: MuscleSource | null | undefined): boolean {
  const s = metadataOf(ex) as CustomExercise
  const groups = explicitGroupsOf(s)
  if (groups && groups.some(value => canonicalMuscle(value))) return true
  return [s.tg, s.mg, ...arrayOf(s.sm)].some(value => canonicalMuscle(value))
}

export function canonicalMuscle(value: string | null | undefined): string | null {
  const name = muscleKey(value)
  if (name === 'cardio' || name === 'cardiovascular system') return 'cardio'
  if (MUSCLES.includes(name)) return name
  return ALIAS[name] || null
}

export function resolveMuscleSlug(value: string | null | undefined): string | null {
  if (shoulderHeadsOf(value)) return SHOULDERS
  return canonicalMuscle(value) || muscleKey(value) || null
}

export function bodypartForMuscle(muscle: string | null | undefined): string {
  const slug = resolveMuscleSlug(muscle)
  return (slug && MUSCLE_TO_BODYPART[slug]) || (slug && BY_BODYPART[slug] ? slug : 'chest')
}

function resolveMuscleSource(exercise: MuscleSource | null | undefined): CustomExercise | null {
  if (!exercise || typeof exercise !== 'object') return null
  return metadataOf(exercise) as CustomExercise
}

export function primaryMuscleOf(exercise: MuscleSource | null | undefined): string | null {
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

export function primaryMuscleName(exercise: MuscleSource | null | undefined): string {
  const primary = primaryMuscleOf(exercise)
  if (primary && Object.hasOwn(MUSCLE_NAME, primary)) return muscleName(primary)
  const c = exercise && typeof exercise === 'object' ? (exercise as CustomExercise) : null
  return (c && (c.tg || c.bodyPart)) || ''
}

export function secondaryMusclesOf(exercise: MuscleSource | null | undefined): string[] {
  const s = resolveMuscleSource(exercise)
  if (!s || isCardio(s)) return []
  const primary = primaryMuscleOf(s)
  const explicit = explicitGroupsOf(s)
  const out: string[] = []
  const add = (val: string | undefined) => {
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

export function matchesMuscleFilter(ex: CustomExercise | null | undefined, filter: string | null | undefined): boolean {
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

export function isSecondaryMuscleMatch(ex: CustomExercise | null | undefined, filter: string | null | undefined): boolean {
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

function muscleGroupsOf(ex: MuscleSource | null | undefined): string[] {
  const sourceEx = metadataOf(ex)
  const s = sourceEx && typeof sourceEx === 'object' ? (sourceEx as CustomExercise) : null
  const explicit = explicitGroupsOf(s)
  const source = explicit || [s?.tg, mgOf(s), ...arrayOf(smOf(s))]
  const out: string[] = []
  source.forEach(value => {
    const slug = canonicalMuscle(value)
    if (slug && MUSCLES.includes(slug) && !out.includes(slug)) out.push(slug)
  })
  if (!out.length && explicit == null) Object.keys((s?.bodyPart && BY_BODYPART[s.bodyPart]) || {}).forEach(slug => { if (!out.includes(slug)) out.push(slug) })
  return out
}

function readMuscleSnapshot(ex: MuscleSource): Record<string, number> | null {
  if (!('muscleWeights' in ex) || !ex.muscleWeights || typeof ex.muscleWeights !== 'object' || Array.isArray(ex.muscleWeights)) return null
  const snapshot: Record<string, number> = {}
  const credit = (slug: string, weight: number) => { snapshot[slug] = Math.max(snapshot[slug] || 0, weight) }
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

export function musclesOf(ex: MuscleSource | null | undefined): Record<string, number> {
  if (!ex) return {}
  const sourceEx = hasOwnMuscleMeta(ex) ? ex : metadataOf(ex)
  if (sourceEx && sourceEx !== ex) return musclesOf(sourceEx)
  const snapshot = readMuscleSnapshot(ex)
  if (snapshot) return snapshot
  const c = ex as CustomExercise
  const out: Record<string, number> = {}
  const add = (name: string | undefined, w: number) => {
    const slug = canonicalMuscle(name)
    if (slug && MUSCLES.includes(slug)) out[slug] = Math.max(out[slug] || 0, w)
  }
  const addPrimary = (name: string | undefined) => isPlainShoulders(name)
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

export function exerciseMuscleSnapshot(ex: MuscleSource | null | undefined): MuscleSnapshot & { muscleGroups?: string[] } {
  if (!ex || typeof ex !== 'object') return {}
  const out: MuscleSnapshot & { muscleGroups?: string[] } = {}
  if ('name' in ex && ex.name != null) out.name = ex.name
  if ('bodyPart' in ex && ex.bodyPart != null) out.bodyPart = ex.bodyPart
  const weights = musclesOf(ex)
  if (Object.keys(weights).length) out.muscleWeights = { ...weights }
  if (hasExplicitMuscleMetadata(ex)) out.muscleGroups = [...muscleGroupsOf(ex)]
  return out
}
