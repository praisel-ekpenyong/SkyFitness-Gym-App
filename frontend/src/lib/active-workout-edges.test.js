import { describe, it, expect } from 'vitest'
import { isWarmupRow } from './set-row.ts'
import { activeWorkoutView, act } from './active-workout.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const blankProfile = () => ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg', sound: 'off', restSec: 90,
  routines: [], workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
})
const withActive = (entries, extra = {}) => ({
  ...blankProfile(),
  active: { id: 'a1', date: '2026-08-24', start: 1000, routineId: null, name: 'Freestyle', bw: null, unit: 'kg', cur: 0, entries, ...extra },
})
const work = (done = false, w = 80) => ({ weight: w, r: 5, done })
const lift = (id, group, sets = [work()]) => ({ id, ...(group ? { group } : {}), target: { reps: 5, weight: 80 }, sets })
const groups = S => S.active.entries.map(e => e.group)
const stepsOf = S => activeWorkoutView(S.active).steps.map(s => s.entries)

describe('Superset flow through the Next key of a set', () => {
  it('moves on to the member after the one just logged, and wraps past the last', () => {
    const S = withActive([lift('a', 's', [work(), work()]), lift('b', 's', [work(), work()]), lift('c', 's', [work(), work()])])
    act(S, { type: 'toggle', entry: 1, set: 0 })
    expect(S.active.cur).toBe(2)
    act(S, { type: 'toggle', entry: 2, set: 0 })
    expect(S.active.cur).toBe(0)
  })
})

describe('pairing and unpairing Entries', () => {
  it('pairs in either order, and refuses a gap or the same Entry twice', () => {
    const S = withActive([lift('a'), lift('b'), lift('c')])
    expect(act(S, { type: 'pair', first: 0, second: 2 }).ok).toBe(false)
    expect(act(S, { type: 'pair', first: 1, second: 1 }).ok).toBe(false)
    expect(groups(S)).toEqual([undefined, undefined, undefined])
    expect(act(S, { type: 'pair', first: 2, second: 1 }).ok).toBe(true)
    expect(stepsOf(S)).toEqual([[0], [1, 2]])
  })

  it('pulls the whole group at the end of the list into a pairing with the Entry before it', () => {
    const S = withActive([lift('a'), lift('b', 'g1'), lift('c', 'g1'), lift('d', 'g2'), lift('e', 'g2')])
    act(S, { type: 'pair', first: 0, second: 1 })
    expect(groups(S)).toEqual(['g1', 'g1', 'g1', 'g2', 'g2'])
  })

  it('pulls the whole group at the start of the list into a pairing with the Entry after it', () => {
    const S = withActive([lift('a', 'g1'), lift('b', 'g1'), lift('c', 'g1'), lift('d')])
    act(S, { type: 'pair', first: 2, second: 3 })
    expect(groups(S)).toEqual(['g1', 'g1', 'g1', 'g1'])
  })

  it('merges two neighbouring Supersets into the first one\'s group', () => {
    const S = withActive([lift('a', 'g1'), lift('b', 'g1'), lift('c', 'g2'), lift('d', 'g2')])
    act(S, { type: 'pair', first: 1, second: 2 })
    expect(groups(S)).toEqual(['g1', 'g1', 'g1', 'g1'])
  })

  it('keeps other Supersets as they are', () => {
    const S = withActive([lift('a'), lift('b'), lift('c', 'g2'), lift('d', 'g2')])
    act(S, { type: 'pair', first: 0, second: 1 })
    expect(stepsOf(S)).toEqual([[0, 1], [2, 3]])
    expect(groups(S).slice(2)).toEqual(['g2', 'g2'])
  })

  it('names a new group so that it never joins an unrelated one', () => {
    const S = withActive([lift('x'), lift('a'), lift('b'), lift('o', 'sg-1-2'), lift('p', 'sg-1-2-2')])
    act(S, { type: 'pair', first: 1, second: 2 })
    expect(stepsOf(S)).toEqual([[0], [1, 2], [3], [4]])
    expect(groups(S)[1]).toBe('sg-1-2-3')
  })

  it('leaves the remaining members together when one end member is unpaired, and other groups alone', () => {
    const S = withActive([lift('a', 'g1'), lift('b', 'g1'), lift('c', 'g1'), lift('d', 'g2'), lift('e', 'g2'), lift('f')])
    act(S, { type: 'unpair', entry: 2 })
    expect(stepsOf(S)).toEqual([[0, 1], [2], [3, 4], [5]])
    act(S, { type: 'unpair', entry: 3 })
    expect(stepsOf(S)).toEqual([[0, 1], [2], [3], [4], [5]])
    const T = withActive([lift('a', 'g1'), lift('b', 'g1'), lift('c', 'g1')])
    act(T, { type: 'unpair', entry: 0 })
    expect(stepsOf(T)).toEqual([[0], [1, 2]])
  })

  it('reads two ungrouped neighbours as separate Steps, and a group as one', () => {
    const S = withActive([lift('a'), lift('b'), lift('c', 'g'), lift('d', 'g'), lift('e')])
    expect(stepsOf(S)).toEqual([[0], [1], [2, 3], [4]])
  })
})

