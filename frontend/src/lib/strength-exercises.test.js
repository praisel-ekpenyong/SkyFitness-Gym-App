import { describe, expect, it } from 'vitest'
import { strengthExerciseRowsForMuscle } from './strength-exercises.js'
import { loadOfWorkouts } from './muscle-load.ts'
import { catalogueOf } from './catalogue.ts'
import { isoOf } from './dates.ts'
import { STRENGTH_FLOOR } from './recovery.ts'
import { round1 } from './units.ts'

const DAY = 86400000
const NOW = Date.UTC(2026, 7, 8, 12)

const CUSTOMS = [
  { id: 'bench', name: 'Bench Press', tg: 'chest', mg: 'triceps', sm: ['deltoids'] },
  { id: 'squat', name: 'Squat', tg: 'quadriceps', mg: 'glutes' },
  { id: 'fly', name: 'Cable Crossovers', tg: 'deltoids', mg: 'chest' },
  { id: 'pushdown', name: 'Triceps Pushdown', tg: 'triceps' },
  { id: 'undone', name: 'Undone Lift', tg: 'upper-back' },
  { id: 'stretch', name: 'Chest Stretch', tg: 'chest' },
]

const withCustoms = catalogueOf(CUSTOMS)

function workout(dayAgo, entries) {
  const d = new Date(NOW - dayAgo * DAY)
  const iso = isoOf(d)
  return { id: 'x' + iso, date: iso, start: NOW - dayAgo * DAY, unit: 'kg', entries }
}

const bench = { id: 'bench', name: 'Bench Press', muscleWeights: { chest: 1, triceps: 0.4, deltoids: 0.4 }, sets: [
  { phase: 'warmup', weight: 40, r: 8, done: true, unit: 'kg' },
  { phase: 'work', weight: 80, r: 8, done: true, unit: 'kg' },
  { phase: 'work', weight: 85, r: 6, done: true, unit: 'kg' },
] }

const squat = { id: 'squat', name: 'Squat', muscleWeights: { quadriceps: 1, glutes: 0.4 }, sets: [
  { phase: 'work', weight: 100, r: 5, done: true, unit: 'kg' },
] }

const fly = { id: 'fly', name: 'Cable Crossovers', muscleWeights: { chest: 0.4, deltoids: 1 }, sets: [
  { phase: 'work', weight: 20, r: 12, done: true, unit: 'kg' },
] }

const pushdown = { id: 'pushdown', name: 'Triceps Pushdown', muscleWeights: { triceps: 1 }, sets: [
  { phase: 'work', weight: 30, r: 10, done: true, unit: 'kg' },
] }

const undone = { id: 'undone', name: 'Undone Lift', muscleWeights: { 'upper-back': 1 }, sets: [
  { phase: 'work', weight: 200, r: 5, done: false, unit: 'kg' },
] }

const noLoad = { id: 'stretch', name: 'Chest Stretch', muscleWeights: { chest: 0.4 }, sets: [
  { phase: 'work', weight: 0, r: 10, done: true },
] }

const unitState = (workouts) => ({ unit: 'kg', workouts, customEx: CUSTOMS })

