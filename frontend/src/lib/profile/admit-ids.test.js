import { describe, expect, it } from 'vitest'
import { normalizeState, SCHEMA_VERSION } from './index.ts'
import { prepareBackup } from './backup.ts'
import { act } from '../active-workout.ts'

const NOW = new Date(2026, 0, 15, 12).getTime()
const set = (extra = {}) => ({ id: 's1', weight: 50, r: 5, done: true, ...extra })
const workout = (id, entries) => ({ id, date: '2026-01-10', entries })
const admit = extra => normalizeState({ schemaVersion: SCHEMA_VERSION, ...extra }, NOW)
const finishThenReload = S => {
  act(S, { type: 'finish' })
  return admit(JSON.parse(JSON.stringify(S)))
}

describe('numeric exercise ids', () => {
  const stored = {
    active: { id: 'a', entries: [{ id: 5, target: { id: 5 }, exercise: { id: 5, name: 'x' }, sets: [set()] }] },
    workouts: [{ ...workout('w1', [{ id: 5, sets: [set()] }]), prs: [5] }],
    routines: [{ id: 'r', name: 'A', ex: [{ id: 5, sets: 3 }] }],
    favorites: [5],
    customEx: [{ id: 5, name: 'x' }],
  }

  it('become the same text everywhere they are referenced', () => {
    const S = admit(stored)
    const [entry] = S.active.entries
    expect([entry.id, entry.target.id, entry.exercise.id]).toEqual(['5', '5', '5'])
    expect(S.workouts[0].entries[0].id).toBe('5')
    expect(S.workouts[0]).toMatchObject({ prs: ['5'] })
    expect(S.routines[0].ex[0].id).toBe('5')
    expect(S.favorites).toEqual(['5'])
    expect(S.customEx[0].id).toBe('5')
  })

  it('keep their sets through Finish and the next admission', () => {
    const S = finishThenReload(admit(stored))
    expect(S.workouts.map(w => w.entries[0].sets.length)).toEqual([1, 1])
  })

  it('are not counted as skipped by a Restore', () => {
    expect(prepareBackup({ ...stored, schemaVersion: SCHEMA_VERSION }, NOW).skipped).toBe(0)
  })
})

describe('a Profile with nothing to repair', () => {
  it('keeps its Workout objects', () => {
    const S = admit({ workouts: [workout('w1', [{ id: '0025', target: { id: '0025' }, sets: [set()] }])] })
    expect(admit(S).workouts[0]).toBe(S.workouts[0])
  })
})

describe('an Entry with no id', () => {
  const lost = from => ({ ...from, sets: [set()] })

  it.each([
    ['its exercise', { exercise: { id: '0025' }, target: { id: '0001' } }, '0025'],
    ['its Target', { target: { id: '0001' } }, '0001'],
    ['a numeric exercise id', { id: '', exercise: { id: 7 } }, '7'],
  ])('takes one from %s, in the Active and a finished Workout', (_, from, id) => {
    const S = finishThenReload(admit({ active: { id: 'a', entries: [lost(from)] }, workouts: [workout('w1', [lost(from)])] }))
    expect(S.workouts.map(w => w.entries.map(e => [e.id, e.sets.length]))).toEqual([[[id, 1]], [[id, 1]]])
  })

  it('is dropped when nothing says which exercise it was', () => {
    const S = admit({ active: { id: 'a', cur: 1, entries: [lost({}), { id: '0025', sets: [] }] } })
    expect(S.active.entries.map(e => e.id)).toEqual(['0025'])
    expect(S.active.cur).toBe(0)
  })
})

describe('an Active workout with the id of a finished one', () => {
  it('gets a new id, and Finish leaves both Workouts with their sets', () => {
    const entries = [{ id: '0025', sets: [set()] }]
    const S = admit({ active: { id: 'w1', entries }, workouts: [workout('w1', entries)] })
    expect(S.workouts[0].id).toBe('w1')
    expect(S.active.id).not.toBe('w1')
    expect(finishThenReload(S).workouts.map(w => w.entries[0].sets.length)).toEqual([1, 1])
  })

  it('keeps its own id when no finished Workout has it', () => {
    expect(admit({ active: { id: 'a', entries: [] }, workouts: [workout('w1', [])] }).active.id).toBe('a')
  })
})

describe('set values stored as text', () => {
  it.each([
    ['weight', '1,000', 1000],
    ['weight', '1,000.5', 1000.5],
    ['weight', '1,000,000', 1000000],
    ['weight', '1000,500', 1000500],
    ['weight', '+1,000', 1000],
    ['weight', '62,5', 62.5],
    ['weight', '0,125', 0.125],
    ['r', '1,000', 1000],
    ['weight', '60kg', undefined],
    ['rpe', '8/10', 8],
    ['rir', '2+', 2],
    ['rir', '1,5', 1.5],
  ])('reads %s "%s" as %s', (key, stored, expected) => {
    const S = admit({ workouts: [workout('w1', [{ id: '0025', sets: [{ id: 's1', [key]: stored }] }])] })
    expect(S.workouts[0].entries[0].sets[0][key]).toBe(expected)
  })
})
