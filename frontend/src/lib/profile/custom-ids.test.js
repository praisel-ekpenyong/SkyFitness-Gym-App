import { describe, expect, it } from 'vitest'
import { prepareBackup, normalizeState } from './index.ts'

const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)
import { EXDB } from '../exercises.ts'
import { catalogueOf } from '../catalogue.ts'

const BUILT_IN = EXDB[0].id
const OTHER = EXDB[1].id

const clashing = () => ({
  customEx: [
    { id: BUILT_IN, name: 'My press', bodyPart: 'chest', eq: 'custom', custom: true },
    { id: 'cmine', name: 'My row', bodyPart: 'back', eq: 'custom', custom: true },
  ],
  favorites: [BUILT_IN, OTHER],
  routines: [{ id: 'r1', name: 'A', ex: [{ id: BUILT_IN, rowId: 'x', sets: 3 }, { id: OTHER, rowId: 'y', sets: 3 }] }],
  active: {
    id: 'a', entries: [{ id: BUILT_IN, target: { id: BUILT_IN, sets: 1 }, sets: [{ id: 's', done: false }] }],
  },
  workouts: [{
    id: 'w1', date: '2026-01-02', start: 2,
    prs: [BUILT_IN, OTHER],
    entries: [
      { id: BUILT_IN, target: { id: BUILT_IN, sets: 1 }, exercise: { id: BUILT_IN, name: 'My press' }, sets: [{ weight: 60, r: 5, done: true }] },
      { id: OTHER, target: null, sets: [] },
    ],
  }],
})

describe('admit gives a custom exercise that clashes with a built-in a new id', () => {
  it('rewrites every reference to the old id', () => {
    const raw = clashing()
    const S = admit(raw)
    const id = S.customEx[0].id

    expect(id).not.toBe(BUILT_IN)
    expect(S.customEx[0]).toEqual({ ...raw.customEx[0], id })
    expect(S.customEx[1]).toEqual(raw.customEx[1])
    expect(S.favorites).toEqual([id, OTHER])
    expect(S.routines[0].ex.map(e => e.id)).toEqual([id, OTHER])
    expect(S.active.entries[0].id).toBe(id)
    expect(S.active.entries[0].target.id).toBe(id)
    expect(S.workouts[0].prs).toEqual([id, OTHER])
    const [entry, untouched] = S.workouts[0].entries
    expect(entry).toEqual({ ...raw.workouts[0].entries[0], id, target: { id, sets: 1 }, exercise: { id, name: 'My press' } })
    expect(untouched).toEqual(raw.workouts[0].entries[1])
  })

  it('leaves the payload it was given alone', () => {
    const raw = clashing()
    admit(raw)
    expect(raw).toEqual(clashing())
  })

  it('lets the built-in id resolve as the built-in again', () => {
    const S = admit(clashing())
    const cat = catalogueOf(S.customEx)
    expect(cat.get(BUILT_IN).name).toBe(EXDB[0].name)
    expect(cat.get(S.customEx[0].id).name).toBe('My press')
    expect(catalogueOf([]).get(BUILT_IN).name).toBe(EXDB[0].name)
  })

  it('changes nothing on a second admission', () => {
    const once = admit(clashing())
    expect(admit(once)).toEqual(once)
  })

  it('leaves a Profile with no clash unchanged', () => {
    const clean = admit({ ...clashing(), customEx: [{ id: 'cmine', name: 'My row', bodyPart: 'back' }] })
    expect(clean.customEx).toEqual([{ id: 'cmine', name: 'My row', bodyPart: 'back', eq: 'custom' }])
    expect(clean.favorites).toEqual([BUILT_IN, OTHER])
    expect(clean.workouts).toEqual(clashing().workouts)
    expect(clean.routines).toEqual(clashing().routines)
  })

  it('applies on a Restore', () => {
    const { profile: S } = prepareBackup(clashing(), NOW)
    const id = S.customEx[0].id
    expect(id).not.toBe(BUILT_IN)
    expect(S.workouts[0].entries[0].id).toBe(id)
  })

  it('treats a numeric id as the clash it is, whichever type each reference uses', () => {
    const numeric = EXDB.map(ex => ex.id).find(id => String(Number(id)) === id)
    const S = admit({
      customEx: [{ id: Number(numeric), name: 'Mine' }],
      favorites: [Number(numeric), numeric],
      workouts: [{ id: 'w', entries: [{ id: numeric, sets: [] }] }],
    })
    const { id } = S.customEx[0]
    expect(String(id)).not.toBe(numeric)
    expect(S.favorites).toEqual([id, id])
    expect(S.workouts[0].entries[0].id).toBe(id)
  })

  it('gives two customs clashing on the same built-in id the same new id', () => {
    const S = admit({
      customEx: [
        { id: BUILT_IN, name: 'Mine one', bodyPart: 'chest' },
        { id: BUILT_IN, name: 'Mine two', bodyPart: 'back' },
      ],
      favorites: [BUILT_IN],
      workouts: [{ id: 'w', entries: [{ id: BUILT_IN, sets: [] }] }],
    })
    expect(S.customEx[0].id).toBe(S.customEx[1].id)
    expect(S.customEx[0].id).not.toBe(BUILT_IN)
    expect(S.customEx[0].id).toMatch(/^c/)
    expect(S.favorites).toEqual([S.customEx[0].id])
    expect(S.workouts[0].entries[0].id).toBe(S.customEx[0].id)
  })

  it('renames around untidy references without inventing rows for them', () => {
    const S = admit({
      customEx: [{ id: BUILT_IN, name: 'Mine', bodyPart: 'chest' }],
      favorites: 'nope',
      routines: [{ id: 'r', ex: [null, { id: BUILT_IN, sets: 3 }] }],
      active: null,
      workouts: [{
        id: 'w',
        entries: [{ id: BUILT_IN, target: 'junk', exercise: 42, sets: [] }],
      }],
    })
    const id = S.customEx[0].id
    expect(id).not.toBe(BUILT_IN)
    expect(S.favorites).toEqual([])
    expect(S.routines[0].ex.map(e => e.id)).toEqual([id])
    expect(S.active).toBeNull()
    expect(S.workouts[0].entries[0].id).toBe(id)
    expect(S.workouts[0].entries[0].target).toBe('junk')
    expect(S.workouts[0].entries[0].exercise).toBe(42)
    expect(S.workouts[0]).not.toHaveProperty('prs')
    expect(S.workouts[0].id).toBe('w')
  })

  it('does not invent target or exercise keys on an entry that has none', () => {
    const S = admit({
      customEx: [{ id: BUILT_IN, name: 'Mine', bodyPart: 'chest' }],
      workouts: [{ id: 'w2', entries: [{ id: 'other-ex', sets: [] }] }],
    })
    expect(S.workouts[0].entries[0]).not.toHaveProperty('target')
    expect(S.workouts[0].entries[0]).not.toHaveProperty('exercise')
    expect(S.workouts[0].id).toBe('w2')
  })

  it('drops malformed collections and rows, keeping the one custom exercise', () => {
    const S = admit({
      customEx: [null, { id: BUILT_IN, name: 'Mine' }],
      favorites: 'nope',
      routines: [null, { id: 'r', ex: 'no' }],
      workouts: [null, { id: 'w', entries: [null] }],
      active: { entries: null },
    })
    expect(S.customEx).toHaveLength(1)
    expect(S.customEx[0].id).not.toBe(BUILT_IN)
    expect(S.favorites).toEqual([])
    expect(S.routines).toEqual([])
    expect(S.workouts).toHaveLength(1)
    expect(S.workouts[0].entries).toEqual([])
  })
})
