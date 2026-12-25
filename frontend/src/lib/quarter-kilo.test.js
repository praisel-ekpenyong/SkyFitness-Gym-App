import { describe, expect, it } from 'vitest'
import { best } from './training-log.ts'
import { nextPrescription } from './progression.ts'

const BENCH = '0025'
/** @type {import('./types.ts').ProgressionPolicy[]} */
const RULES = ['linear', 'greyskull', 'double']

/** @param {number} weight @param {import('./types.ts').ProgressionPolicy} prog */
function benched(weight, prog) {
  const target = { id: BENCH, sets: 3, reps: 5, repsMin: 5, weight, inc: 1.25, prog }
  const sets = [1, 2, 3].map(() => ({ weight, r: 5, done: true }))
  /** @type {import('./types.ts').Workout} */
  const workout = { id: 'w1', date: '2026-01-01', start: 1, end: 2, routineId: null, name: 'Push', bw: null, unit: 'kg', entries: [{ id: BENCH, target, sets }] }
  return { target, S: { unit: /** @type {const} */ ('kg'), workouts: [workout] } }
}

describe('quarter-kilo loads', () => {
  it.each(RULES)('adds exactly 1.25 kg under the %s rule', prog => {
    const { S, target } = benched(80, prog)
    expect(nextPrescription(S, target)).toMatchObject({ kind: 'up', weight: 81.25 })
  })

  it('keeps the quarter kilo in the best lift', () => {
    const { S } = benched(81.25, 'linear')
    expect(best(/** @type {import('./types.ts').Profile} */ (S), BENCH)).toBe(81.25)
  })
})
