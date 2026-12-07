import { describe, it, expect } from 'vitest'
import { BODY_PARTS } from './body-parts.js'
import { EXDB } from './exercises.js'
import { defaultIncrement } from './progression.js'
import { catalogueOf } from './catalogue.js'

describe('BODY_PARTS', () => {
  it('lists every body part a catalogue exercise uses', () => {
    const missing = [...new Set(EXDB.map(e => e.bodyPart))].filter(bp => !(bp in BODY_PARTS))
    expect(missing).toEqual([])
  })

  it('flags the heavy body parts and nothing else', () => {
    const heavy = Object.keys(BODY_PARTS).filter(bp => BODY_PARTS[bp].heavy).sort()
    expect(heavy).toEqual(['back', 'lower legs', 'upper legs'])
  })

  it('carries no body part the catalogue never uses', () => {
    const used = new Set(EXDB.map(e => e.bodyPart))
    expect(Object.keys(BODY_PARTS).filter(bp => !used.has(bp))).toEqual([])
  })

  it('keeps progression increments: heavy 5kg/10lb, others 2.5kg/5lb', () => {
    const cat = catalogueOf([])
    for (const e of EXDB) {
      const heavy = ['upper legs', 'lower legs', 'back'].includes(e.bodyPart)
      expect(defaultIncrement(e.id, 'kg', cat)).toBe(heavy ? 5 : 2.5)
      expect(defaultIncrement(e.id, 'lb', cat)).toBe(heavy ? 10 : 5)
    }
  })
})
