import { describe, expect, it } from 'vitest'
import { isDownwardFlick, isHeadingUp, recentSamples } from './flick.ts'

describe('isDownwardFlick', () => {
  it('takes a short, fast downward move', () => {
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 50, at: 40 }], 50)).toBe(true)
  })

  it('needs 20px of movement', () => {
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 30, at: 10 }], 10)).toBe(true)
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 29, at: 10 }], 10)).toBe(false)
  })

  it('needs half a pixel per millisecond', () => {
    expect(isDownwardFlick([{ y: 0, at: 0 }, { y: 40, at: 80 }], 80)).toBe(true)
    expect(isDownwardFlick([{ y: 0, at: 0 }, { y: 39, at: 80 }], 80)).toBe(false)
  })

  it('refuses a fast move that was held still before the release', () => {
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 80, at: 40 }], 300)).toBe(false)
  })

  it('refuses a drag that was heading back up at the release', () => {
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 90, at: 200 }, { y: 50, at: 240 }], 250)).toBe(false)
  })

  it('reads the speed at the end of a slow drag', () => {
    expect(isDownwardFlick([{ y: 10, at: 0 }, { y: 20, at: 900 }, { y: 70, at: 940 }], 950)).toBe(true)
  })

  it('refuses a release with no movement recorded', () => {
    expect(isDownwardFlick([], 0)).toBe(false)
  })
})

describe('isHeadingUp', () => {
  it('takes a release that was moving back up by 8px or more', () => {
    expect(isHeadingUp([{ y: 200, at: 0 }, { y: 192, at: 40 }], 50)).toBe(true)
    expect(isHeadingUp([{ y: 200, at: 0 }, { y: 193, at: 40 }], 50)).toBe(false)
  })

  it('refuses a downward move, a finger held still, and no movement', () => {
    expect(isHeadingUp([{ y: 100, at: 0 }, { y: 160, at: 40 }], 50)).toBe(false)
    expect(isHeadingUp([{ y: 200, at: 0 }, { y: 120, at: 40 }], 400)).toBe(false)
    expect(isHeadingUp([], 0)).toBe(false)
  })
})

describe('recentSamples', () => {
  it('keeps the last 100ms', () => {
    expect(recentSamples([{ y: 1, at: 0 }, { y: 2, at: 1 }, { y: 3, at: 90 }], 101)).toEqual([{ y: 2, at: 1 }, { y: 3, at: 90 }])
  })
})
