import { describe, expect, it } from 'vitest'
import { DEF } from './profile/def.js'
import { STYLE_RANGES, TRAINING_STYLES, validRangeEdit, volumeRangeOf } from './volume-ranges.ts'

const EXPECTED_RANGES = {
  low: {
    chest: [4, 10], lats: [4, 10], 'upper-back': [3, 8],
    'front-delts': [0, 6], 'side-delts': [4, 10], 'rear-delts': [3, 8],
    biceps: [3, 8], triceps: [3, 8],
    quadriceps: [4, 10], hamstring: [3, 8], gluteal: [2, 8], calves: [4, 8],
    abs: [3, 8],
  },
  standard: {
    chest: [10, 20], lats: [10, 20], 'upper-back': [6, 16],
    'front-delts': [0, 12], 'side-delts': [8, 20], 'rear-delts': [6, 16],
    biceps: [8, 18], triceps: [6, 16],
    quadriceps: [8, 18], hamstring: [6, 16], gluteal: [4, 16], calves: [8, 16],
    abs: [6, 16],
  },
  high: {
    chest: [14, 26], lats: [14, 26], 'upper-back': [10, 22],
    'front-delts': [0, 16], 'side-delts': [12, 26], 'rear-delts': [10, 22],
    biceps: [12, 22], triceps: [10, 20],
    quadriceps: [12, 22], hamstring: [10, 20], gluteal: [8, 20], calves: [12, 20],
    abs: [10, 20],
  },
}

describe('STYLE_RANGES', () => {
  it('states the concrete low/high range for every muscle in every training style', () => {
    expect(STYLE_RANGES).toEqual(EXPECTED_RANGES)
    for (const style of TRAINING_STYLES) {
      for (const [slug, range] of Object.entries(EXPECTED_RANGES[style])) {
        expect(volumeRangeOf({ ...DEF, trainingStyle: style }, slug)).toEqual({ range, edited: false })
      }
    }
  })

  it('covers the same muscles in every training style', () => {
    const keys = style => Object.keys(STYLE_RANGES[style]).sort()
    expect(TRAINING_STYLES).toEqual(['low', 'standard', 'high'])
    expect(keys('low')).toEqual(keys('standard'))
    expect(keys('high')).toEqual(keys('standard'))
  })
})

describe('volumeRangeOf', () => {
  it('starts front delts at 0 in every training style, edited or not', () => {
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'low' }, 'front-delts')).toEqual({ range: [0, 6], edited: false })
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'standard' }, 'front-delts')).toEqual({ range: [0, 12], edited: false })
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'high' }, 'front-delts')).toEqual({ range: [0, 16], edited: false })
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'standard', volumeRanges: { 'front-delts': [5, 14] } }, 'front-delts'))
      .toEqual({ range: [0, 14], edited: true })
  })

  it('uses an edited range at the 0 to 40 bounds, and falls back to the style range outside them', () => {
    expect(volumeRangeOf({ ...DEF, volumeRanges: { chest: [0, 40] } }, 'chest')).toEqual({ range: [0, 40], edited: true })
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'low', volumeRanges: { chest: [4, 41] } }, 'chest'))
      .toEqual({ range: [4, 10], edited: false })
    expect(volumeRangeOf({ ...DEF, trainingStyle: 'low', volumeRanges: { chest: [-1, 10] } }, 'chest'))
      .toEqual({ range: [4, 10], edited: false })
  })
})

describe('validRangeEdit', () => {
  it('accepts edited ranges between 0 and 40 inclusive, level ends included', () => {
    expect(validRangeEdit('chest', [0, 40])).toEqual([0, 40])
    expect(validRangeEdit('chest', [0, 0])).toEqual([0, 0])
    expect(validRangeEdit('chest', [40, 40])).toEqual([40, 40])
  })

  it('rejects edited ranges outside 0 to 40, inverted, or fractional', () => {
    expect(validRangeEdit('chest', [-1, 10])).toBeNull()
    expect(validRangeEdit('chest', [41, 41])).toBeNull()
    expect(validRangeEdit('chest', [10, 41])).toBeNull()
    expect(validRangeEdit('chest', [21, 20])).toBeNull()
    expect(validRangeEdit('chest', [2.5, 9])).toBeNull()
  })

  it('pins the front delts low end to 0 in an edited range', () => {
    expect(validRangeEdit('front-delts', [5, 14])).toEqual([0, 14])
    expect(validRangeEdit('front-delts', [0, 40])).toEqual([0, 40])
  })
})