describe('removing sets', () => {
  const three = (extra = {}) => withActive([{ id: 'a', target: { reps: 5, weight: 80 }, sets: [work(false, 50), work(false, 60), work(false, 70)], ...extra }])
  const weights = S => S.active.entries[0].sets.map(s => s.weight)

  it('removes the named set, else the last', () => {
    const S = three()
    act(S, { type: 'removeSet', entry: 0, set: 0 })
    expect(weights(S)).toEqual([60, 70])
    act(S, { type: 'removeSet', entry: 0 })
    expect(weights(S)).toEqual([60])
  })

  it('caps the high-water mark at the work sets left, and invents none', () => {
    const S = three({ hw: 3 })
    act(S, { type: 'removeSet', entry: 0 })
    expect(S.active.entries[0].hw).toBe(2)
    const T = three()
    act(T, { type: 'removeSet', entry: 0 })
    expect('hw' in T.active.entries[0]).toBe(false)
  })
})

describe('editing and adding sets', () => {
  it('clears a field with null, and edits reps without touching later weights', () => {
    const S = withActive([{ id: 'a', sets: [work(false, 50), work(false, 50)] }])
    act(S, { type: 'editSet', entry: 0, set: 0, field: 'r', value: 9 })
    expect(S.active.entries[0].sets.map(s => [s.r, s.weight])).toEqual([[9, 50], [5, 50]])
    act(S, { type: 'editSet', entry: 0, set: 0, field: 'r', value: null })
    expect('r' in S.active.entries[0].sets[0]).toBe(false)
  })

  it('adds a set that follows the last one, on an Entry with no target too', () => {
    const S = withActive([{ id: 'a', sets: [work(false, 50), work(false, 70)] }])
    expect(act(S, { type: 'addSet', entry: 0 }).ok).toBe(true)
    expect(S.active.entries[0].sets[2].weight).toBe(70)
    expect(act(S, { type: 'addWarmup', entry: 0 }).ok).toBe(true)
    expect(isWarmupRow(S.active.entries[0].sets[0])).toBe(true)
  })

  it('gives every set an id and keeps the ones it has', () => {
    const S = withActive([{ id: 'a', sets: [{ ...work(), id: 'keep' }, work(), { ...work(), id: '' }, { ...work(), id: 7 }] }])
    act(S, { type: 'addWarmup', entry: 0 })
    const sets = S.active.entries[0].sets
    expect(sets.every(s => typeof s.id === 'string' && s.id)).toBe(true)
    expect(sets.filter(s => s.id === 'keep')).toHaveLength(1)
    expect(new Set(sets.map(s => s.id)).size).toBe(sets.length)
  })
})

