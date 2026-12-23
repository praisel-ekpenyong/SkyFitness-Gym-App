import { describe, it, expect } from 'vitest'
import { toggleFavorite, deleteCustomEx, upsertCustomEx, isUsedByActiveWorkout } from './catalogue-writes.ts'
import { isCleanCustomExercise } from './profile/normalize.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const custom = () => ({ id: 'ex-fly', name: 'Homemade fly', bodyPart: 'chest', custom: true })

const baseState = () => ({
  schemaVersion: SCHEMA_VERSION,
  workouts: [
    {
      date: '2026-01-04',
      entries: [
        { id: '0025', sets: [{ weight: 60, r: 8, done: true }] },
        { id: 'ex-fly', sets: [{ weight: 0, r: 12, done: true }] }
      ]
    },
    {
      date: '2026-01-10',
      entries: [{ id: 'ex-fly', sets: [{ weight: 5, r: 10, done: true }], name: 'old stale name', muscleSnapshot: { name: 'keep me' } }]
    }
  ],
  customEx: [custom(), { id: 'ex-row', name: 'Row custom', bodyPart: 'back', custom: true }],
  routines: [
    { id: 'r-push', ex: [{ id: '0025' }, { id: 'ex-fly' }] },
    { id: 'r-pair', ex: [{ id: '0047', group: 'ss-1' }, { id: 'ex-fly', group: 'ss-1' }, { id: '0085' }] }
  ],
  exWeights: { 'ex-fly': { weight: 22.5, date: '2026-01-10' }, '0025': { weight: 100 } },
  favorites: ['ex-fly', '0025'],
  week: { 1: 'r-push', 3: 'r-pair' },
  dayPlan: { '2026-01-12': 'r-pair' }
})

describe('toggleFavorite', () => {
  it('stars an exercise and returns the new state', () => {
    const S = { favorites: [] }
    expect(toggleFavorite(S, '0025')).toBe(true)
    expect(S.favorites).toEqual(['0025'])
  })

  it('unstars an exercise that is starred and keeps the rest in order', () => {
    const S = { favorites: ['0025', 'ex-fly', '0047'] }
    expect(toggleFavorite(S, 'ex-fly')).toBe(false)
    expect(S.favorites).toEqual(['0025', '0047'])
  })

  it('reads a missing list as empty rather than throwing', () => {
    const S = {}
    expect(toggleFavorite(S, 'ex-fly')).toBe(true)
    expect(S.favorites).toEqual(['ex-fly'])
  })
})

