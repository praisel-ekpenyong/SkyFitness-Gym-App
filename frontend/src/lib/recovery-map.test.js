import { describe, expect, it } from 'vitest'
import { fatigueOf, strengthOf, fatigueStateOf } from './recovery.js'
import { FATIGUE_LEVELS, STRENGTH_LEVELS } from '../components/BodyMap.jsx'
import { levelsOf } from './muscles.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])

describe('production recovery view selectors', () => {
  it('preserves the relative balance scale when no thresholds are supplied', () => {
    const levels = levelsOf({ chest: 10, biceps: 5 })
    expect(levels.chest).toBe(4)
    expect(levels.biceps).toBe(2)
  })

  it('uses the production fatigue selector at both approved boundaries', () => {
    expect(fatigueStateOf(0.2499)).toBe('ready')
    expect(fatigueStateOf(0.25)).toBe('recovering')
    expect(fatigueStateOf(0.5)).toBe('recovering')
    expect(fatigueStateOf(0.5001)).toBe('fatigued')
    expect(fatigueStateOf(null)).toBe('ready')
    expect(fatigueStateOf(undefined)).toBe('ready')
    expect(fatigueStateOf(NaN)).toBe('ready')
  })

  it('renders Fatigue bands on the canonical bucket stops rather than relative to the map maximum', () => {
    const levels = levelsOf({
      chest: 0.25,
      biceps: 0.6,
      triceps: 0.1,
    }, FATIGUE_LEVELS)
    expect(levels.chest).toBe(2)
    expect(levels.biceps).toBe(4)
    expect(levels.triceps).toBe(0)
  })

  it('Fatigue Muscle map shade and inspector label agree at the canonical boundaries', () => {
    const probes = [
      { value: 0.2499, label: 'ready', levels: [0, 1] },
      { value: 0.25, label: 'recovering', levels: [2, 3] },
      { value: 0.5, label: 'recovering', levels: [2, 3] },
      { value: 0.5001, label: 'fatigued', levels: [4] },
    ]
    for (const { value, label, levels } of probes) {
      expect(fatigueStateOf(value)).toBe(label)
      expect(levels).toContain(levelsOf({ chest: value }, FATIGUE_LEVELS).chest)
    }
  })

  it('renders strength on fixed .5-to-1 bands with full retention at l4', () => {
    const levels = levelsOf({ chest: 0.9, biceps: 1, triceps: 0.5 }, STRENGTH_LEVELS)
    expect(levels.chest).toBe(3)
    expect(levels.biceps).toBe(4)
    expect(levels.triceps).toBe(0)
  })

  it('keeps selectors tied to the same render-time clock', () => {
    const now = Date.UTC(2026, 0, 22)
    const workout = { start: now - 15 * 86400000, d: '2026-01-07', entries: [] }
    expect(strengthOf([workout], now, builtIns).chest).toBe(0.5)
    expect(fatigueOf([workout], now, builtIns).chest).toBe(0)
    expect(strengthOf([workout], now + 7 * 86400000, builtIns).chest).toBe(0.5)
  })
})
