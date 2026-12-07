import { describe, expect, it } from 'vitest'
import { STYLE_RANGES, TRAINING_STYLES } from './volume-ranges.js'

describe('STYLE_RANGES', () => {
  it('covers the same muscles in every training style', () => {
    const keys = style => Object.keys(STYLE_RANGES[style]).sort()
    expect(TRAINING_STYLES).toEqual(['low', 'standard', 'high'])
    expect(keys('low')).toEqual(keys('standard'))
    expect(keys('high')).toEqual(keys('standard'))
  })
})
