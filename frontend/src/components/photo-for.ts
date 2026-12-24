import { loadOfRoutine, rankOf } from '../lib/muscle-load.ts'
import { primaryMuscleOf } from '../lib/muscles.ts'
import { loadsOnBar } from './Barbell.tsx'
import type { Catalogue } from '../lib/catalogue.ts'
import type { MuscleSource } from '../lib/muscles.ts'
import type { Routine } from '../lib/types.ts'

export type PhotoName = 'push' | 'pull' | 'legs' | 'core' | 'bar' | 'rest'

const PUSH = ['chest', 'front-delts', 'side-delts', 'triceps', 'serratus']
const PULL = ['trapezius', 'rear-delts', 'upper-back', 'lats', 'biceps', 'forearm', 'lower-back']
const LEGS = ['gluteal', 'quadriceps', 'hamstring', 'adductors', 'hip-flexors', 'calves', 'tibialis']

export function photoForMuscle(muscle: string | null | undefined): PhotoName {
  if (!muscle) return 'bar'
  if (PUSH.includes(muscle)) return 'push'
  if (PULL.includes(muscle)) return 'pull'
  if (LEGS.includes(muscle)) return 'legs'
  return 'core'
}

export const photoForLoad = (load: Record<string, number> | null): PhotoName =>
  load ? photoForMuscle(rankOf(load).worked[0]) : 'rest'

export const photoForRoutine = (routine: Routine, catalogue: Catalogue): PhotoName =>
  photoForLoad(loadOfRoutine(routine, catalogue))

export const photoForExercise = (exercise: MuscleSource & { eq?: string }): PhotoName =>
  loadsOnBar(exercise.eq) ? 'bar' : photoForMuscle(primaryMuscleOf(exercise))
