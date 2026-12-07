import { describe, expect, it } from 'vitest'
import { catalogueOfProfile, exerciseFor, catalogueOf } from './catalogue.js'
import { EXDB, EXIDX } from './exercises.js'

const BUILT_IN = EXDB[0].id
const custom = (id, extra = {}) => ({ id, n: `Mine ${id}`, bp: 'chest', tg: 'pectorals', eq: 'barbell', custom: true, ...extra })

describe('catalogueOfProfile', () => {
  it('reads the Catalogue from a Profile without the caller naming customEx', () => {
    const profile = { customEx: [custom('c1')] }
    expect(catalogueOfProfile(profile)).toBe(catalogueOf(profile.customEx))
    expect(catalogueOfProfile(profile).get('c1')?.n).toBe('Mine c1')
  })

  it('gives the built-ins alone for a nullish Profile or one without customs', () => {
    expect(catalogueOfProfile(null)).toBe(catalogueOf(null))
    expect(catalogueOfProfile(undefined)).toBe(catalogueOfProfile(null))
    expect(catalogueOfProfile({})).toBe(catalogueOfProfile(null))
    expect(catalogueOfProfile({ customEx: 'broken' })).toBe(catalogueOfProfile(null))
    expect(catalogueOfProfile(null).has(BUILT_IN)).toBe(true)
  })
})

describe('catalogueOf', () => {
  it('is memoized on the customEx reference', () => {
    const list = [custom('c1')]
    expect(catalogueOf(list)).toBe(catalogueOf(list))
    expect(catalogueOf([custom('c1')])).not.toBe(catalogueOf(list))
    expect(catalogueOf(null)).toBe(catalogueOf(undefined))
  })

  it('finds built-ins and customs from the custom list alone', () => {
    const cat = catalogueOf([custom('c1')])
    expect(cat.get(BUILT_IN)).toBe(EXIDX[BUILT_IN])
    expect(cat.get('c1')?.n).toBe('Mine c1')
    expect(cat.has('c1')).toBe(true)
    expect(cat.has('nope')).toBe(false)
    expect(catalogueOf([]).has('c1')).toBe(false)
    expect(cat.has(undefined)).toBe(false)
    expect(cat.has('toString')).toBe(false)
  })

  it('lets a custom exercise shadow a built-in of the same id', () => {
    expect(catalogueOf([custom(BUILT_IN)]).get(BUILT_IN)?.n).toBe(`Mine ${BUILT_IN}`)
  })

  it('lists customs first, then every built-in', () => {
    const all = catalogueOf([custom('c1')]).all()
    expect(all[0].id).toBe('c1')
    expect(all).toHaveLength(EXDB.length + 1)
  })

  describe('name', () => {
    const cat = catalogueOf([custom('c1')])
    it('reads "Unknown exercise" for a bare id it cannot find', () => {
      expect(cat.name('gone')).toBe('Unknown exercise')
      expect(cat.name(BUILT_IN)).toBe(EXIDX[BUILT_IN].n)
      expect(cat.name('c1')).toBe('Mine c1')
    })
    it('reads the raw id for an entry it cannot find', () => {
      expect(cat.name({ id: 'gone' })).toBe('gone')
    })
    it("prefers the frozen name, then the entry's own, then the catalogue's", () => {
      expect(cat.name({ id: 'c1', n: 'Own', muscleSnapshot: { n: 'Frozen' } })).toBe('Frozen')
      expect(cat.name({ id: 'c1', n: 'Own' })).toBe('Own')
      expect(cat.name({ id: BUILT_IN })).toBe(EXIDX[BUILT_IN].n)
    })
    it('reads the frozen name before the live custom exercise, so a rename does not rewrite history', () => {
      const renamed = catalogueOf([custom('c-fly', { n: 'Renamed fly' })])
      expect(renamed.name({ id: 'c-fly', n: 'Own name', muscleSnapshot: { n: 'Cable fly' } })).toBe('Cable fly')
      expect(renamed.name({ id: 'c-fly', n: 'Fly as logged' })).toBe('Fly as logged')
    })
    it("reads a routine target's name, then the embedded exercise", () => {
      expect(cat.name({ id: 'gone', target: { name: 'Target name' } })).toBe('Target name')
      expect(cat.name({ id: 'gone', exercise: { id: 'gone', n: 'Embedded' } })).toBe('Embedded')
    })
  })

  it('classifies cardio and bodyweight by id or exercise', () => {
    const cat = catalogueOf([custom('run', { tg: 'cardio' }), custom('dip', { eq: 'body weight' })])
    expect(cat.isCardio('run')).toBe(true)
    expect(cat.isCardio({ tg: 'cardiovascular system' })).toBe(true)
    expect(cat.isCardio('dip')).toBe(false)
    expect(cat.isCardio('gone')).toBe(false)
    expect(cat.isBodyweight('dip')).toBe(true)
    expect(cat.isBodyweight(custom('x', { eq: 'body weight' }))).toBe(true)
    expect(cat.isBodyweight('run')).toBe(false)
  })

  it('stands in an Unknown exercise for an id it cannot find', () => {
    const builtIns = catalogueOf([])
    expect(builtIns.getOrUnknown('0001').n).toBe('3/4 sit-up')
    const unknown = builtIns.getOrUnknown('unknown-999')
    expect(unknown.id).toBe('unknown-999')
    expect(unknown.missing).toBe(true)
    expect(unknown.n).toBe('Unknown exercise')
  })

  describe('exerciseFor', () => {
    const cat = catalogueOf([custom('c1')])
    it("resolves an entry's id, a custom one included", () => {
      expect(exerciseFor({ id: BUILT_IN, sets: [] }, cat)).toBe(EXIDX[BUILT_IN])
      expect(exerciseFor({ id: 'c1' }, cat)?.n).toBe('Mine c1')
    })
    it("falls back to the entry's embedded exercise, then the entry itself", () => {
      const embedded = { id: 'gone', n: 'Embedded' }
      expect(exerciseFor({ id: 'gone', exercise: embedded }, cat)).toBe(embedded)
      const bare = { id: 'gone', tg: 'pectorals' }
      expect(exerciseFor(bare, cat)).toBe(bare)
      expect(exerciseFor(null, cat)).toBeNull()
    })
  })
})
