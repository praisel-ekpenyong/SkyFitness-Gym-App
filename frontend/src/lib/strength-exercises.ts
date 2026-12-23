import { best1RM, latestWorkSetAt } from './training-log.ts'
import { STRENGTH_FULL_MS, STRENGTH_HALF_LIFE_MS, STRENGTH_FLOOR, halfLifeDecay } from './recovery.ts'
import { muscleWeightsOf } from './muscles.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { round1 } from './units.ts'
import type { Profile, Entry } from './types.ts'
import type { MuscleSource } from './muscles.ts'
import type { Catalogue } from './catalogue.ts'

function strengthFromAge(ageMs: number) {
  if (!Number.isFinite(ageMs)) return STRENGTH_FLOOR
  if (ageMs <= STRENGTH_FULL_MS) return 1
  return Math.max(STRENGTH_FLOOR, halfLifeDecay(ageMs - STRENGTH_FULL_MS, STRENGTH_HALF_LIFE_MS))
}

function primaryMuscleOf(entry: MuscleSource | null | undefined, catalogue: Catalogue) {
  const weights = muscleWeightsOf(entry, catalogue)
  let best = null as { slug: string, weight: number } | null
  for (const [slug, weight] of Object.entries(weights)) {
    if (!best || weight > best.weight) best = { slug, weight }
  }
  return best
}

function exerciseName(entry: Entry | null | undefined, catalogue: Catalogue) {
  const ex = entry && typeof entry === 'object' ? catalogue.get(entry.id) : null
  if (ex?.name) return ex.name
  if (entry?.muscleSnapshot?.name) return entry.muscleSnapshot.name
  return entry && typeof entry === 'object' && 'name' in entry && entry.name ? entry.name : null
}

interface StrengthExerciseRow {
  id: string
  name: string
  weight: number
  primary: string | null
  est: number
  estDate: string
  decay: number
  current: number
}

export function strengthExerciseRowsForMuscle(S: Profile | null | undefined, now: number, slug: string) {
  const workouts = S?.workouts || []
  const catalogue = catalogueOfProfile(S)
  const seen = new Map<string, StrengthExerciseRow>()
  for (const workout of workouts) {
    for (const entry of workout.entries || []) {
      if (seen.has(entry.id)) continue
      const weights = muscleWeightsOf(entry, catalogue)
      const weight = weights[slug]
      if (!weight) continue
      const best = best1RM(S, entry.id)
      if (!best) continue
      const lastAt = latestWorkSetAt(S, entry.id)
      const decay = lastAt == null ? STRENGTH_FLOOR : strengthFromAge(Number(now) - lastAt)
      const primary = primaryMuscleOf(entry, catalogue)
      seen.set(entry.id, {
        id: entry.id,
        name: exerciseName(entry, catalogue) || entry.id,
        weight,
        primary: primary ? primary.slug : null,
        est: best.est,
        estDate: best.date,
        decay,
        current: round1(best.est * decay),
      })
    }
  }
  return [...seen.values()].sort((a, b) => b.current - a.current || String(a.name).localeCompare(String(b.name)))
}
