import { equipmentOf } from './exercises.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { commonPlace } from './common-lifts.ts'
import {
  canonicalMuscle,
  isSecondaryMuscleMatch,
  matchesMuscleFilter,
  primaryMuscleOf,
  resolveMuscleSlug,
} from './muscles.ts'
import {
  exerciseContext,
  matchesEveryWord,
  matchesExerciseSearch,
  secondaryMatchForQuery,
  nameIncludesToken,
  searchPhrase,
  squeezed,
  tokenizeSearchQuery,
  tokenMatchesExercise,
} from './exercise-search.ts'
import type { Profile, Workout, CustomExercise } from './types.ts'

const GROUP_PARTS = {
  Chest: ['chest'],
  Back: ['back'],
  Shoulders: ['shoulders'],
  Arms: ['upper arms', 'lower arms'],
  Legs: ['upper legs', 'lower legs'],
  Core: ['waist'],
  Cardio: ['cardio'],
  Neck: ['neck'],
}
export type BodyGroup = keyof typeof GROUP_PARTS

const isBodyGroup = (name: string): name is BodyGroup => name in GROUP_PARTS

export const BODY_GROUPS = Object.keys(GROUP_PARTS).filter(isBodyGroup)

export const inBodyGroup = (exercise: CustomExercise, group: BodyGroup) => GROUP_PARTS[group].includes(exercise.bodyPart)

function scoreExerciseMatch(exercise: CustomExercise, tokens: string[], rawQuery: string): number {
  const tokenList = [...new Set(tokens)]

  const ctx = exerciseContext(exercise)
  const titleLower = String(exercise.name || '').toLowerCase()

  let matchedTokenCount = 0
  let titleMatchCount = 0

  for (const token of tokenList) {
    const matchesTitle = nameIncludesToken(titleLower, token)

    if (tokenMatchesExercise(token, exercise, ctx)) {
      matchedTokenCount++
    }
    if (matchesTitle) {
      titleMatchCount++
    }
  }

  const normRaw = rawQuery.toLowerCase().replace(/[^\w\s]/g, ' ').trim().replace(/\s+/g, ' ')
  const normTitle = titleLower.replace(/[^\w\s]/g, ' ').replace(/\s+/g, ' ')
  const exactPhraseBonus = normTitle.includes(normRaw) || squeezed(titleLower).includes(searchPhrase(rawQuery)) ? 50 : 0

  return (matchedTokenCount * 100) + exactPhraseBonus + (titleMatchCount * 10)
}

type Scope = { kind: string, muscle?: string, group?: BodyGroup | null }

function inScope(scope: Scope, favoriteIds: Set<string>, usage: Record<string, number>) {
  const { kind, group } = scope
  const muscle = scope.muscle ? resolveMuscleSlug(scope.muscle) : null
  return (exercise: CustomExercise) =>
    (kind !== 'favorites' || favoriteIds.has(exercise.id)) &&
    (kind !== 'own' || !!exercise.custom) &&
    (!group || inBodyGroup(exercise, group)) &&
    (kind !== 'chosen' || !!usage[exercise.id]) &&
    (!muscle || matchesMuscleFilter(exercise, muscle))
}

type Test = (exercise: CustomExercise) => boolean

const mainlyTrains = (muscle: string): Test => exercise => matchesMuscleFilter(exercise, muscle) && !isSecondaryMuscleMatch(exercise, muscle)

function subjectOf(search: string): Test | null {
  const word = search.trim().toLowerCase()
  const group = BODY_GROUPS.find(name => [name, name.replace(/s$/, '')].some(spelling => spelling.toLowerCase() === word))
  if (group) return exercise => inBodyGroup(exercise, group)
  const name = [word, word + 's', word.replace(/f$/, 'ves')].find(canonicalMuscle)
  const muscle = name && resolveMuscleSlug(name)
  return muscle ? mainlyTrains(muscle) : null
}

function searched(pool: CustomExercise[], search: string, subject: Test | null): { matching: CustomExercise[], closest: boolean } {
  const exact = pool.filter(exercise => subject?.(exercise) || matchesEveryWord(exercise, search))
  if (exact.length) return { matching: exact, closest: false }
  const near = pool.filter(exercise => matchesExerciseSearch(exercise, search))
  return { matching: near, closest: near.length > 0 }
}

type Order = (a: CustomExercise, b: CustomExercise) => number

const firstWhere = (test: Test | null): Order => (a, b) => (test ? Number(test(b)) - Number(test(a)) : 0)

function browseOrder(favoriteIds: Set<string>, usage: Record<string, number>, mainly: Test | null): Order {
  const own = (ex: CustomExercise) => (favoriteIds.has(ex.id) ? 1e6 : 0) + (usage[ex.id] || 0)
  const madeFirst = firstWhere(ex => !!ex.custom)
  const mainFirst = firstWhere(mainly)
  return (a, b) => own(b) - own(a) || madeFirst(a, b) || mainFirst(a, b) || commonPlace(a) - commonPlace(b)
}

