import { describe, expect, it, vi } from 'vitest'
import { SCHEMA_VERSION, normalizeState, prepareBackup } from './index.ts'
import { deleteWorkout } from './workouts.ts'
import { selectStatsOverview } from '../stats-selectors.ts'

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
    [{ sec: 'abc', min: 'abc', speed: 'x' }, {}],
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

describe.each([['launch', boot], ['Restore', restore]])('Workouts stored without an id at %s', (_, admit) => {
  it.each([[undefined], [null]])('get one each when it is %o, so deleting one leaves the others', id => {
    const S = admit(saved({ workouts: [workout(id, []), workout('w1', []), workout(id, [])] }))
    const ids = S.workouts.map(row => row.id)
    expect(ids.every(value => typeof value === 'string' && value.length > 0)).toBe(true)
    expect(new Set(ids).size).toBe(3)

    deleteWorkout(S, ids.find(value => value !== 'w1'))
    expect(S.workouts).toHaveLength(2)
  })
})

describe('Entry names that are not text', () => {
  const entry = extra => ({ id: 'gone-' + Object.keys(extra)[0], sets: [{ weight: 60, r: 5, done: true }], ...extra })
  const load = entries => boot(saved({ workouts: [{ ...workout('w1', []), entries }] }))

  it.each(['muscleSnapshot', 'exercise', 'target'])('are removed from %s, keeping the rest of it', key => {
    const [read] = load([entry({ [key]: { name: 5, bodyPart: 'chest' } })]).workouts[0].entries
    expect(read[key]).toEqual({ bodyPart: 'chest' })
  })

  it('are removed from the Entry, and Stats still opens', () => {
    const S = load([entry({ n: 5 }), entry({ muscleSnapshot: { n: 5 } }), entry({ name: { a: 1 } })])
    const [named, snapshot, object] = S.workouts[0].entries
    expect([named.name, snapshot.muscleSnapshot.name, object.name]).toEqual([undefined, undefined, undefined])
    expect(() => selectStatsOverview(S, { now: NOW })).not.toThrow()
  })

  it('leaves a text or null name as stored', () => {
    const entries = [entry({ name: 'Old press' }), entry({ name: null })]
    expect(load(entries).workouts[0].entries.map(row => row.name)).toEqual(['Old press', null])
  })
})

describe('Workouts sharing an id', () => {
  it('never get a new id that another Workout already has', () => {
    const now = new Date(2101, 0, 1).getTime()
    vi.spyOn(Date, 'now').mockReturnValue(now)
    vi.spyOn(Math, 'random').mockReturnValue(0.5)
    const taken = now.toString(36) + (0.5).toString(36).slice(2, 7)
    const sets = [{ weight: 60, r: 8, done: true }]
    const profile = boot(saved({ workouts: [workout('w1', sets), workout('w1', sets), workout(taken, sets)] }))
    vi.restoreAllMocks()
    const ids = profile.workouts.map(({ id }) => id)
    expect(ids).toEqual(expect.arrayContaining(['w1', taken]))
    expect(new Set(ids).size).toBe(3)
  })
})
