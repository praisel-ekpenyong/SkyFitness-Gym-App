import { describe, expect, it } from 'vitest'
import { act } from './active-workout.ts'
import { DEF } from './profile/index.ts'

const row = () => ({ weight: 60, r: 5, done: false })
const profile = entries => ({ ...structuredClone(DEF), active: { id: 'a', name: 'Push', date: '2026-12-24', start: 1, cur: 0, entries } })
const tick = (S, entry, undo) => {
  const res = act(S, { type: 'toggle', entry, set: 0, ...(undo && { undo }) })
  return { S: 'S' in res ? res.S : S, rests: res.effects.some(e => e.type === 'rest:start') }
}

describe('taking a logged set back', () => {
  it('rests again when the set is logged again after an undo, but not after a plain untick', () => {
    const start = profile([{ id: '0025', sets: [row(), row()] }])
    const logged = tick(start, 0)
    expect(logged.rests).toBe(true)
    expect(tick(tick(logged.S, 0, true).S, 0).rests).toBe(true)
    expect(tick(tick(logged.S, 0).S, 0).rests).toBe(false)
  })

  it('moves on to the superset partner again', () => {
    const start = profile([{ id: '0025', group: 'a', sets: [row(), row()] }, { id: '0047', group: 'a', sets: [row(), row()] }])
    const back = tick(tick(start, 0).S, 0, true).S
    back.active.cur = 0
    expect(tick(back, 0).S.active.cur).toBe(1)
  })
})