describe('strengthExerciseRowsForMuscle', () => {
  it('lists primary and secondary exercises for the tapped muscle, with that muscle decay', () => {
    const S = unitState([workout(3, [bench, fly, pushdown])])
    const rows = strengthExerciseRowsForMuscle(S, NOW, 'chest')
    expect(rows.map(r => r.id).sort()).toEqual(['bench', 'fly'])
    const benchRow = rows.find(r => r.id === 'bench')
    const flyRow = rows.find(r => r.id === 'fly')
    expect(benchRow.weight).toBe(1)
    expect(benchRow.primary).toBe('chest')
    expect(flyRow.weight).toBe(0.4)
    expect(flyRow.primary).toBe('front-delts')
    expect(flyRow.decay).toBe(1)
    expect(flyRow.current).toBe(28)
  })

  it('the tapped muscle filters the list; the row decay stays the exercise own', () => {
    const S = unitState([workout(3, [bench]), workout(30, [fly])])
    const rows = strengthExerciseRowsForMuscle(S, NOW, 'triceps')
    const benchRow = rows.find(r => r.id === 'bench')
    expect(benchRow.weight).toBe(0.4)
    expect(benchRow.primary).toBe('chest')
    expect(benchRow.decay).toBe(1)
    expect(benchRow.current).toBe(102)
  })

  it('leaves out exercises with no performed, loaded Work set', () => {
    const S = unitState([workout(3, [bench, squat]), workout(2, [undone, noLoad])])
    expect(strengthExerciseRowsForMuscle(S, NOW, 'upper-back')).toEqual([])
    expect(strengthExerciseRowsForMuscle(S, NOW, 'chest').map(r => r.id)).toEqual(['bench'])
    expect(strengthExerciseRowsForMuscle(S, NOW, 'quadriceps').map(r => r.id)).toEqual(['squat'])
  })

  it('returns nothing for a muscle nothing trains', () => {
    const S = unitState([workout(3, [bench])])
    expect(strengthExerciseRowsForMuscle(S, NOW, 'biceps')).toEqual([])
  })
})

describe('strengthExerciseRowsForMuscle: decay and units', () => {
  it('applies the exercise own decay, read from its latest Work set', () => {
    const S = unitState([workout(30, [bench]), workout(3, [fly])])
    const benchRow = strengthExerciseRowsForMuscle(S, NOW, 'chest').find(r => r.id === 'bench')
    const benchDecay = 0.5 ** (16 / 28)
    expect(benchRow.decay).toBeCloseTo(benchDecay, 4)
    expect(benchRow.current).toBeCloseTo(Math.round(102 * benchDecay * 10) / 10, 2)
  })

  it('yields 1.0 strength retention for future-dated sets', () => {
    const S = unitState([workout(-2, [bench])])
    const [row] = strengthExerciseRowsForMuscle(S, NOW, 'chest')
    expect(row.decay).toBe(1)
    expect(row.current).toBe(102)
  })

  it('reads the estimated 1RM in the Profile unit', () => {
    const entryLb = { id: 'bench', sets: [{ phase: 'work', weight: 220.462, r: 1, done: true, unit: 'lb' }] }
    const [row] = strengthExerciseRowsForMuscle({ unit: 'kg', workouts: [workout(3, [entryLb])], customEx: CUSTOMS }, NOW, 'chest')
    expect(row.est).toBe(100)
  })
})

