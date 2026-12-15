import { describe, expect, it } from 'vitest'
import {
  EXDB,
  EXIDX,
  mgOf,
  BODYPARTS,
  smOf,
  equipmentOf,
  isCardio,
  isBodyweightEq,
  CATALOGUE_CURATIONS,
} from './exercises.js'

describe('exercise dataset integrity and helpers', () => {
  it('gives every exercise an id, a name, a body part and media files named after its id', () => {
    expect(EXDB.length).toBeGreaterThan(0)
    expect(BODYPARTS.length).toBeGreaterThan(0)

    for (const ex of EXDB) {
      expect(ex.id).toBeTruthy()
      expect(ex.name).toBeTruthy()
      expect(ex.bodyPart).toBeTruthy()
      expect(ex.img).toMatch(/^[0-9]{4}-.+\.jpg$/)
      expect(ex.gif).toMatch(/^[0-9]{4}-.+\.gif$/)
    }
  })

  it('keeps catalogue names free of garbled degree signs in the raw dataset', () => {
    const sledNames = [
      ['0738', 'sled 45° calf press'],
      ['0739', 'sled 45° leg press'],
      ['0740', 'sled 45° leg wide press'],
      ['1464', 'sled 45° leg press (back pov)'],
    ]
    for (const [id, name] of sledNames) {
      expect(EXDB.find(e => e.id === id).name).toBe(name)
      expect(EXIDX[id].name).toBe(name)
    }
    expect(EXDB.filter(e => /[Ѐ-ӿ]/.test(e.name) || e.name.includes('в°')).map(e => e.id)).toEqual([])
  })

  it('enriches secondary muscles with smOf without mutating dataset', () => {
    const row = EXIDX['0027']
    expect(row).toBeDefined()
    const sm = smOf(row)
    expect(sm).toContain('rear deltoids')
    expect(row.sm).toContain('rear deltoids')
    const raw = EXDB.find(e => e.id === '0027')
    expect(raw.sm).not.toContain('rear deltoids')
  })

  it('applies primary muscle and secondary additions through CATALOGUE_CURATIONS without mutating EXDB', () => {
    expect(CATALOGUE_CURATIONS).toBeDefined()

    const hingeCuratedIds = [
      '0085', '1459',
      '0432', '0434', '1009', '1023',
      '1756', '1757', '2805',
      '0115',
    ]

    for (const id of hingeCuratedIds) {
      const indexed = EXIDX[id]
      expect(indexed).toBeDefined()
      expect(indexed.tg).toBe('hamstrings')
      expect(indexed.sm).toContain('glutes')

      const raw = EXDB.find(e => e.id === id)
      expect(raw.tg).toBe('glutes')
      expect(raw.sm).not.toContain('glutes')

      const secondaries = smOf(indexed)
      expect(secondaries).toContain('glutes')
      expect(secondaries).toContain('lower back')
    }

    expect(EXIDX['0116'].tg).toBe('hamstrings')
    expect(smOf(EXIDX['0116'])).toContain('glutes')

    for (const id of ['0027', '0293', '0499', '0861']) {
      expect(EXIDX[id].sm).toContain('rear deltoids')
      expect(smOf(EXIDX[id])).toContain('rear deltoids')
      const raw = EXDB.find(e => e.id === id)
      expect(raw.sm).not.toContain('rear deltoids')
    }

    expect(EXIDX['0085'].sm).toContain('glutes')
    expect(EXIDX['0027'].sm).toContain('rear deltoids')
  })


  it('keeps the built-in index frozen, so no caller can add a custom exercise to it', () => {
    expect(Object.isFrozen(EXIDX)).toBe(true)
    expect(() => { EXIDX['custom-1'] = { id: 'custom-1', name: 'Custom Lift' } }).toThrow(TypeError)
    expect(Object.keys(EXIDX)).toHaveLength(1324)
  })

  it('handles bodyweight and cardio detection correctly', () => {
    const situp = EXIDX['0001']
    expect(isBodyweightEq(situp)).toBe(true)

    const cardioEx = EXIDX['3220']
    expect(isCardio(cardioEx)).toBe(true)
    expect(isCardio({ id: 'c-cardio', tg: 'cardio' })).toBe(true)
    expect(isCardio({ id: 'c-cv', tg: 'cardiovascular system' })).toBe(true)
    expect(isCardio({ id: 'c-bench', tg: 'pectorals', bodyPart: 'chest' })).toBe(false)
  })

  it('sorts and deduplicates equipment with equipmentOf', () => {
    const list = [
      { eq: 'dumbbell' },
      { eq: 'barbell' },
      { eq: 'dumbbell' },
      { eq: 'cable' },
      { eq: 'dumbbell' },
    ]
    expect(equipmentOf(list)).toEqual(['dumbbell', 'barbell', 'cable'])
  })

  it('breaks an equipment tie alphabetically, not in list order, and skips missing equipment', () => {
    expect(equipmentOf([{ eq: 'cable' }, { eq: '' }, {}, { eq: 'barbell' }])).toEqual(['barbell', 'cable'])
    expect(equipmentOf([])).toEqual([])
  })

  it('reads cardio and bodyweight equipment through missing and untidy values', () => {
    expect(isCardio(null)).toBe(false)
    expect(isCardio(undefined)).toBe(false)
    expect(isCardio({ tg: ' Cardio ' })).toBe(true)
    expect(isCardio({ tg: 'CARDIOVASCULAR SYSTEM' })).toBe(true)
    expect(isCardio({})).toBe(false)
    expect(isBodyweightEq(null)).toBe(false)
    expect(isBodyweightEq({})).toBe(false)
  })
})

