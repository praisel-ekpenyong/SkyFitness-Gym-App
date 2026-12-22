import { describe, it, expect } from 'vitest'
import { parseImport } from './import-csv.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const resolveId = (name) => {
  const parsed = parseImport(`Date,Exercise,Weight,Reps\n2026-08-08,${name},60,5`, builtIns, { unit: 'kg' })
  if (!parsed.workouts.length) return null
  const entry = parsed.workouts[0].entries[0]
  return parsed.customEx.some(c => c.id === entry.id) ? null : entry.id
}

const MAPS = {
  Treadmill: '3666',
  'Goblet Squat': '1760',
  Cycling: '2331',
  'Cable Core Pallof Press': '0979',
  Elliptical: '2141',
  'Stationary Bike': '2138',
}

describe('foreign exercise names resolve to the catalogue', () => {
  for (const [name, id] of Object.entries(MAPS)) {
    it(`maps "${name}" to ${id}`, () => {
      expect(resolveId(name)).toBe(id)
      expect(builtIns.get(id)).toBeTruthy()
    })
  }

  it('keeps the qualified variants distinct', () => {
    expect(resolveId('Kettlebell Goblet Squat')).toBe('0534')
    expect(resolveId('Dumbbell Goblet Squat')).toBe('1760')
  })

  it('ignores word order and case', () => {
    expect(resolveId('Squat (Barbell)')).toBe(resolveId('Barbell Squat'))
  })

  it('leaves the established aliases alone', () => {
    expect(resolveId('Bench Press')).toBe('0025')
    expect(resolveId('Squat')).toBe('0043')
    expect(resolveId('Barbell Row')).toBe('0027')
    expect(resolveId('Deadlift')).toBe('0032')
  })

  it('resolves abbreviation aliases no catalogue name contains', () => {
    expect(resolveId('ohp')).toBe('0091')
    expect(resolveId('rdl')).toBe('0085')
  })

  it('still refuses to guess', () => {
    expect(resolveId('Some Movement I Invented')).toBe(null)
    expect(resolveId('')).toBe(null)
  })
})