describe('deleteCustomEx — the delete cascade', () => {
  it('leaves a finished Workout\'s name and muscles as trained when a renamed exercise is deleted', () => {
    const S = baseState()
    const trained = { id: 'ex-fly', sets: [{ weight: 5, r: 10, done: true }], muscleSnapshot: { name: 'Cable fly', bodyPart: 'chest', muscleWeights: { chest: 1 } } }
    S.workouts.push({ date: '2026-01-11', entries: [trained] })
    const before = structuredClone(trained)

    const res = deleteCustomEx(S, { ...custom(), name: 'Renamed fly', tg: 'lats' })

    expect(res).toEqual({ ok: true, reason: null })
    expect(S.workouts[2].entries[0]).toEqual(before)
    expect(S.workouts[1].entries[0]).toEqual({ id: 'ex-fly', sets: [{ weight: 5, r: 10, done: true }], name: 'old stale name', muscleSnapshot: { name: 'keep me' } })
  })

  it('gives an Entry with no name of any kind the exercise\'s name, and no muscle snapshot', () => {
    const S = baseState()
    deleteCustomEx(S, custom())

    const unnamed = S.workouts[0].entries.find(e => e.id === 'ex-fly')
    expect(unnamed.name).toBe('Homemade fly')
    expect(unnamed).not.toHaveProperty('muscleSnapshot')
  })

  it('gives the exercise name to an Entry whose snapshot carries no name', () => {
    const S = baseState()
    S.workouts[0].entries[1].muscleSnapshot = { bodyPart: 'chest' }
    S.workouts[0].entries.push({ id: 'ex-fly', sets: [], muscleSnapshot: { name: '' } })
    deleteCustomEx(S, custom())
    expect(S.workouts[0].entries[1].name).toBe('Homemade fly')
    expect(S.workouts[0].entries[2].name).toBe('Homemade fly')
    expect(S.workouts[0].entries[0]).not.toHaveProperty('name')
  })

  it('keeps an Entry\'s own name when it has no frozen name', () => {
    const S = baseState()
    S.workouts[0].entries[1].name = 'Fly as logged'
    deleteCustomEx(S, custom())

    expect(S.workouts[0].entries[1].name).toBe('Fly as logged')
  })

  it('sweeps the exercise out of customEx, each routine and favorites, and leaves the legacy exWeights alone', () => {
    const S = baseState()
    deleteCustomEx(S, custom())

    expect(S.customEx.map(x => x.id)).toEqual(['ex-row'])
    expect(S.routines[0].ex.map(e => e.id)).toEqual(['0025'])
    expect(Object.keys(S.exWeights)).toEqual(['ex-fly', '0025'])
    expect(S.favorites).toEqual(['0025'])
  })

  it('dissolves the lone superset tag the sweep strands on the partner entry', () => {
    const S = baseState()
    const r = S.routines[1]
    deleteCustomEx(S, custom())

    expect(r.ex[0]).toEqual({ id: '0047' })
    expect(r.ex[1].id).toBe('0085')
    expect(r.ex.some(e => e.group)).toBe(false)
  })

  it('leaves the schedule untouched when a routine loses the entry', () => {
    const S = baseState()
    deleteCustomEx(S, custom())
    expect(S.week).toEqual({ 1: 'r-push', 3: 'r-pair' })
    expect(S.dayPlan).toEqual({ '2026-01-12': 'r-pair' })
  })

  it('refuses while the Active workout holds the exercise and mutates nothing', () => {
    const S = baseState()
    S.active = { entries: [{ id: '0025' }, { id: 'ex-fly', sets: [{ weight: 0, r: 12, done: false }] }] }
    const before = JSON.stringify(S)
    const res = deleteCustomEx(S, custom())

    expect(res).toEqual({ ok: false, reason: 'active' })
    expect(JSON.stringify(S)).toBe(before)
  })

  it('tolerates a sparse state — missing collections read as empty', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: undefined, workouts: undefined, routines: undefined, favorites: undefined }
    expect(() => deleteCustomEx(S, custom())).not.toThrow()
    expect(S.customEx).toEqual([])
    expect(S.favorites).toEqual([])
    expect('exWeights' in S).toBe(false)
  })
})

