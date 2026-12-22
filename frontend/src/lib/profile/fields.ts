import { cleanSex } from '../sex.ts'
import { cleanBirthYear } from '../birth-year.ts'
import { sanitizeUnit } from '../units.ts'
import { ACCENT_KEYS } from '../format.ts'
import { trainingStyleOf, cleanVolumeRanges } from '../volume-ranges.ts'
import { DEF } from './def.ts'
import { sanitizeDisplayName } from './display-name.ts'

import type { Profile } from '../types.ts'

export const PROFILE_CLEAN: {
  unit: (value: unknown) => Profile['unit']
  restSec: (value: unknown) => Profile['restSec']
  theme: (value: unknown) => Profile['theme']
  accent: (value: unknown) => Profile['accent']
  displayName: (value: unknown) => Profile['displayName']
  sex: (value: unknown) => Profile['sex']
  birthYear: (value: unknown, now: number) => Profile['birthYear']
  trainingStyle: (value: unknown) => Profile['trainingStyle']
  volumeRanges: (value: unknown) => Profile['volumeRanges']
} = {
  unit: value => sanitizeUnit(value),
  restSec: value => (typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : DEF.restSec),
  theme: value => (value === 'light' ? 'light' : DEF.theme),
  accent: value => (typeof value === 'string' && ACCENT_KEYS.includes(value) ? value : DEF.accent),
  displayName: value => (typeof value === 'string' ? sanitizeDisplayName(value) : null),
  sex: value => cleanSex(value),
  birthYear: (value, now) => cleanBirthYear(value, now),
  trainingStyle: value => trainingStyleOf({ trainingStyle: value }),
  volumeRanges: value => cleanVolumeRanges(value),
}

export function cleanProfileFields(raw: Profile | Record<string, unknown> | null | undefined, now: number): Record<string, unknown> {
  const values = (raw ?? {}) as Record<string, unknown>
  return Object.fromEntries(Object.entries(PROFILE_CLEAN).map(([key, clean]) => [key, clean(values[key], now)]))
}
