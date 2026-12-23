import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { failureInCI, failureOf } from './properties.js'

const failing = () => fc.property(fc.nat(), () => { throw new Error('the broken rule') })

async function valuesSeen(env) {
  const seen = []
  await failureOf(fc.property(fc.nat(), n => { seen.push(n) }), env)
  return seen
}

describe('failureOf', () => {
  it('is null for a property that holds', async () => {
    expect(await failureInCI(fc.property(fc.nat(), n => n >= 0))).toBeNull()
  })

  it('reports the seed of a failing run, its cause and the command that replays it', async () => {
    const report = await failureOf(failing(), { PROPERTY_SEED: '42' })
    expect(report).toContain('seed: 42')
    expect(report).toContain('the broken rule')
    expect(report).toContain('PROPERTY_SEED=42 npx vitest run')
  })

  it('generates the same input for every CI run, and for a replayed seed', async () => {
    expect(await valuesSeen({ CI: 'true' })).toEqual(await valuesSeen({ CI: 'true' }))
    expect(await valuesSeen({ PROPERTY_SEED: '42' })).toEqual(await valuesSeen({ PROPERTY_SEED: '42', CI: 'true' }))
  })

  it('caps the runs of a property at 200', async () => {
    expect(await valuesSeen({ CI: 'true' })).toHaveLength(200)
  })
})
