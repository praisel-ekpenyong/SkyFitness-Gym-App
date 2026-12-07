import { describe, expect, it } from 'vitest'
import { normalizeState, SCHEMA_VERSION } from './index.js'

const admit = raw => normalizeState(raw, NOW)
import { PROFILE_CLEAN } from './fields.js'

const NOW = new Date(2026, 0, 15, 12).getTime()
const comeIn = unit => normalizeState({ schemaVersion: SCHEMA_VERSION, unit }, NOW).unit

describe('a stored unit is cleaned once on the way in', () => {
  it('reads lbs as lb', () => {
    expect(comeIn('lbs')).toBe('lb')
    expect(comeIn(' LB ')).toBe('lb')
  })

  it('keeps a valid unit', () => {
    expect(comeIn('kg')).toBe('kg')
    expect(comeIn('lb')).toBe('lb')
  })

  it.each([null, 5, '', 'stone', undefined])('turns %s into kg', unit => {
    expect(comeIn(unit)).toBe('kg')
  })
})

describe('admit cleans a unit on the boundary before anything else reads it', () => {
  it('reads lbs as lb', () => {
    expect(admit({ unit: 'lbs' }).unit).toBe('lb')
    expect(admit({ unit: ' LB ' }).unit).toBe('lb')
  })

  it('keeps a valid unit', () => {
    expect(admit({ unit: 'kg' }).unit).toBe('kg')
    expect(admit({ unit: 'lb' }).unit).toBe('lb')
  })

  it.each([null, 5, '', 'stone'])('turns %s into kg', unit => {
    expect(admit({ unit }).unit).toBe('kg')
  })
})

describe('the display-name field cleaner is the one home of the display-name rule', () => {
  it('cleans a name with the one display-name rule', () => {
    expect(PROFILE_CLEAN.displayName('  Alex   Smith  ')).toBe('Alex Smith')
    expect(PROFILE_CLEAN.displayName('x'.repeat(40))).toBe('x'.repeat(24))
    expect(PROFILE_CLEAN.displayName('   ')).toBeNull()
  })

  it.each([null, undefined, 42, {}])('turns %s into null', value => {
    expect(PROFILE_CLEAN.displayName(value)).toBeNull()
  })

  it('cleans a stored or restored name on the way in', () => {
    const comeInName = displayName => normalizeState({ schemaVersion: SCHEMA_VERSION, displayName }, NOW).displayName
    expect(comeInName('  Alex   Smith  ')).toBe('Alex Smith')
    expect(comeInName('   ')).toBeNull()
  })
})
