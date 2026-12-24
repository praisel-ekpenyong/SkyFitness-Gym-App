import { describe, expect, it } from 'vitest'
import { queryCatalogue } from './catalogue-query.ts'
import { DEF } from './profile/index.ts'

const first = (search, profile = DEF) => queryCatalogue({ profile, search, ownFirst: true }).rows[0]?.exercise.name

describe('searching with everyday gym words', () => {
  it.each([
    ['pushup', 'push-up'], ['pushups', 'push-up'], ['push up', 'push-up'], ['pullups', 'pull-up'], ['pull ups', 'pull-up'],
    ['benchpress', 'barbell bench press'], ['bench press', 'barbell bench press'], ['deadlift', 'barbell deadlift'],
    ['squat', 'barbell full squat'], ['squats', 'barbell full squat'], ['rdl', 'barbell romanian deadlift'], ['db rdl', 'dumbbell romanian deadlift'],
    ['ohp', 'barbell seated overhead press'], ['skullcrusher', 'barbell reverse grip skullcrusher'],
  ])('%s finds %s first', (search, name) => {
    expect(first(search).toLowerCase()).toBe(name)
  })

  it('puts a lift the lifter already does ahead of an equal match', () => {
    const profile = { ...DEF, workouts: [{ id: 'w', date: '2026-02-01', start: 1, end: 2, name: 'Legs', routineId: null, bw: null, entries: [{ id: '0413', target: { reps: 5 }, sets: [] }] }] }
    expect(first('squat', profile).toLowerCase()).toBe('dumbbell squat')
  })
})