describe('primary muscle resolution through strengthExerciseRowsForMuscle', () => {
  it('prefers the catalogue, then the logged snapshot, and handles missing metadata', () => {
    const sets = [{ phase: 'work', weight: 60, r: 8, done: true, unit: 'kg' }]
    const S = unitState([workout(3, [
      { id: 'bench', muscleWeights: {}, sets },
      { id: 'snap-only', muscleWeights: { chest: 1, triceps: 0.4 }, sets },
      { id: 'tg-only', tg: 'back', mg: 'biceps', sets },
      { id: 'empty', sets },
    ])])
    const chestRows = strengthExerciseRowsForMuscle(S, NOW, 'chest')
    expect(chestRows.find(r => r.id === 'bench')?.primary).toBe('chest')
    expect(chestRows.find(r => r.id === 'snap-only')?.primary).toBe('chest')
    const backRows = strengthExerciseRowsForMuscle(S, NOW, 'upper-back')
    expect(backRows.find(r => r.id === 'tg-only')?.primary).toBe('upper-back')
    expect(chestRows.find(r => r.id === 'empty')).toBeUndefined()
  })

  it('keeps the first-listed muscle as primary when two muscles carry the same weight', () => {
    const tied = { id: 'bench', name: 'Bench Press', muscleWeights: { chest: 1, triceps: 1 }, sets: bench.sets }
    const [row] = strengthExerciseRowsForMuscle(unitState([workout(3, [tied])]), NOW, 'chest')
    expect(row.primary).toBe('chest')
    expect(row.weight).toBe(1)
  })

  it('keeps the first entry seen for an exercise when it is logged again', () => {
    const again = { id: 'bench', name: 'Bench Press', muscleWeights: { chest: 0.4, triceps: 1 }, sets: bench.sets }
    const [row] = strengthExerciseRowsForMuscle(unitState([workout(3, [bench, again])]), NOW, 'chest')
    expect(row.weight).toBe(1)
    expect(row.primary).toBe('chest')
  })

  it('reads the same entry weights the body map reads', () => {
    const entry = {
      id: 'gone',
      muscleSnapshot: { muscleWeights: { chest: 1, hands: 3 } },
      sets: [{ done: true, weight: 60, r: 8 }],
    }
    const [row] = strengthExerciseRowsForMuscle(unitState([workout(3, [entry])]), NOW, 'chest')
    expect(row.primary).toBe('chest')
    expect(loadOfWorkouts([{ entries: [entry] }], withCustoms).chest).toBe(1)
  })
})

describe('strengthExerciseRowsForMuscle: names, order and missing data', () => {
  const sets = [{ phase: 'work', weight: 80, r: 8, done: true, unit: 'kg' }]

  it('reads nothing from a missing Profile or a Workout with no entries', () => {
    expect(strengthExerciseRowsForMuscle(null, NOW, 'chest')).toEqual([])
    expect(strengthExerciseRowsForMuscle({ unit: 'kg', workouts: [{ id: 'w', date: '2026-08-01' }] }, NOW, 'chest')).toEqual([])
  })

  it('floors the decay when the clock is not a finite time', () => {
    const [row] = strengthExerciseRowsForMuscle(unitState([workout(3, [bench])]), NaN, 'chest')
    expect(row.decay).toBe(STRENGTH_FLOOR)
    expect(row.current).toBe(round1(row.est * STRENGTH_FLOOR))
  })

  it('names a row from the catalogue, and orders rows by current strength, not by name or logging order', () => {
    const customs = [
      { id: 'zebra', name: 'Zebra Press', tg: 'chest' },
      { id: 'apple', name: 'Apple Fly', tg: 'chest' },
    ]
    const apple = { id: 'apple', muscleWeights: { chest: 1 }, sets: [{ phase: 'work', weight: 20, r: 12, done: true, unit: 'kg' }] }
    const zebra = { id: 'zebra', muscleWeights: { chest: 1 }, sets: [{ phase: 'work', weight: 85, r: 6, done: true, unit: 'kg' }] }
    const S = { unit: 'kg', workouts: [workout(3, [apple, zebra])], customEx: customs }
    const rows = strengthExerciseRowsForMuscle(S, NOW, 'chest')
    expect(rows.map(r => r.id)).toEqual(['zebra', 'apple'])
    expect(rows.map(r => r.name)).toEqual(['Zebra Press', 'Apple Fly'])
    expect(rows[0].current).toBeGreaterThan(rows[1].current)
  })

  it('names a deleted exercise from its snapshot, and a snapshot-less one from its own name', () => {
    const S = unitState([workout(3, [
      { id: 'gone-snap', muscleSnapshot: { name: 'Gone Lift', muscleWeights: { chest: 1 } }, sets },
      { id: 'gone-own', name: 'Own Lift', muscleWeights: { chest: 1 }, sets },
    ])])
    const rows = strengthExerciseRowsForMuscle(S, NOW, 'chest')
    expect(rows.find(r => r.id === 'gone-snap')?.name).toBe('Gone Lift')
    expect(rows.find(r => r.id === 'gone-own')?.name).toBe('Own Lift')
  })
})
