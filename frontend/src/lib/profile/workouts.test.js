import { describe, expect, it } from 'vitest'
import { sortWorkouts } from './index.js'
import { deleteWorkout } from './workouts.js'

describe('the one Workout order', () => {
  it('sorts by date, then start, then original position', () => {
    const late = { id: 'late', date: '2026-02-01', start: 1 }
    const earlySecond = { id: 'early-second', date: '2026-01-01', start: 50 }
    const earlyFirst = { id: 'early-first', date: '2026-01-01', start: 10 }
    const firstTie = { id: 'first-tie', date: '2026-01-01', start: 10 }
    const secondTie = { id: 'second-tie', date: '2026-01-01', start: 10 }

    const out = sortWorkouts([late, earlySecond, earlyFirst, firstTie, secondTie])
    expect(out.map(w => w.id)).toEqual(['early-first', 'first-tie', 'second-tie', 'early-second', 'late'])
  })

  it('returns a new array and leaves the input alone', () => {
    const input = [{ id: 'b', date: '2026-01-02' }, { id: 'a', date: '2026-01-01' }]
    const out = sortWorkouts(input)
    expect(out).not.toBe(input)
    expect(input.map(w => w.id)).toEqual(['b', 'a'])
  })

  it('reads a missing or unreadable start through t, then the date, and never throws', () => {
    const out = sortWorkouts([
      { id: 'b', date: '2026-01-01', start: 5 },
      { id: 'a', date: '2026-01-01' },
      { id: 'c', date: '2026-01-01', start: 'nope' },
    ])
    expect(out.map(w => w.id)).toEqual(['b', 'a', 'c'])
    expect(sortWorkouts(null)).toEqual([])
    expect(sortWorkouts(undefined)).toEqual([])
  })

  it('orders a same-day Workout with only t by that t against one with start', () => {
    const out = sortWorkouts([
      { id: 't-only', date: '2026-01-01', t: 3000 },
      { id: 'by-start', date: '2026-01-01', start: 2000 },
      { id: 'early-t', date: '2026-01-01', t: 1000 },
    ])
    expect(out.map(w => w.id)).toEqual(['early-t', 'by-start', 't-only'])
  })
})

describe('deleteWorkout — the Training log write seam', () => {
  const S = () => ({
    workouts: [
      { id: 'w-1', date: '2026-01-05', prs: ['0025'], entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }] },
      { id: 'w-2', date: '2026-01-06', prs: ['0047'], entries: [] },
    ],
    exWeights: { '0025': { weight: 100, date: '2026-01-05' } },
  })

  it('removes exactly the Workout with the id', () => {
    const s = S()
    expect(deleteWorkout(s, 'w-1')).toBe(true)
    expect(s.workouts.map(w => w.id)).toEqual(['w-2'])
  })

  it('is a no-op for a stale id and says so', () => {
    const s = S()
    expect(deleteWorkout(s, 'w-gone')).toBe(false)
    expect(s.workouts).toHaveLength(2)
  })

  it('never unremembers a Best: the suggestion stands after deleting its Workout', () => {
    const s = S()
    deleteWorkout(s, 'w-1')
    expect(s.exWeights['0025']).toEqual({ weight: 100, date: '2026-01-05' })
  })

  it('leaves every other collection untouched', () => {
    const s = S()
    deleteWorkout(s, 'w-2')
    expect(s.exWeights).toEqual({ '0025': { weight: 100, date: '2026-01-05' } })
    expect(s.workouts[0].prs).toEqual(['0025'])
  })
})
