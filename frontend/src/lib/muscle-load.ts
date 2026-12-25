import { doneWorkSets, hasWorkSet } from './set-row.ts'
import { exerciseFor } from './catalogue.ts'
import { workoutTimestamp } from './dates.ts'
import { round1 } from './units.ts'
import {
  bodypartForMuscle,
  MUSCLES,
  muscleName,
  canonicalMuscle,
  muscleWeightsOf,
  musclesOf,
  primaryMuscleOf,
  secondaryMusclesOf,
} from './muscles.ts'
import type { Entry, MuscleSnapshot, Target, CustomExercise, Workout, ActiveWorkout, Routine, SetRow } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export type MuscleSource = CustomExercise | Entry | MuscleSnapshot | Target

function loadOf(items: Array<{ id?: string, ex?: MuscleSource, sets?: number }>, catalogue: Catalogue): Record<string, number> {
  const load: Record<string, number> = {}
  items.forEach(item => {
    const { sets } = item || {}
    if (!sets) return
    const m = muscleWeightsOf(item.ex || (item as MuscleSource), catalogue)
    for (const slug in m) load[slug] = (load[slug] || 0) + m[slug] * sets
  })
  return load
}

export const loadOfWorkouts = (workouts: Workout[] | null | undefined, catalogue: Catalogue, pick?: (set: SetRow) => boolean): Record<string, number> =>
  loadOf((workouts || []).flatMap(w =>
    (w.entries || []).map(e => ({ id: e.id, ex: e, sets: doneWorkSets(e).filter(s => !pick || pick(s)).length }))), catalogue)

export const loadOfRoutine = (routine: Routine | null | undefined, catalogue: Catalogue): Record<string, number> =>
  loadOf((routine?.ex || []).map(c => ({ id: c.id, ex: c, sets: c.sets || 1 })), catalogue)

export function lastTrainedByMuscle(workouts: Workout[] | null | undefined, catalogue: Catalogue): Record<string, number> {
  const latest: Record<string, number> = {}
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

export function levelsOf(load: Record<string, number>, thresholds?: Array<{ at: number, level: number, exclusive?: boolean }>): Record<string, number> {
  if (thresholds) {
    const lv: Record<string, number> = {}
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
  const lv: Record<string, number> = {}
  MUSCLES.forEach(m => {
    const v = load[m] || 0
    lv[m] = !v ? 0 : max <= 0 ? 0 : Math.max(1, Math.min(4, Math.ceil(v / max * 4)))
  })
  return lv
}

export function rankOf(load: Record<string, number>): { worked: string[], missed: string[] } {
  const worked = MUSCLES.filter(m => (load[m] || 0) > 0).toSorted((a, b) => load[b] - load[a])
  const missed = MUSCLES.filter(m => !(load[m] > 0))
  return { worked, missed }
}

function hasOwnMuscleMeta(ex: MuscleSource): boolean {
  if (['muscleGroups', 'muscles', 'targetMuscles'].some(key => Object.prototype.hasOwnProperty.call(ex, key))) return true
  const c = ex as CustomExercise
  if (c.tg != null && c.tg !== '') return true
  if (c.mg != null && c.mg !== '') return true
  if (Array.isArray(c.sm) ? c.sm.some(v => v != null && v !== '') : c.sm != null && c.sm !== '') return true
  return 'muscleWeights' in ex && !!ex.muscleWeights && typeof ex.muscleWeights === 'object'
    && !Array.isArray(ex.muscleWeights) && Object.keys(ex.muscleWeights).length > 0
}

interface MuscleDistAcc { slug: string, primarySets: number, secondarySets: number, compoundSets: number, exercises: string[] }

function addMuscleSets(map: Record<string, MuscleDistAcc>, slug: string, count: number, exName: string, isSecondary: boolean = false) {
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

function accumulateEntryMuscles(map: Record<string, MuscleDistAcc>, entry: Entry, count: number, catalogue: Catalogue) {
  const exName = catalogue.name(entry)
  const source = hasOwnMuscleMeta(entry) ? entry : exerciseFor(entry, catalogue)
  const primary = primaryMuscleOf(source)

  if (primary && primary !== 'cardio') {
    addMuscleSets(map, primary, count, exName)
    for (const sec of secondaryMusclesOf(source)) addMuscleSets(map, sec, count, exName, true)
    return
  }

  const weightEntries = Object.entries(musclesOf(source))
  const hasPrimaryWeight = weightEntries.some(([, w]) => w >= 1)
  for (const [slug, weight] of weightEntries) {
    if (hasPrimaryWeight) addMuscleSets(map, slug, count, exName, weight < 1)
    else addMuscleSets(map, slug, count * weight, exName)
  }
}

export function sessionMuscleDistribution(workout: Workout | ActiveWorkout | null | undefined, catalogue: Catalogue): Array<{ slug: string, name: string, effectiveSets: number, primarySets: number, secondarySets: number, assistSets: number, compoundSets: number, exercises: string[] }> {
  if (!workout || !Array.isArray(workout.entries)) return []

  const map: Record<string, MuscleDistAcc> = {}

  for (const entry of workout.entries) {
    if (!entry || typeof entry !== 'object') continue
    const count = doneWorkSets(entry).length
    if (count === 0) continue
    accumulateEntryMuscles(map, entry, count, catalogue)
  }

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
      name: muscleName(slug),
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

const REGIONS: Record<string, string> = {
  neck: 'Back', back: 'Back', chest: 'Chest', shoulders: 'Shoulders', 'upper arms': 'Arms', 'lower arms': 'Arms',
  waist: 'Core', 'upper legs': 'Legs', 'lower legs': 'Legs',
}

export function muscleSplit(workout: Workout, catalogue: Catalogue): Array<{ region: string, percent: number }> {
  const sets = new Map<string, number>()
  for (const m of sessionMuscleDistribution(workout, catalogue)) {
    const region = REGIONS[bodypartForMuscle(m.slug)]
    if (region) sets.set(region, (sets.get(region) ?? 0) + m.effectiveSets)
  }
  const total = [...sets.values()].reduce((a, b) => a + b, 0)
  const parts = [...sets].map(([region, n]) => ({ region, exact: n / total * 100 })).toSorted((a, b) => b.exact - a.exact)
  const spare = 100 - parts.reduce((a, p) => a + Math.floor(p.exact), 0)
  const roundedUp = new Set(parts.toSorted((a, b) => b.exact % 1 - a.exact % 1).slice(0, spare))
  return parts.map(p => ({ region: p.region, percent: Math.floor(p.exact) + (roundedUp.has(p) ? 1 : 0) }))
    .filter(p => p.percent > 0).toSorted((a, b) => b.percent - a.percent)
}
