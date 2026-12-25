import { describe, expect, it } from 'vitest'
import { prepareBackup, SCHEMA_VERSION } from './index.ts'
import { catalogueOfProfile } from '../catalogue.ts'

const NOW = new Date(2026, 0, 5, 12).getTime()

const blank = extra => ({ workouts: [], routines: [], ...extra })

describe('prepareBackup refuses a file Sky cannot read', () => {
  it('refuses a backup from a newer Sky with the existing message', () => {
    expect(() => prepareBackup({ ...blank(), schemaVersion: SCHEMA_VERSION + 1 }, NOW))
      .toThrow(/newer version of Sky/)
  })

  it('refuses a payload that is not shaped like a backup', () => {
    for (const raw of [null, undefined, 'x', [], {}, { workouts: [] }, { routines: [] }]) {
      expect(() => prepareBackup(raw, NOW), JSON.stringify(raw)).toThrow('isn’t a Sky backup')
    }
  })
})

describe('prepareBackup projects the file onto the keys a Restore copies', () => {
  it('keeps the restored keys and drops the Active workout and unknown keys', () => {
    const raw = {
      ...blank(),
      unit: 'lb',
      displayName: 'Sky',
      active: { id: 'never', entries: [] },
      junk: true,
      streakRule: 'strict',
      showRir: true,
    }
    const { profile } = prepareBackup(raw, NOW)
    expect(profile.unit).toBe('lb')
    expect(profile.displayName).toBe('Sky')
    expect(profile.active).toBeNull()
    expect(profile).not.toHaveProperty('junk')
    expect(profile.streakRule).toBe('strict')
    expect(profile.effort).toBe('rir')
    expect(profile).not.toHaveProperty('showRir')
  })

  it('leaves the parsed file alone', () => {
    const raw = { ...blank(), unit: 'lb', active: { id: 'a', entries: [] } }
    prepareBackup(raw, NOW)
    expect(raw).toEqual({ workouts: [], routines: [], unit: 'lb', active: { id: 'a', entries: [] } })
  })
})

describe('prepareBackup reports the rows admit dropped', () => {
  it('drops a null custom exercise and weigh-in, and the Catalogue reads the result', () => {
    const raw = {
      ...blank(),
      customEx: [null, { id: 'cx-mine', name: 'Cable thing' }],
      bodyweight: [null, { date: '2026-01-01', weight: 80 }],
    }
    const { profile, skipped, droppedByCollection } = prepareBackup(raw, NOW)
    expect(profile.customEx).toEqual([{ id: 'cx-mine', name: 'Cable thing', bodyPart: '', eq: 'custom' }])
    expect(profile.bodyweight).toEqual([{ date: '2026-01-01', weight: 80 }])
    expect(skipped).toBe(2)
    expect(droppedByCollection).toEqual({ customEx: 1, bodyweight: 1 })
    expect(catalogueOfProfile(profile).get('cx-mine').name).toBe('Cable thing')
  })

  it('drops Week schedule and Day override rows that name no Routine, and a Favorite that is not an id', () => {
    const raw = {
      ...blank(),
      routines: [{ id: 'r-push', name: 'Push', ex: [] }],
      week: { 1: 'r-push', 2: 'r-gone' },
      dayPlan: { '2026-01-05': 'r-push', '2026-01-06': 'r-gone', '2026-01-07': 'rest' },
      favorites: ['ex-push', {}],
    }
    const { profile, skipped, droppedByCollection } = prepareBackup(raw, NOW)
    expect(profile.week).toEqual({ 1: 'r-push' })
    expect(profile.dayPlan).toEqual({ '2026-01-05': 'r-push', '2026-01-07': 'rest' })
    expect(profile.favorites).toEqual(['ex-push'])
    expect(skipped).toBe(3)
    expect(droppedByCollection).toEqual({ week: 1, dayPlan: 1, favorites: 1 })
  })

  it('counts nothing for collections and rows that are not lists or records', () => {
    const untidy = prepareBackup({
      ...blank(),
      week: 'nope',
      dayPlan: ['2026-01-05'],
      bodyweight: 'abc',
      favorites: {},
    }, NOW)
    expect(untidy.profile.week).toEqual({})
    expect(untidy.profile.dayPlan).toEqual({})
    expect(untidy.droppedByCollection).toEqual({})
    expect(untidy.skipped).toBe(0)

    const good = { id: 'w-good', entries: [{ id: 'ex-push', sets: [] }] }
    const result = prepareBackup({ ...blank(), workouts: [null, good, { id: 'w-bad', entries: 'no' }] }, NOW)
    expect(result.profile.workouts.map(w => w.id)).toEqual(['w-good'])
    expect(result.droppedByCollection).toEqual({ workouts: 2 })
    expect(result.skipped).toBe(2)
  })

  it('counts a dropped Workout, Entry, Routine and Routine exercise once each', () => {
    const goodWorkout = {
      id: 'w-good', date: '2026-01-01', start: 1, end: 2, name: 'Push',
      entries: [{ id: 'ex-push', sets: [] }],
    }
    const raw = {
      ...blank(),
      workouts: [goodWorkout, { id: 'w-bad' }, { id: 'w-mixed', entries: [{ id: 'ex-pull', sets: [] }, null, {}] }],
      routines: [{ id: 'r-good', name: 'Push', ex: [{ id: 'ex-push' }, null, {}] }, { id: 'r-bad' }],
    }
    const { profile, skipped, droppedByCollection } = prepareBackup(raw, NOW)
    expect(profile.workouts.map(w => w.id).sort()).toEqual(['w-good', 'w-mixed'])
    expect(profile.workouts.find(w => w.id === 'w-mixed').entries).toHaveLength(1)
    expect(profile.routines.map(r => r.id)).toEqual(['r-good'])
    expect(profile.routines[0].ex).toHaveLength(1)
    expect(droppedByCollection).toEqual({ workouts: 1, entries: 2, routines: 1, routineExercises: 2 })
    expect(skipped).toBe(6)
  })
})
