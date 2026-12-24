import { catalogueOfProfile } from './catalogue.ts'

import type { Profile } from './types.ts'

type RoutinePhoto = 'push' | 'pullup' | 'barbell' | 'curl' | 'plank' | 'treadmill'

const PHOTO_OF: Record<string, RoutinePhoto> = {
  chest: 'push',
  shoulders: 'push',
  back: 'pullup',
  'upper legs': 'barbell',
  'lower legs': 'barbell',
  'upper arms': 'curl',
  'lower arms': 'curl',
  waist: 'plank',
  cardio: 'treadmill',
}

export function routinePhoto(S: Profile, planned: { id?: string, sets: number }[]): RoutinePhoto {
  const catalogue = catalogueOfProfile(S)
  const sets: Map<RoutinePhoto, number> = new Map()
  for (const ex of planned) {
    const photo = PHOTO_OF[catalogue.get(ex.id ?? '')?.bodyPart ?? '']
    if (photo) sets.set(photo, (sets.get(photo) ?? 0) + ex.sets)
  }
  let most: RoutinePhoto = 'push'
  for (const [photo, count] of sets) if (count > (sets.get(most) ?? 0)) most = photo
  return most
}
