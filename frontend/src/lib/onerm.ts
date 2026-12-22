import { normalizeWeight } from './units.ts'

import type { Unit } from './types.ts'

export const REP_CAP = 12
const EPLEY_DIVISOR = 30

export const FORMULAS: Record<'epley' | 'brzycki' | 'lombardi', (w: number, r: number) => number> = {
  epley: (w, r) => w * (1 + r / EPLEY_DIVISOR),
  brzycki: (w, r) => w * 36 / (37 - r),
  lombardi: (w, r) => w * Math.pow(r, 0.1)
}
export const DEFAULT_FORMULA = 'epley'

export const cappedEpley1RM = (load: number, reps: number): number => (reps === 1 ? load : FORMULAS.epley(load, Math.min(reps, REP_CAP)))

export function estimate1RM(w: number | string | null | undefined, r: number | string | null | undefined, formula: 'epley' | 'brzycki' | 'lombardi' = DEFAULT_FORMULA, setUnit: Unit | null = null, targetUnit: Unit | null = null): number | null {
  let weight = Number(w)
  const reps = Number(r)
  if (!isFinite(weight) || !isFinite(reps)) return null
  if (weight <= 0 || reps < 1) return null
  if (reps > REP_CAP) return null
  if (setUnit && targetUnit && setUnit !== targetUnit) {
    weight = normalizeWeight(weight, setUnit, targetUnit)
  }
  const fn = FORMULAS[formula] || FORMULAS[DEFAULT_FORMULA]
  const est = reps === 1 ? weight : fn(weight, Math.round(reps))
  if (!isFinite(est) || est <= 0) return null
  return Math.round(est * 10) / 10
}
