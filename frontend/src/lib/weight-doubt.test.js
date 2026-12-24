import { describe, expect, it } from 'vitest'
import { activeEntriesView } from './active-workout.ts'
import { DEF } from './profile/index.ts'
import { weightDoubt } from './weight-doubt.ts'

const past = (id, weight) => ({ id: 'w', date: '2026-02-01', start: 1, end: 2, name: 'Push', routineId: null, bw: null, entries: [{ id, target: { reps: 8 }, sets: [{ weight, r: 8, done: true }] }] })
/** @param {{ id?: string, sets: any[], before?: number, unit?: 'kg' | 'lb' }} lift */
const doubt = ({ id = '0025', sets, before, unit = 'kg' }) => {
  /** @type {import('./types.ts').Profile} */
  const S = { ...DEF, unit, workouts: before == null ? [] : [past(id, before)], routines: [], active: { id: 'a', date: '2026-02-08', start: 9, name: 'Push', cur: 0, routineId: null, bw: null, entries: [{ id, target: { reps: 8 }, sets }] } }
  return weightDoubt(activeEntriesView(S)[0], sets.length - 1)
}
const set = (weight, done = false) => ({ weight, r: 8, done })

describe('weightDoubt', () => {
  it('doubts a weight far above the best, and names the best', () => {
    expect(doubt({ before: 95, sets: [set(950)] })).toEqual({ kind: 'heavy', weight: 950, best: 95 })
  })

  it('lets ordinary progress and light lifts through', () => {
    expect(doubt({ before: 95, sets: [set(110)] })).toBeNull()
    expect(doubt({ before: 10, sets: [set(25)] })).toBeNull()
  })

  it('does not ask again once the lifter has logged that weight today', () => {
    expect(doubt({ before: 95, sets: [set(200, true), set(200)] })).toBeNull()
  })

  it('doubts an impossible first weight in either unit', () => {
    expect(doubt({ sets: [set(500)] })).toEqual({ kind: 'heavy', weight: 500, best: 0 })
    expect(doubt({ unit: 'lb', sets: [set(500)] })).toBeNull()
  })

  it('asks for the weight of a barbell set left at zero', () => {
    expect(doubt({ sets: [set(0)] })).toEqual({ kind: 'missing' })
    expect(doubt({ before: 95, sets: [set(0)] })).toEqual({ kind: 'missing' })
  })

  it('does not ask when the lift is done without weight, or the set is already logged', () => {
    expect(doubt({ id: '0662', sets: [set(0)] })).toBeNull()
    expect(doubt({ before: 0, sets: [set(0)] })).toBeNull()
    expect(doubt({ sets: [set(0, true), set(0)] })).toBeNull()
    expect(doubt({ sets: [set(950, true)] })).toBeNull()
  })
})
