import { describe, expect, it } from 'vitest'
import { sliderPercent, sliderSteppedValue, sliderValueAtX } from './slider.ts'

describe('sliderPercent', () => {
  it('places the value along the range', () => {
    expect(sliderPercent(50, 0, 100)).toBe(50)
    expect(sliderPercent(15, 10, 20)).toBe(50)
    expect(sliderPercent(10, 10, 20)).toBe(0)
    expect(sliderPercent(20, 10, 20)).toBe(100)
  })

  it('clamps values outside the range', () => {
    expect(sliderPercent(-5, 0, 100)).toBe(0)
    expect(sliderPercent(150, 0, 100)).toBe(100)
  })
})

describe('sliderValueAtX', () => {
  it('maps a pointer position across the track to a snapped value', () => {
    expect(sliderValueAtX(25, 0, 100, 0, 100, 1)).toBe(25)
    expect(sliderValueAtX(150, 100, 200, 10, 20, 0.5)).toBe(12.5)
    expect(sliderValueAtX(27, 0, 100, 0, 100, 5)).toBe(25)
  })

  it('clamps a pointer past either end of the track', () => {
    expect(sliderValueAtX(-50, 0, 100, 0, 100, 1)).toBe(0)
    expect(sliderValueAtX(300, 0, 100, 0, 100, 1)).toBe(100)
    expect(sliderValueAtX(350, 100, 200, 10, 20, 0.5)).toBe(20)
  })
})

describe('sliderSteppedValue', () => {
  it('steps the value and rounds to three decimals', () => {
    expect(sliderSteppedValue(50, 10, 0, 100)).toBe(60)
    expect(sliderSteppedValue(50, -10, 0, 100)).toBe(40)
    expect(sliderSteppedValue(1.0004, 1, 0, 100)).toBe(2)
  })

  it('clamps a step past either end of the range', () => {
    expect(sliderSteppedValue(100, 10, 0, 100)).toBe(100)
    expect(sliderSteppedValue(0, -10, 0, 100)).toBe(0)
  })
})
