import { applyHypertrophyPlan } from './hypertrophy-5day.ts'
import type { Profile } from '../types.ts'

export const SEED_PLANS: Record<string, (S: Profile) => void> = { 'hypertrophy-5day': applyHypertrophyPlan }

export function seedPlanInto(S: Profile, name: string | undefined): Profile {
  const apply = name && Object.hasOwn(SEED_PLANS, name) ? SEED_PLANS[name] : null
  if (!apply || S?.routines?.length) return S
  const seeded = structuredClone(S)
  apply(seeded)
  return seeded
}
