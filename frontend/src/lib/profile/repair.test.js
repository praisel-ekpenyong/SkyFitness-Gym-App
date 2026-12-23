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

  it.each([
    [{ weight: 'x', r: {} }, {}],
    [{ weight: '', r: true }, {}],
    [{ weight: '62,5', r: '8' }, { weight: 62.5, r: 8 }],
    [{ weight: '1.000,5', r: '1.000.000,5' }, { weight: 1000.5, r: 1000000.5 }],
    [{ weight: '62,500', r: '2,500' }, { weight: 62.5, r: 2500 }],
    [{ weight: '2,000', r: '1.000' }, { weight: 2000, r: 1 }],
    [{ weight: '1,000,5', r: '1.000,5 kg' }, {}],
  ])('reads %o as %o', (stored, expected) => {
    expect(firstSet(boot(saved({ workouts: [workout('w1', [{ ...stored, done: true }])] })))).toEqual({ ...expected, done: true })
  })

  it('cleans the sets of an Active workout too', () => {
    const profile = boot(saved({ active: workout('live', [{ id: 's1', weight: -1, r: 5, rir: 100, done: true }], { cur: 0 }) }))
    expect(profile.active.entries[0].sets).toEqual([{ id: 's1', r: 5, rir: 10, done: true }])
  })
})

describe.each([['launch', boot], ['Restore', restore]])('logged times and speeds at %s', (_, admit) => {
  it.each([
    [{ sec: 'abc' }, {}],
    [{ min: 'abc', speed: 'x' }, {}],
    [{ sec: -30, min: -1, speed: -8 }, {}],
    [{ sec: '45', min: '12,5', speed: '8.5' }, { sec: 45, min: 12.5, speed: 8.5 }],
    [{ sec: 0, min: 20, speed: 9.5 }, { sec: 0, min: 20, speed: 9.5 }],
  ])('reads %o as %o and keeps the set', (stored, expected) => {
    expect(firstSet(admit(saved({ workouts: [workout('w1', [{ ...stored, done: true }])] })))).toEqual({ ...expected, done: true })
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

  it('keeps both sets that share an id', () => {
    const first = { id: 's1', weight: 60, r: 8, done: true }
    const second = { id: 's1', weight: 65, r: 6, done: true }
    const sets = boot(saved({ workouts: [workout('w1', [first, second])] })).workouts[0].entries[0].sets
    expect(sets).toEqual([first, { ...second, id: expect.any(String) }])
    expect(sets[1].id).not.toBe('s1')
  })

  it('keeps the Target of an Entry whose row id is repeated', () => {
    const entry = weight => ({ id: '0025', target: { id: '0025', rowId: 'row', sets: 3, reps: 8, weight }, sets: [] })
    const [first, second] = boot(saved({ workouts: [{ ...workout('w1', []), entries: [entry(60), entry(80)] }] })).workouts[0].entries
    expect(first).toEqual(entry(60))
    expect(second.target).toEqual({ ...entry(80).target, rowId: expect.any(String) })
    expect(second.target.rowId).not.toBe('row')
  })

  it('gives a repeated row of a Routine its own row id, so a workout started from it is sound', () => {
    const row = { id: '0025', rowId: 'row', sets: 3 }
    const [first, second] = boot(saved({ routines: [{ id: 'r1', name: 'Push', ex: [row, row] }] })).routines[0].ex
    expect(first).toEqual(row)
    expect(second).toEqual({ ...row, rowId: expect.any(String) })
    expect(second.rowId).not.toBe('row')
  })
})

describe('malformed rows inside a workout', () => {
  it('drops a Workout that is not a record instead of failing to open', () => {
    const good = workout('w1', [])
    expect(boot(saved({ workouts: ['x', good, true] })).workouts).toEqual([good])
  })

  it('counts an unreadable set as skipped in a Restore', () => {
    const prepared = prepareBackup(saved({ workouts: [workout('w1', [null, 'x', { weight: 60, r: 8, done: true }])] }), NOW)
    expect(prepared.profile.workouts[0].entries[0].sets).toHaveLength(1)
    expect(prepared.skipped).toBe(2)
  })

  const entry = id => ({ id, sets: [{ id: 's1', done: false }] })
  const activeWith = (entries, cur) => boot(saved({ active: { ...workout('live', []), entries, cur } })).active

  it.each([
    ['stays on the same exercise', [entry('0025'), null, entry('0043')], 2, ['0025', '0043'], 1],
    ['moves to the last exercise when the current one is broken', [entry('0025'), null], 1, ['0025'], 0],
    ['starts at the first exercise when the position is negative', [entry('0025'), null, entry('0043')], -1, ['0025', '0043'], 0],
    ['starts at the first exercise when the position is unreadable', [entry('0025'), null, entry('0043')], '2', ['0025', '0043'], 0],
  ])('drops a broken Entry from an Active workout and %s', (_, entries, cur, ids, expectedCur) => {
    const active = activeWith(entries, cur)
    expect(active.entries.map(({ id }) => id)).toEqual(ids)
    expect(active.cur).toBe(expectedCur)
  })

  it('keeps the logged sets of an Active Entry with an old numeric exercise id', () => {
    const old = { id: 5, sets: [{ id: 's1', weight: 50, r: 5, done: true }] }
    expect(activeWith([old], 0).entries).toEqual([{ ...old, id: '5' }])
  })
})
