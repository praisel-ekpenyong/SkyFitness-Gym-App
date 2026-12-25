import { describe, expect, it } from 'vitest'
import { normalizeState, SCHEMA_VERSION } from './index.ts'

const admit = raw => normalizeState(raw, NOW)
import { PROFILE_CLEAN, cleanProfileFields } from './fields.ts'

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

describe('the remaining field cleaners on the way in', () => {
  it('keeps a known accent and falls back to lime for an unknown one', () => {
    expect(PROFILE_CLEAN.accent('sky')).toBe('sky')
    expect(PROFILE_CLEAN.accent('teal')).toBe('teal')
    expect(PROFILE_CLEAN.accent('nope')).toBe('lime')
    expect(PROFILE_CLEAN.accent(5)).toBe('lime')
    expect(normalizeState({ schemaVersion: SCHEMA_VERSION, accent: 'violet' }, NOW).accent).toBe('violet')
    expect(normalizeState({ schemaVersion: SCHEMA_VERSION, accent: 'nope' }, NOW).accent).toBe('lime')
  })

  it('keeps sex and training style only when known, and cleans volume ranges', () => {
    expect(PROFILE_CLEAN.sex('female')).toBe('female')
    expect(PROFILE_CLEAN.sex('other')).toBeNull()
    expect(PROFILE_CLEAN.trainingStyle('high')).toBe('high')
    expect(PROFILE_CLEAN.trainingStyle('nope')).toBe('standard')
    expect(PROFILE_CLEAN.volumeRanges({ chest: [1, 2] })).toEqual({ chest: [1, 2] })
    expect(PROFILE_CLEAN.volumeRanges('nope')).toEqual({})
  })

  it('cleans birthYear against the clock it was given', () => {
    const comeInYear = birthYear => normalizeState({ schemaVersion: SCHEMA_VERSION, birthYear }, NOW).birthYear
    expect(comeInYear(1990)).toBe(1990)
    expect(comeInYear(2026)).toBe(2026)
    expect(comeInYear(2027)).toBeNull()
    expect(cleanProfileFields({ birthYear: 1990 }, NOW).birthYear).toBe(1990)
  })

  it('cleans a missing Profile to the shipped defaults', () => {
    const cleaned = cleanProfileFields(null, NOW)
    expect(Object.keys(cleaned).sort()).toEqual(Object.keys(PROFILE_CLEAN).sort())
    expect(cleaned.unit).toBe('kg')
    expect(cleaned.restSec).toBe(90)
    expect(cleaned.theme).toBe('dark')
    expect(cleaned.accent).toBe('lime')
    expect(cleaned.displayName).toBeNull()
    expect(cleanProfileFields(undefined, NOW).unit).toBe('kg')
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

describe('the rules for fields that screens set', () => {
  const comeInField = (key, value) => normalizeState({ schemaVersion: SCHEMA_VERSION, [key]: value }, NOW)[key]

  it.each([null, 'none', 'rir', 'rpe'])('keeps effort %s', value => {
    expect(comeInField('effort', value)).toBe(value)
  })

  it.each(['junk', 'RIR', '', 5, false, {}])('turns effort %s into the default', value => {
    expect(comeInField('effort', value)).toBe(null)
  })

  it.each(['full', 'mini'])('keeps gifSize %s', value => {
    expect(comeInField('gifSize', value)).toBe(value)
  })

  it.each(['small', 'MINI', '', null, 5, false])('turns gifSize %s into the default', value => {
    expect(comeInField('gifSize', value)).toBe('full')
  })

  it.each(['male', 'female'])('keeps body %s', value => {
    expect(comeInField('body', value)).toBe(value)
  })

  it.each(['other', 'Female', '', null, 5, false])('turns body %s into the default', value => {
    expect(comeInField('body', value)).toBe('male')
  })

  it.each([true, false])('keeps sound %s', value => {
    expect(comeInField('sound', value)).toBe(value)
  })

  it.each(['false', '', 0, 1, null, {}])('turns sound %s into the default', value => {
    expect(comeInField('sound', value)).toBe(true)
  })

  it.each([[true, true], [false, false], [undefined, true], ['false', true], [0, true], [null, true]])('reads askWeighIn %s as %s', (value, kept) => {
    expect(comeInField('askWeighIn', value)).toBe(kept)
  })

  it.each([true, false])('keeps keepAwake %s', value => {
    expect(comeInField('keepAwake', value)).toBe(value)
  })

  it.each(['false', '', 0, 1, null, {}])('turns keepAwake %s into the default', value => {
    expect(comeInField('keepAwake', value)).toBe(true)
  })

  it.each([null, 0.5, 78, 172.4])('keeps targetW %s', value => {
    expect(comeInField('targetW', value)).toBe(value)
  })

  it.each([-3, 0, NaN, Infinity, '80', false, {}])('turns targetW %s into the default', value => {
    expect(comeInField('targetW', value)).toBe(null)
  })

  it.each([null, 1234, 1791619200000, '2026-10-09', '2026-10-09T08:30:00.000Z', '2028-02-29T23:59+02:00', '0999-03-01'])('keeps lastExport %s', value => {
    expect(comeInField('lastExport', value)).toBe(value)
  })

  it.each(['junk', 'junk 1', '', '12', '2026-02-30', '2026-13-01', '2026-10-09T25:00:00Z', -5, 0, NaN, Infinity, 1e20, true, false, {}])('turns lastExport %s into the default', value => {
    expect(comeInField('lastExport', value)).toBe(null)
  })
})

describe('a stored reminder follows the rules the reminder command uses', () => {
  const load = reminder => normalizeState({ schemaVersion: SCHEMA_VERSION, reminder }, Date.now()).reminder
  const good = { on: true, time: '07:30', tz: 'Europe/London' }

  it.each([
    ['on', 'yes', false], ['on', 1, false], ['time', '25:00', '08:00'], ['time', '', '08:00'],
    ['time', 730, '08:00'], ['tz', '', null], ['tz', 5, null],
  ])('turns a bad %s of %j into its default', (key, value, fallback) => {
    expect(load({ ...good, [key]: value })).toEqual({ ...good, [key]: fallback })
  })

  it.each([good, { on: false, time: '23:59', tz: null }, { on: true, time: '00:00', tz: 'UTC', extra: 1 }])('keeps %j', reminder => {
    expect(load(reminder)).toEqual(reminder)
  })
})