function searchOrder(matching: CustomExercise[], search: string, usage: Record<string, number>, chosen: boolean): Order {
  const phrase = searchPhrase(search)
  const tokens = tokenizeSearchQuery(search)
  const scores = new Map(matching.map(ex => [ex.id, scoreExerciseMatch(ex, tokens, search)]))
  return (a, b) => {
    const scoreDiff = (scores.get(b.id) || 0) - (scores.get(a.id) || 0)
    if (scoreDiff !== 0) return scoreDiff
    if (chosen) return compareChosenUsage(a, b, usage)
    if (a.custom || b.custom) return Number(!!b.custom) - Number(!!a.custom)
    return (usage[b.id] || 0) - (usage[a.id] || 0) || comparePlainness(a, b, phrase)
  }
}

interface OrderInput { matching: CustomExercise[], search: string, subject: Test | null, usage: Record<string, number>, favoriteIds: Set<string>, chosen: boolean, ownFirst: boolean, muscle: string | null }

function orderOf({ matching, search, subject, usage, favoriteIds, chosen, ownFirst, muscle }: OrderInput): Order | null {
  if (!subject && tokenizeSearchQuery(search).length) return searchOrder(matching, search, usage, chosen)
  const mainFirst = firstWhere(subject)
  if (chosen) return (a, b) => mainFirst(a, b) || compareChosenUsage(a, b, usage)
  if (!subject && !ownFirst) return null
  const browse = browseOrder(favoriteIds, usage, muscle ? mainlyTrains(muscle) : null)
  return (a, b) => mainFirst(a, b) || browse(a, b)
}

export function queryCatalogue({ profile, scope = { kind: 'all' }, search = '', equipment = '', searchAttribution = true, ownFirst = false }: { profile?: Profile | null, scope?: Scope, search?: string, equipment?: string, searchAttribution?: boolean, ownFirst?: boolean } = {}) {
  const safeProfile: Partial<Profile> = profile && typeof profile === 'object' ? profile : {}
  const favoriteList = Array.isArray(safeProfile.favorites) ? safeProfile.favorites : []
  const favoriteIds = new Set(favoriteList)
  const usage = usageMap(safeProfile)
  const kind = scope?.kind || 'all'
  const muscle = scope?.muscle ? resolveMuscleSlug(scope.muscle) : null
  const catalogue = catalogueOfProfile(safeProfile).all()
  const pool = catalogue.filter(inScope({ ...scope, kind }, favoriteIds, usage))
  const subject = subjectOf(search)
  const { matching, closest } = searched(pool, search, subject)
  const order = orderOf({ matching, search, subject, usage, favoriteIds, chosen: kind === 'chosen', ownFirst, muscle })
  if (order) matching.sort(order)

  const equipmentOptions = equipmentOf(matching)
  const effectiveEquipment = equipmentOptions.includes(equipment) ? equipment : ''
  const selected = effectiveEquipment
    ? matching.filter(exercise => exercise.eq === effectiveEquipment)
    : matching

  return {
    rows: selected.map(exercise => ({
      exercise,
      favorite: favoriteIds.has(exercise.id),
      usageCount: usage[exercise.id] || 0,
      primaryMuscle: primaryMuscleOf(exercise),
      secondaryMatch: muscle
        ? (isSecondaryMuscleMatch(exercise, muscle) ? muscle : null)
        : (searchAttribution ? secondaryMatchForQuery(exercise, search) : null),
    })),
    closest,
    catalogueCount: catalogue.length,
    equipmentOptions,
    effectiveEquipment,
    favoriteCount: favoriteList.length,
    chosenCount: Object.keys(usage).length,
  }
}

const EVERYDAY_KIT = ['barbell', 'dumbbell', 'body weight', 'cable']

function comparePlainness(a: CustomExercise, b: CustomExercise, phrase: string): number {
  const kitRank = (ex: CustomExercise) => {
    const name = squeezed(ex.name || '')
    if (name === phrase) return -1
    const at = EVERYDAY_KIT.indexOf(ex.eq || '')
    return (name.endsWith(phrase) ? 0 : 10) + (at < 0 ? EVERYDAY_KIT.length : at)
  }
  return kitRank(a) - kitRank(b) || (a.name || '').length - (b.name || '').length
}

function compareChosenUsage(a: CustomExercise, b: CustomExercise, usage: Record<string, number>): number {
  const usageDiff = (usage[b.id] || 0) - (usage[a.id] || 0)
  if (usageDiff !== 0) return usageDiff
  return String(a.name || '').localeCompare(String(b.name || ''))
}

const workoutUsageCache: WeakMap<Workout[], Record<string, number>> = new WeakMap()

function workoutUsage(workouts: Workout[]): Record<string, number> {
  let usage = workoutUsageCache.get(workouts)
  if (usage) return usage
  usage = {}
  workouts.forEach(workout => {
    const entries = workout?.entries
    ;(Array.isArray(entries) ? entries : []).forEach(entry => {
      usage[entry.id] = (usage[entry.id] || 0) + 1
    })
  })
  workoutUsageCache.set(workouts, usage)
  return usage
}

function usageMap(profile: Partial<Profile>): Record<string, number> {
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const usage = { ...workoutUsage(workouts) }
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  routines.forEach(routine => {
    ;(Array.isArray(routine?.ex) ? routine.ex : []).forEach(entry => {
      if (entry.id) usage[entry.id] = (usage[entry.id] || 0) + 1
    })
  })
  return usage
}