describe('curated secondary muscles (smOf, mgOf)', () => {
  const raw = id => EXDB.find(e => e.id === id)

  it('drops a removed muscle from the secondaries and adds the curated ones', () => {
    expect(raw('0001').sm).toEqual(['hip flexors', 'lower back'])
    expect(smOf(raw('0001'))).toEqual(['obliques'])
  })

  it('drops a removed main-group muscle', () => {
    expect(raw('0001').mg).toBe('hip flexors')
    expect(mgOf(raw('0001'))).toBeUndefined()
    expect(EXIDX['0001'].mg).toBeUndefined()
  })

  it('matches removals whatever the case or spacing', () => {
    const shouted = { id: '0001', mg: ' Hip Flexors ', sm: ['LOWER BACK', 'abs'] }
    expect(mgOf(shouted)).toBeUndefined()
    expect(smOf(shouted)).toEqual(['abs', 'obliques'])
  })

  it('keeps the main group when no curation removes it', () => {
    expect(mgOf(raw('0085'))).toBe(raw('0085').mg)
    expect(mgOf({ id: 'c-custom', mg: 'hip flexors' })).toBe('hip flexors')
    expect(mgOf({ id: 'c-custom' })).toBeUndefined()
    expect(mgOf(null)).toBeUndefined()
    expect(mgOf(undefined)).toBeUndefined()
  })

  it('leaves an uncurated or custom exercise\'s secondaries as stored', () => {
    expect(smOf({ id: 'c-custom', sm: ['hip flexors', 'lower back'] })).toEqual(['hip flexors', 'lower back'])
    expect(smOf({ id: 'c-custom', sm: 'chest' })).toEqual(['chest'])
    expect(smOf(null)).toEqual([])
  })

  it('deduplicates secondaries and reads a missing or empty list as none', () => {
    expect(smOf({ id: 'c-custom', sm: ['abs', 'abs', 'obliques'] })).toEqual(['abs', 'obliques'])
    expect(smOf({ id: 'c-custom', sm: '' })).toEqual([])
    expect(smOf({ id: 'c-custom' })).toEqual([])
    expect(smOf(undefined)).toEqual([])
  })
})
