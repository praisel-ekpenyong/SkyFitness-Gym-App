import { afterEach, describe, it, expect, vi } from 'vitest'
import { seedPlanInto } from './seed.ts'
import { SCHEMA_VERSION } from '../profile/index.ts'

const empty = () => ({ schemaVersion: SCHEMA_VERSION, routines: [], week: {}, customEx: [], restSec: 90 })

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('dev seed plan', () => {
  it('preloads the named plan into an empty profile without mutating it', () => {
    const S = empty()
    const out = seedPlanInto(S, 'hypertrophy-5day')
    expect(out).not.toBe(S)
    expect(S.routines).toHaveLength(0)
    expect(out.routines.map(r => r.name)).toEqual(['Upper', 'Lower', 'Push', 'Pull', 'Legs'])
  })

  it('never touches a profile that already has routines', () => {
    const S = { schemaVersion: SCHEMA_VERSION, ...empty(), routines: [{ id: 'r1', name: 'Mine', ex: [] }] }
    expect(seedPlanInto(S, 'hypertrophy-5day')).toBe(S)
  })

  it('ignores an unknown or missing name', () => {
    const S = empty()
    expect(seedPlanInto(S, 'nope')).toBe(S)
    expect(seedPlanInto(S, undefined)).toBe(S)
  })

  it('reads VITE_SEED_PLAN only outside production builds', async () => {
    const loadSeedPlan = async (vars) => {
      vi.resetModules()
      for (const [k, v] of Object.entries(vars)) vi.stubEnv(k, v)
      const { SEED_PLAN } = await import('../env.ts')
      return SEED_PLAN
    }
    expect(await loadSeedPlan({ VITE_SEED_PLAN: 'hypertrophy-5day' })).toBe('hypertrophy-5day')
    expect(await loadSeedPlan({ VITE_SEED_PLAN: 'hypertrophy-5day', PROD: 'true' })).toBeUndefined()
    expect(await loadSeedPlan({ VITE_SEED_PLAN: '' })).toBeUndefined()
  })
})