describe("upsertCustomEx — the form's store write", () => {
  it('edits the found entry in place, touching exactly the five fields', () => {
    const S = {
      schemaVersion: SCHEMA_VERSION,
      customEx: [
        { id: 'ex-c', name: 'Old name', tg: 'chest', sm: ['triceps'], bodyPart: 'chest', desc: 'old', eq: 'custom', custom: true },
        { id: 'ex-other', name: 'Untouched', tg: 'abs', sm: [], bodyPart: 'waist', eq: 'custom', custom: true }
      ]
    }
    const entry = S.customEx[0]
    const res = upsertCustomEx(S, { id: 'ex-c', name: 'New name', tg: 'abs', sm: ['obliques'], desc: 'cues' }, isCleanCustomExercise)

    expect(res).toBe('ex-c')
    expect(S.customEx[0]).toBe(entry)
    expect(entry.name).toBe('New name')
    expect(entry.tg).toBe('abs')
    expect(entry.sm).toEqual(['obliques'])
    expect(entry.desc).toBe('cues')
    expect(entry.bodyPart).toBe('waist')
    expect(entry.eq).toBe('custom')
    expect(entry.custom).toBe(true)
    expect(S.customEx[1]).toEqual({ id: 'ex-other', name: 'Untouched', tg: 'abs', sm: [], bodyPart: 'waist', eq: 'custom', custom: true })
    expect(S.customEx).toHaveLength(2)
  })

  it('writes nothing for a stale id (entry already deleted elsewhere)', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [{ id: 'ex-other', name: 'Stays', tg: 'abs', sm: [], bodyPart: 'waist', eq: 'custom', custom: true }] }
    const before = JSON.stringify(S)
    const res = upsertCustomEx(S, { id: 'ex-gone', name: 'Whatever', tg: 'chest', sm: [], desc: '' }, isCleanCustomExercise)

    expect(JSON.stringify(S)).toBe(before)
    expect(res).toBe('ex-gone')
  })

  it('appends the exact record shape on create and returns the fresh id', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [{ id: 'ex-c', name: 'Existing custom', tg: 'chest', sm: [], bodyPart: 'chest', eq: 'custom', custom: true }] }
    const res = upsertCustomEx(S, { id: null, name: 'Nordic curl', tg: 'hamstring', sm: ['gluteal'], desc: 'slow eccentric' }, isCleanCustomExercise)

    expect(S.customEx).toHaveLength(2)
    const created = S.customEx[1]
    expect(created.name).toBe('Nordic curl')
    expect(created.tg).toBe('hamstring')
    expect(created.sm).toEqual(['gluteal'])
    expect(created.desc).toBe('slow eccentric')
    expect(created.id).toMatch(/^c./)
    expect(created.bodyPart).toBe('upper legs')
    expect(created.eq).toBe('custom')
    expect(created.custom).toBe(true)
    expect(res).toBe(created.id)
  })

  it('mints a fresh id per create, never reusing one', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [] }
    const a = upsertCustomEx(S, { id: null, name: 'One', tg: 'chest', sm: [], desc: '' }, isCleanCustomExercise)
    const b = upsertCustomEx(S, { id: null, name: 'Two', tg: 'chest', sm: [], desc: '' }, isCleanCustomExercise)
    expect(a).not.toBe(b)
    expect(S.customEx.map(x => x.id)).toEqual([a, b])
  })

  it('creates when there is no customEx list yet — a hand-made state cannot break the save', () => {
    const S = {}
    const res = upsertCustomEx(S, { id: null, name: 'First ever', tg: 'cardio', sm: [], desc: '' }, isCleanCustomExercise)

    expect(Array.isArray(S.customEx)).toBe(true)
    expect(S.customEx[0].bodyPart).toBe('cardio')
    expect(res).toBe(S.customEx[0].id)
  })
})

describe('isUsedByActiveWorkout', () => {
  it('is true only when the Active workout has an entry for the exercise', () => {
    const S = { active: { entries: [{ id: 'a' }] } }
    expect(isUsedByActiveWorkout(S, 'a')).toBe(true)
    expect(isUsedByActiveWorkout(S, 'b')).toBe(false)
    expect(isUsedByActiveWorkout({ active: null }, 'a')).toBe(false)
    expect(isUsedByActiveWorkout({}, 'a')).toBe(false)
    expect(isUsedByActiveWorkout({ active: {} }, 'a')).toBe(false)
  })
})

describe('catalogue writes through untidy drafts and states', () => {
  it('keeps the stored body part when an edit names no target muscle', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [{ id: 'ex-c', name: 'Old', tg: 'pectorals', sm: [], bodyPart: 'chest', eq: 'custom', custom: true }] }
    upsertCustomEx(S, { id: 'ex-c', name: 'New', tg: undefined, sm: [], desc: '' }, isCleanCustomExercise)
    expect(S.customEx[0].bodyPart).toBe('chest')
    expect(S.customEx[0]).not.toHaveProperty('tg')
  })

  it('creates a fresh exercise for an empty-string id rather than editing nothing', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [] }
    const res = upsertCustomEx(S, { id: '', name: 'First', tg: 'chest', sm: [], desc: '' }, isCleanCustomExercise)
    expect(S.customEx).toHaveLength(1)
    expect(res).toBe(S.customEx[0].id)
    expect(res).not.toBe('')
  })

  it('tolerates a finished Workout with no entries when deleting a custom exercise', () => {
    const S = { schemaVersion: SCHEMA_VERSION, customEx: [custom()], workouts: [{}], routines: [], favorites: [] }
    expect(deleteCustomEx(S, custom())).toEqual({ ok: true, reason: null })
    expect(S.customEx).toEqual([])
  })
})
