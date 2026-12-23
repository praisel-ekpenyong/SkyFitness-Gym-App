import { describe, expect, it } from 'vitest'
import { ICON_NAMES } from './components/Icon.jsx'
import { BODY_PARTS } from './lib/body-parts.ts'
import { GLYPH_LABELS } from './lib/glyphs.ts'
import { canonicalMuscle, MUSCLES } from './lib/muscles.ts'

const STORED = {
  muscles: [
    'trapezius', 'front-delts', 'side-delts', 'rear-delts', 'chest', 'upper-back', 'lats', 'serratus',
    'biceps', 'triceps', 'forearm', 'abs', 'obliques', 'lower-back', 'gluteal', 'quadriceps', 'hamstring',
    'adductors', 'hip-flexors', 'calves', 'tibialis',
  ],
  bodyParts: ['neck', 'shoulders', 'chest', 'back', 'upper arms', 'lower arms', 'waist', 'upper legs', 'lower legs', 'cardio'],
  glyphs: [
    'figureStrength', 'arm', 'abs', 'legs', 'pullup', 'dumbbell', 'barbell', 'kettlebell', 'plate', 'machine',
    'figureRun', 'bike', 'swim', 'boxing', 'timer', 'stretch', 'moon', 'heart', 'flame', 'bolt',
  ],
}

/** @type {readonly string[]} */
const drawn = ICON_NAMES

describe('names a lifter\'s Profile stores are append-only', () => {
  it('every muscle ever stored still resolves; a rename keeps an alias and adds an upgrade step', () => {
    expect(STORED.muscles.filter(m => !MUSCLES.includes(canonicalMuscle(m) ?? ''))).toEqual([])
  })

  it('every body part ever stored still exists; a rename adds an upgrade step in lib/profile/upgrades.ts', () => {
    expect(STORED.bodyParts.filter(b => !Object.hasOwn(BODY_PARTS, b))).toEqual([])
  })

  it('every routine glyph ever stored still draws; redraw a glyph, never rename its key', () => {
    expect(STORED.glyphs.filter(g => !drawn.includes(g))).toEqual([])
  })

  it('a new name is pinned here when it ships', () => {
    expect(MUSCLES.filter(m => !STORED.muscles.includes(m))).toEqual([])
    expect(Object.keys(BODY_PARTS).filter(b => !STORED.bodyParts.includes(b))).toEqual([])
    expect(Object.keys(GLYPH_LABELS).filter(g => !STORED.glyphs.includes(g))).toEqual([])
  })
})
