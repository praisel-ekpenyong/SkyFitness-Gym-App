import { best1RM, latestWorkSetAt } from './training-log.js'
import { STRENGTH_FULL_MS, STRENGTH_HALF_LIFE_MS, STRENGTH_FLOOR, halfLifeDecay } from './recovery.js'
import { muscleWeightsOf } from './muscles.js'
import { catalogueOf } from './catalogue.js'
import { round1 } from './units.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./muscles.js').MuscleSource} MuscleSource */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/** @param {number} ageMs */
function strengthFromAge(ageMs) {
  if (!Number.isFinite(ageMs)) return STRENGTH_FLOOR
  if (ageMs <= STRENGTH_FULL_MS) return 1
  return Math.max(STRENGTH_FLOOR, halfLifeDecay(ageMs - STRENGTH_FULL_MS, STRENGTH_HALF_LIFE_MS))
}

/** @param {MuscleSource | null | undefined} entry @param {Catalogue} catalogue */
export function primaryMuscleOf(entry, catalogue) {
  const weights = muscleWeightsOf(entry, catalogue)
  let best = /** @type {{ slug: string, weight: number } | null} */ (null)
  for (const [slug, weight] of Object.entries(weights)) {
    if (!best || weight > best.weight) best = { slug, weight }
  }
  return best
}

/** @param {Entry | null | undefined} entry @param {Catalogue} catalogue */
function exerciseName(entry, catalogue) {
  const ex = entry && typeof entry === 'object' ? catalogue.get(entry.id) : null
  if (ex?.n) return ex.n
  if (entry?.muscleSnapshot?.n) return entry.muscleSnapshot.n
  return entry && typeof entry === 'object' && 'n' in entry && entry.n ? entry.n : null
}

/**
 * @param {Profile | null | undefined} S
 * @param {number} now
 * @param {string} slug
 */
export function strengthExerciseRowsForMuscle(S, now, slug) {
  const workouts = S?.workouts || []
  const catalogue = catalogueOf(S?.customEx)
  const seen = new Map()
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
        estDate: best.d,
        decay,
        current: round1(best.est * decay),
      })
    }
  }
  return [...seen.values()].sort((a, b) => b.current - a.current || String(a.name).localeCompare(String(b.name)))
}
