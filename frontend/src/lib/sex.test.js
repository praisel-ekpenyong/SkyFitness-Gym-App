import { describe, it, expect } from 'vitest'
import { cleanSex } from './sex.js'

describe('cleanSex', () => {
  it('keeps a stored male or female', () => {
    expect(cleanSex('male')).toBe('male')
    expect(cleanSex('female')).toBe('female')
  })

  it('reads anything else as no sex, so a stored Profile never carries an unknown value', () => {
    expect(cleanSex('other')).toBeNull()
    expect(cleanSex('Male')).toBeNull()
    expect(cleanSex('')).toBeNull()
    expect(cleanSex(null)).toBeNull()
    expect(cleanSex(undefined)).toBeNull()
    expect(cleanSex(5)).toBeNull()
  })
})
