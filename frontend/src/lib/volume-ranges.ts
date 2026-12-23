
import { t } from './i18n.ts'

import type { TrainingStyle, Profile } from './types.ts'

export const DEFAULT_STYLE: TrainingStyle = 'standard'

export const RANGED_MUSCLES = [
  'chest', 'lats', 'upper-back', 'front-delts', 'side-delts', 'rear-delts', 'biceps', 'triceps',
  'quadriceps', 'hamstring', 'gluteal', 'calves', 'abs',
] as const
export type RangedMuscle = typeof RANGED_MUSCLES[number]

export const STYLE_RANGES: Record<TrainingStyle, Record<RangedMuscle, [number, number]>> = {
  low: {
    chest: [4, 10], lats: [4, 10], 'upper-back': [3, 8],
    'front-delts': [0, 6], 'side-delts': [4, 10], 'rear-delts': [3, 8],
    biceps: [3, 8], triceps: [3, 8],
    quadriceps: [4, 10], hamstring: [3, 8], gluteal: [2, 8], calves: [4, 8],
    abs: [3, 8],
  },
  standard: {
    chest: [10, 20], lats: [10, 20], 'upper-back': [6, 16],
    'front-delts': [0, 12], 'side-delts': [8, 20], 'rear-delts': [6, 16],
    biceps: [8, 18], triceps: [6, 16],
    quadriceps: [8, 18], hamstring: [6, 16], gluteal: [4, 16], calves: [8, 16],
    abs: [6, 16],
  },
  high: {
    chest: [14, 26], lats: [14, 26], 'upper-back': [10, 22],
    'front-delts': [0, 16], 'side-delts': [12, 26], 'rear-delts': [10, 22],
    biceps: [12, 22], triceps: [10, 20],
    quadriceps: [12, 22], hamstring: [10, 20], gluteal: [8, 20], calves: [12, 20],
    abs: [10, 20],
  },
}

const isRanged = (slug: string): slug is RangedMuscle => RANGED_MUSCLES.some(muscle => muscle === slug)

export const lowPinned = (slug: string): boolean => slug === 'front-delts'

export const TRAINING_STYLES: TrainingStyle[] = ['low', 'standard', 'high']

const STYLE_NAME: Record<TrainingStyle, string> = { low: 'Low volume', standard: 'Standard', high: 'High volume' }

export const trainingStyleName = (style: TrainingStyle): string => t(STYLE_NAME[style] || STYLE_NAME[DEFAULT_STYLE])

export function trainingStyleOf(S: { trainingStyle?: unknown } | null | undefined): TrainingStyle {
  const style = S?.trainingStyle
  return TRAINING_STYLES.find(candidate => candidate === style) || DEFAULT_STYLE
}

export const RANGE_MAX = 40

const isWhole = (n: unknown): n is number => typeof n === 'number' && Number.isInteger(n) && n >= 0 && n <= RANGE_MAX

export function validRangeEdit(slug: string, value: unknown): [number, number] | null {
  if (!isRanged(slug) || !Array.isArray(value) || value.length !== 2) return null
  const [low, high] = value
  if (!isWhole(low) || !isWhole(high) || low > high) return null
  return [lowPinned(slug) ? 0 : low, high]
}

export function isExactRangeEdit(slug: string, range: [number, number]): boolean {
  const edit = validRangeEdit(slug, range)
  return !!edit && edit[0] === range[0]
}

export function rangedMuscleOf(S: Profile | null | undefined, slug: RangedMuscle): { range: [number, number]; edited: boolean } {
  const edit = validRangeEdit(slug, S?.volumeRanges?.[slug])
  return edit ? { range: edit, edited: true } : { range: [...STYLE_RANGES[trainingStyleOf(S)][slug]], edited: false }
}

export const volumeRangeOf = (S: Profile | null | undefined, slug: string): { range: [number, number] | null; edited: boolean } =>
  isRanged(slug) ? rangedMuscleOf(S, slug) : { range: null, edited: false }

export function cleanVolumeRanges(value: unknown): Record<string, [number, number]> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  const out: Record<string, [number, number]> = {}
  const record = value as Record<string, unknown>
  for (const slug of RANGED_MUSCLES) {
    const edit = validRangeEdit(slug, record[slug])
    if (edit) out[slug] = edit
  }
  return out
}

export function setVolumeRange(S: Profile, slug: string, range: [number, number]) {
  const edit = validRangeEdit(slug, range)
  if (!edit || !isRanged(slug)) return
  const style = STYLE_RANGES[trainingStyleOf(S)][slug]
  const next = { ...(S.volumeRanges || {}) }
  if (edit[0] === style[0] && edit[1] === style[1]) delete next[slug]
  else next[slug] = edit
  S.volumeRanges = next
}

export function clearVolumeRanges(S: Profile) {
  S.volumeRanges = {}
}

export function switchTrainingStyle(S: Profile, style: TrainingStyle) {
  if (!TRAINING_STYLES.includes(style)) return
  S.trainingStyle = style
  S.volumeRanges = {}
}

export function hasRangeEdits(S: Profile | null | undefined): boolean {
  return RANGED_MUSCLES.some(slug => rangedMuscleOf(S, slug).edited)
}

export function verdictOf(sets: number, range: [number, number] | null, slug: string): 'below' | 'in' | 'above' | null {
  if (!range) return null
  if (sets < range[0] && !lowPinned(slug)) return 'below'
  if (sets > range[1]) return 'above'
  return 'in'
}
