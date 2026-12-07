import { describe, expect, it } from 'vitest'
import { sanitizeRestorePayload, normalizeState } from './index.js'

const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)
import { EXDB } from '../exercises.js'
import { catalogueOf } from '../catalogue.js'

const BUILT_IN = EXDB[0].id
const OTHER = EXDB[1].id

const clashing = () => ({
  customEx: [
    { id: BUILT_IN, n: 'My press', bp: 'chest', eq: 'custom', custom: true },
    { id: 'cmine', n: 'My row', bp: 'back', eq: 'custom', custom: true },
  ],
  favorites: [BUILT_IN, OTHER],
  exWeights: { [BUILT_IN]: { w: 100 }, [OTHER]: { w: 50 } },
  routines: [{ id: 'r1', name: 'A', ex: [{ id: BUILT_IN, rowId: 'x', sets: 3 }, { id: OTHER, rowId: 'y', sets: 3 }] }],
  active: {
    id: 'a', entries: [{ id: BUILT_IN, target: { id: BUILT_IN, sets: 1 }, sets: [{ id: 's', done: false }] }],
  },
  workouts: [{
    id: 'w1', d: '2026-01-02', start: 2,
    prs: [BUILT_IN, OTHER],
    entries: [
      { id: BUILT_IN, target: { id: BUILT_IN, sets: 1 }, exercise: { id: BUILT_IN, n: 'My press' }, sets: [{ w: 60, r: 5, done: true }] },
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
    expect(S.exWeights).toEqual({ [id]: { w: 100 }, [OTHER]: { w: 50 } })
    expect(S.routines[0].ex.map(e => e.id)).toEqual([id, OTHER])
    expect(S.active.entries[0].id).toBe(id)
    expect(S.active.entries[0].target.id).toBe(id)
    expect(S.workouts[0].prs).toEqual([id, OTHER])
    const [entry, untouched] = S.workouts[0].entries
    expect(entry).toEqual({ ...raw.workouts[0].entries[0], id, target: { id, sets: 1 }, exercise: { id, n: 'My press' } })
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
    expect(cat.get(BUILT_IN).n).toBe(EXDB[0].n)
    expect(cat.get(S.customEx[0].id).n).toBe('My press')
    expect(catalogueOf([]).get(BUILT_IN).n).toBe(EXDB[0].n)
  })

  it('changes nothing on a second admission', () => {
    const once = admit(clashing())
    expect(admit(once)).toEqual(once)
  })

  it('leaves a Profile with no clash unchanged', () => {
    const clean = admit({ ...clashing(), customEx: [{ id: 'cmine', n: 'My row', bp: 'back' }] })
    expect(clean.customEx).toEqual([{ id: 'cmine', n: 'My row', bp: 'back' }])
    expect(clean.favorites).toEqual([BUILT_IN, OTHER])
    expect(clean.workouts).toEqual(clashing().workouts)
    expect(clean.routines).toEqual(clashing().routines)
  })

  it('applies on a Restore', () => {
    const { clean } = sanitizeRestorePayload({ ...clashing(), active: null })
    const S = normalizeState(clean, Date.now())
    const id = S.customEx[0].id
    expect(id).not.toBe(BUILT_IN)
    expect(S.workouts[0].entries[0].id).toBe(id)
    expect(S.exWeights[id]).toEqual({ w: 100 })
  })

  it('treats a numeric id as the clash it is, whichever type each reference uses', () => {
    const numeric = EXDB.map(ex => ex.id).find(id => String(Number(id)) === id)
    const S = admit({
      customEx: [{ id: Number(numeric), n: 'Mine' }],
      favorites: [Number(numeric), numeric],
      workouts: [{ id: 'w', entries: [{ id: numeric, sets: [] }] }],
    })
    const { id } = S.customEx[0]
    expect(String(id)).not.toBe(numeric)
    expect(S.favorites).toEqual([id, id])
    expect(S.workouts[0].entries[0].id).toBe(id)
  })

  it('tolerates malformed collections and rows', () => {
    const S = admit({
      customEx: [null, { id: BUILT_IN, n: 'Mine' }],
      favorites: 'nope',
      routines: [null, { id: 'r', ex: 'no' }],
      workouts: [null, { id: 'w', entries: [null] }],
      active: { entries: null },
    })
    expect(S.customEx[1].id).not.toBe(BUILT_IN)
    expect(S.customEx[0]).toBeNull()
    expect(S.favorites).toEqual([])
  })
})
