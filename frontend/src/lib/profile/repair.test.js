import { describe, expect, it } from 'vitest'
import { SCHEMA_VERSION, normalizeState, prepareBackup } from './index.ts'

const NOW = new Date(2026, 0, 5, 12).getTime()
const workout = (id, sets, extra = {}) => ({ id, date: '2026-01-02', start: 1, entries: [{ id: '0025', sets }], ...extra })
const saved = extra => ({ schemaVersion: SCHEMA_VERSION, routines: [], workouts: [], ...extra })
const boot = raw => normalizeState(raw, NOW)
const restore = raw => prepareBackup(raw, NOW).profile
const firstSet = profile => profile.workouts[0].entries[0].sets[0]

describe.each([['launch', boot], ['Restore', restore]])('effort ratings at %s', (_, admit) => {
  it.each([
    [{ rpe: 0 }, {}],
    [{ rpe: -2 }, {}],
    [{ rpe: 12 }, { rpe: 10 }],
    [{ rir: -1 }, {}],
    [{ rir: 100 }, { rir: 10 }],
    [{ rir: 'x' }, {}],
    [{ rir: Infinity }, {}],
    [{ rir: '2' }, { rir: 2 }],
  ])('reads %o as %o', (stored, expected) => {
    const set = { weight: 60, r: 8, done: true }
    expect(firstSet(admit(saved({ workouts: [workout('w1', [{ ...set, ...stored }])] })))).toEqual({ ...set, ...expected })
  })

  it.each([{ rir: 0 }, { rir: 2.5 }, { rir: 10 }, { rpe: 0.5 }, { rpe: 7.333 }, { rpe: 10 }, { rir: null }])('keeps %o as stored', rating => {
    const set = { weight: 60, r: 8, done: true, ...rating }
    expect(firstSet(admit(saved({ workouts: [workout('w1', [set])] })))).toEqual(set)
  })
})

describe('impossible logged amounts', () => {
  it('blanks a negative weight or rep count and keeps the rest of the set', () => {
    const profile = boot(saved({ workouts: [workout('w1', [
      { weight: -60, r: 8, done: true },
      { weight: 60, r: -5, done: true },
    ])] }))
    expect(profile.workouts[0].entries[0].sets).toEqual([{ r: 8, done: true }, { weight: 60, done: true }])
  })

  it('cleans the sets of an Active workout too', () => {
    const profile = boot(saved({ active: workout('live', [{ id: 's1', weight: -1, r: 5, rir: 100, done: true }], { cur: 0 }) }))
    expect(profile.active.entries[0].sets).toEqual([{ id: 's1', r: 5, rir: 10, done: true }])
  })
})

describe('repeated ids', () => {
  it('keeps both Workouts that share an id, and only the later one gets a new id', () => {
    const push = workout('w1', [{ weight: 60, r: 8, done: true }], { name: 'Push' })
    const pull = workout('w1', [{ weight: 80, r: 5, done: true }], { name: 'Pull', start: 2 })
    const [first, second] = boot(saved({ workouts: [push, pull] })).workouts
    expect(first).toEqual(push)
    expect(second).toEqual({ ...pull, id: second.id })
    expect(second.id).not.toBe('w1')
  })
})

describe('malformed rows inside a workout', () => {
  it('drops a Workout that is not a record instead of failing to open', () => {
    const good = workout('w1', [])
    expect(boot(saved({ workouts: ['x', good, true] })).workouts).toEqual([good])
  })

  it('drops a broken Entry from an Active workout and stays on the same exercise', () => {
    const entry = id => ({ id, sets: [{ id: 's1', done: false }] })
    const profile = boot(saved({ active: { ...workout('live', []), entries: [entry('0025'), null, entry('0043')], cur: 2 } }))
    expect(profile.active.entries).toEqual([entry('0025'), entry('0043')])
    expect(profile.active.cur).toBe(1)
  })
})
