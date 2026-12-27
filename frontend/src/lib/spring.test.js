import { describe, expect, it } from 'vitest'
import { coastsTo, hasSettled, resist, springTowards, unresist } from './spring.ts'

const run = (target, from, ms, frame = 16) => {
  const seen = [from]
  for (let t = 0; t < ms; t += frame) seen.push(springTowards(target, seen.at(-1), frame))
  return seen
}

describe('springTowards', () => {
  it('starts where the thing is and arrives without passing the target', () => {
    const seen = run(0, { at: 60, speed: 0 }, 800)
    expect(springTowards(0, { at: 60, speed: 0 }, 0)).toEqual({ at: 60, speed: 0 })
    expect(seen.every((m, i) => i === 0 || m.at <= seen[i - 1].at)).toBe(true)
    expect(seen.every(m => m.at >= 0)).toBe(true)
    expect(hasSettled(0, seen.at(-1))).toBe(true)
  })

  it('carries on at the speed it was given', () => {
    const [, next] = run(0, { at: 20, speed: 1 }, 1, 1)
    expect(next.at).toBeCloseTo(21, 1)
    expect(next.speed).toBeCloseTo(1, 1)
  })

  it('lands in the same place whatever the frame rate', () => {
    const slow = run(60, { at: 5, speed: 0.3 }, 160, 32).at(-1), fast = run(60, { at: 5, speed: 0.3 }, 160, 8).at(-1)
    expect(slow.at).toBeCloseTo(fast.at, 6)
    expect(slow.speed).toBeCloseTo(fast.speed, 6)
  })
})

describe('hasSettled', () => {
  it('needs both the place and the stillness', () => {
    expect(hasSettled(0, { at: 0.1, speed: 0.001 })).toBe(true)
    expect(hasSettled(0, { at: 0.1, speed: 0.5 })).toBe(false)
    expect(hasSettled(0, { at: 3, speed: 0 })).toBe(false)
  })
})

describe('coastsTo', () => {
  it('reads where a flick would come to rest', () => {
    expect(coastsTo({ at: 10, speed: 0 })).toBe(10)
    expect(coastsTo({ at: 10, speed: 1 })).toBeGreaterThan(90)
    expect(coastsTo({ at: 10, speed: -1 })).toBeLessThan(0)
  })
})

describe('resist', () => {
  it('gives less the further it is pulled, and never more than the room', () => {
    expect(resist(0, 60)).toBe(0)
    expect(resist(20, 60)).toBeLessThan(20)
    expect(resist(40, 60) - resist(20, 60)).toBeLessThan(resist(20, 60))
    expect(resist(5000, 60)).toBeLessThan(60)
  })
})

describe('unresist', () => {
  it('finds the pull behind what is shown', () => {
    for (const pull of [0, 20, 90, 300]) expect(unresist(resist(pull, 60), 60)).toBeCloseTo(pull, 6)
  })

  it('stays finite for something already past the room', () => {
    expect(unresist(200, 60)).toBe(unresist(54, 60))
  })
})
