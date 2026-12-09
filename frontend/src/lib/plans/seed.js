import { applyHypertrophyPlan } from './hypertrophy-5day.js'

/** @typedef {import('../types.js').Profile} Profile */

/** @type {Record<string, (S: Profile) => void>} */
export const SEED_PLANS = { 'hypertrophy-5day': applyHypertrophyPlan }

/**
 * @param {Profile} S
 * @param {string|undefined} name
 * @returns {Profile}
 */
export function seedPlanInto(S, name) {
  const apply = name && Object.hasOwn(SEED_PLANS, name) ? SEED_PLANS[name] : null
  if (!apply || S?.routines?.length) return S
  const seeded = structuredClone(S)
  apply(seeded)
  return seeded
}
