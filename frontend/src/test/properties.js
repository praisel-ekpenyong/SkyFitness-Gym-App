import * as fc from 'fast-check'

const CI_SEED = 535
const RUNS = 200

/** @param {Record<string, string | undefined>} env */
function seedFor({ PROPERTY_SEED, CI }) {
  if (PROPERTY_SEED) return Number(PROPERTY_SEED)
  return CI ? CI_SEED : Date.now() | 0
}

/** @param {any} error */
const reportOf = (error, seed) =>
  [error.message, `Cause: ${error.cause?.message}`, `Replay with PROPERTY_SEED=${seed} npx vitest run <this test file>`].join('\n')

/**
 * @param {any} property
 * @param {Record<string, string | undefined>} [env]
 */
export async function failureOf(property, env = process.env) {
  const seed = seedFor(env)
  try {
    await fc.assert(property, { seed, numRuns: RUNS })
    return null
  } catch (error) {
    return reportOf(error, seed)
  }
}

export const failureInCI = property => failureOf(property, { CI: 'true' })