describe('a timed hold finds its set again', () => {
  const hold = () => ({ id: '0001', target: { mode: 'time', sec: 30, sets: 3 }, sets: [{ sec: 30, phase: 'warmup' }, { sec: 30, done: false }, { sec: 30, done: false }] })
  const started = (S, set) => act(S, { type: 'startHold', entry: 0, set }).effects[0].ref
  const done = S => S.active.entries[0].sets.map(s => !!s.done)

  it('lands on the second work set when a warm-up sits in front', () => {
    const S = withActive([hold()])
    act(S, { type: 'completeHold', ref: started(S, 2), elapsed: 20 })
    expect(done(S)).toEqual([false, false, true])
  })

  it('lands on the warm-up row itself', () => {
    const S = withActive([hold()])
    act(S, { type: 'completeHold', ref: started(S, 0), elapsed: 20 })
    expect(done(S)).toEqual([true, false, false])
  })

  it('refuses a missing ref, a stale layout, another Entry and a missing Entry', () => {
    const S = withActive([hold(), { ...hold(), id: '0002' }])
    const ref = started(S, 1)
    expect(act(S, { type: 'completeHold', ref: undefined, elapsed: 5 }).ok).toBe(false)
    expect(act(S, { type: 'completeHold', ref: { ...ref, entryIdx: 9 }, elapsed: 5 }).ok).toBe(false)
    expect(act(S, { type: 'completeHold', ref: { ...ref, entryId: '0002' }, elapsed: 5 }).ok).toBe(false)
    expect(act(S, { type: 'completeHold', ref: { ...ref, workout: 'other' }, elapsed: 5 }).ok).toBe(false)
    act(S, { type: 'moveExercise', entry: 0, dir: 1 })
    expect(act(S, { type: 'completeHold', ref, elapsed: 5 }).ok).toBe(false)
  })
})

describe('Entries leave no empty keys behind', () => {
  it('has no note key on a Routine Entry with a blank note', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 1, reps: 8, weight: 50, notes: '  ' }] }]
    act(S, { type: 'begin', routineId: 'r1' })
    expect('notes' in S.active.entries[0]).toBe(false)
    expect('notes' in S.active.entries[0].target).toBe(false)
  })

  it('has no note or group key on a replacement for an ungrouped, unnoted Entry', () => {
    const S = withActive([lift('a')])
    act(S, { type: 'replaceExercise', entry: 0, exId: '0025', target: { sets: 1, notes: ' ' } })
    const e = S.active.entries[0]
    expect(['notes', 'group'].filter(k => k in e)).toEqual([])
    expect('notes' in e.target).toBe(false)
  })

  it('keeps a trimmed note on the replacement', () => {
    const S = withActive([lift('a')])
    act(S, { type: 'replaceExercise', entry: 0, exId: '0025', target: { sets: 1, notes: ' Pin 4 ' } })
    expect(S.active.entries[0].notes).toBe('Pin 4')
    expect(S.active.entries[0].target.notes).toBe('Pin 4')
  })

  it('has no note key on a trimmed-away session note', () => {
    const S = withActive([lift('a')])
    act(S, { type: 'note', entry: 0, text: 'x' })
    act(S, { type: 'note', entry: 0, text: ' ' })
    expect('notes' in S.active.entries[0]).toBe(false)
  })

  it('keeps the cursor on the last Entry when the last one is removed', () => {
    const S = withActive([lift('a'), lift('b'), lift('c')], { cur: 2 })
    act(S, { type: 'removeExercise', entry: 2 })
    expect(S.active.cur).toBe(1)
  })
})

describe('adding an Exercise to a Routine workout follows the Routine', () => {
  it('prescribes from the Routine\'s progression, where Freestyle has no plan', () => {
    const mk = routineId => {
      const S = blankProfile()
      S.routines = [{ id: 'r0', name: 'Pull', ex: [{ id: '0026', sets: 3, reps: 8, weight: 30 }] }, { id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 }] }]
      S.workouts = [{ date: '2026-08-10', routineId: 'r1', entries: [{ id: '0025', sets: [work(true, 50), work(true, 50), work(true, 50)].map(s => ({ ...s, r: 8 })), target: { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 } }] }]
      S.active = { id: 'a', routineId, cur: 0, entries: [] }
      return S
    }
    const add = S => act(S, { type: 'addExercise', exId: '0025', target: { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 } }).result
    expect(add(mk(null)).plan).toBeNull()
    expect(add(mk('r1')).plan).toMatchObject({ kind: 'up' })
  })
})
