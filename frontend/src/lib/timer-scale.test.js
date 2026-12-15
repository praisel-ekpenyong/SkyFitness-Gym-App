import { describe, expect, it } from 'vitest'
import { timerFraction } from './timer-scale.js'

describe('timerFraction', () => {
  it('is the elapsed share of the timer', () => {
    expect(timerFraction(45, 90)).toBe(0.5)
    expect(timerFraction(90, 90)).toBe(1)
    expect(timerFraction(0, 90)).toBe(0)
  })

  it('clamps an over-run or negative remainder to the bar ends', () => {
    expect(timerFraction(120, 90)).toBe(1)
    expect(timerFraction(-5, 90)).toBe(0)
  })

  it('is empty when the timer has no positive total', () => {
    expect(timerFraction(10, 0)).toBe(0)
    expect(timerFraction(10, -30)).toBe(0)
  })
})
