import { describe, expect, it } from 'vitest'
import { loadOfWorkouts, loadOfRoutine, loadOfActive, lastTrainedByMuscle, levelsOf, rankOf, sessionMuscleDistribution } from './muscle-load.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])

describe('loadOfWorkouts, loadOfRoutine, loadOfActive', () => {
  it('aggregates weighted sets across items through loadOfRoutine and loadOfWorkouts', () => {
    const legacyBack = { id: 'c-back', name: 'Old Pull', bodyPart: 'back' }
    expect(loadOfRoutine({ id: 'r', ex: [{ id: 'c-back', ...legacyBack, sets: 2 }] }, builtIns)).toEqual({
      lats: 2,
      'upper-back': 0.8,
      'lower-back': 0.8,
    })
    expect(loadOfWorkouts([{ entries: [{ id: '0025', sets: [{ done: false, phase: 'work', weight: 60, r: 8 }] }] }], builtIns)).toEqual({})
  })

  it('excludes warm-up sets and respects optional set picker in loadOfWorkouts', () => {
    const w = {
      id: 'w1',
      date: '2026-08-01',
      start: Date.UTC(2026, 7, 1, 10),
      unit: 'kg',
      entries: [{
        id: '0025',
        sets: [
          { done: true, phase: 'warmup', weight: 20, r: 8 },
          { done: true, phase: 'work', weight: 60, r: 8 },
          { done: true, phase: 'work', weight: 80, r: 5 },
          { done: false, phase: 'work', weight: 80, r: 5 },
        ],
      }],
    }
    expect(loadOfWorkouts([w], builtIns, null).chest).toBe(2)
    expect(loadOfWorkouts([w], builtIns, s => s.weight >= 80).chest).toBe(1)
  })

  it('reinterprets historic 2-way back snapshots live in loadOfWorkouts', () => {
    const staleSnapshot = { name: 'Old Back Lift', bodyPart: 'back', muscleWeights: { 'upper-back': 0.75, 'lower-back': 0.25 } }
    const histW = {
      id: 'w-hist',
      date: '2026-01-01',
      start: Date.UTC(2026, 0, 1, 10),
      unit: 'kg',
      entries: [{ id: 'c-old', sets: [{ done: true, weight: 50, r: 10 }, { done: true, weight: 50, r: 10 }], muscleSnapshot: staleSnapshot }],
    }
    const load = loadOfWorkouts([histW], builtIns, null)
    expect(load.lats).toBeCloseTo(2, 5)
    expect(load['upper-back']).toBeCloseTo(0.8, 5)
    expect(load['lower-back']).toBeCloseTo(0.8, 5)
  })

  it('aggregates routine target sets (defaulting to 1) in loadOfRoutine', () => {
    const routine = { id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3 }, { id: '0241' }] }
    const load = loadOfRoutine(routine, builtIns)
    expect(load.chest).toBe(3)
    expect(load.triceps).toBeCloseTo(2.2, 5)
    expect(loadOfRoutine(null, builtIns)).toEqual({})
  })

  it('aggregates completed work sets in loadOfActive', () => {
    const active = {
      entries: [{
        id: '0025',
        sets: [
          { done: true, phase: 'warmup', weight: 20, r: 8 },
          { done: true, weight: 60, r: 8 },
          { done: false, weight: 60, r: 8 },
        ],
      }],
    }
    expect(loadOfActive(active, builtIns).chest).toBe(1)
    expect(loadOfActive(null, builtIns)).toEqual({})
  })
})

describe('lastTrainedByMuscle', () => {
  const at = d => Date.parse(d + 'T12:00:00Z')
  const wk = (d, entries) => ({ date: d, start: at(d), entries })

  it('records the latest performed-work-set timestamp per muscle', () => {
    const customs = catalogueOf([{ id: 'c-map', name: 'Map Lift', tg: 'biceps' }])
    const map = lastTrainedByMuscle([
      wk('2026-02-01', [{ id: 'c-map', sets: [{ done: true, weight: 20, r: 10 }] }]),
      wk('2026-02-08', [{ id: 'c-map', sets: [{ done: true, phase: 'warmup', weight: 5, r: 10 }] }]),
      wk('2026-02-15', [{ id: 'c-map', sets: [{ done: false, weight: 20, r: 10 }] }]),
    ], customs)
    expect(map).toEqual({ biceps: at('2026-02-01') })
    expect(lastTrainedByMuscle([], customs)).toEqual({})
    expect(lastTrainedByMuscle(undefined, customs)).toEqual({})
  })

  it('counts performed bodyweight and timed rows with no load as trained', () => {
    const customs = catalogueOf([
      { id: 'c-bw', name: 'Push-up', tg: 'chest' },
      { id: 'c-timed', name: 'Plank', tg: 'abs' },
    ])
    const map = lastTrainedByMuscle([
      wk('2026-03-01', [{ id: 'c-bw', sets: [{ done: true, r: 12 }] }]),
      wk('2026-03-02', [{ id: 'c-timed', sets: [{ done: true, sec: 60 }] }]),
    ], customs)
    expect(map).toEqual({ chest: at('2026-03-01'), abs: at('2026-03-02') })
  })

  it('counts a deleted custom through its snapshot instead of dropping the entry', () => {
    const trained = { id: 'c-gone', sets: [{ done: true, weight: 20, r: 10 }], muscleSnapshot: { muscleWeights: { chest: 1 } } }
    expect(lastTrainedByMuscle([wk('2026-02-01', [trained])], builtIns)).toEqual({ chest: at('2026-02-01') })
    const untouched = { ...trained, sets: [{ done: false, weight: 20, r: 10 }] }
    expect(lastTrainedByMuscle([wk('2026-02-01', [untouched])], builtIns)).toEqual({})
  })
})

describe('levelsOf and rankOf', () => {
  it('computes relative heat levels 0-4 from load', () => {
    const lv = levelsOf({ chest: 10, biceps: 5, triceps: 0 })
    expect(lv.chest).toBe(4)
    expect(lv.biceps).toBe(2)
    expect(lv.triceps).toBe(0)
    expect(levelsOf({}).chest).toBe(0)
  })

  it('supports custom threshold rules including exclusive bounds', () => {
    const thresholds = [
      { at: 0, level: 1, exclusive: true },
      { at: 5, level: 3 },
      { at: 10, level: 4 },
    ]
    const lv = levelsOf({ chest: 0, biceps: 1, triceps: 5, lats: 10 }, thresholds)
    expect(lv.chest).toBe(0)
    expect(lv.biceps).toBe(1)
    expect(lv.triceps).toBe(3)
    expect(lv.lats).toBe(4)
  })

  it('ranks worked muscles by load and missed muscles from a literal fixture', () => {
    const { worked, missed } = rankOf({ 'front-delts': 4, chest: 2, gluteal: 1 })
    expect(worked).toEqual(['front-delts', 'chest', 'gluteal'])
    expect(missed).toEqual([
      'trapezius', 'side-delts', 'rear-delts', 'upper-back', 'lats', 'serratus', 'biceps',
      'triceps', 'forearm', 'abs', 'obliques', 'lower-back', 'quadriceps', 'hamstring',
      'adductors', 'hip-flexors', 'calves', 'tibialis',
    ])
  })
})

describe('sessionMuscleDistribution', () => {
  it('quantifies compound exercise distribution with 1.0 primary and 0.4 secondary effective sets', () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 80, r: 8, done: true },
            { weight: 80, r: 8, done: true },
            { weight: 80, r: 8, done: true },
          ],
        },
      ],
    }

    const dist = sessionMuscleDistribution(workout, builtIns)
    expect(dist).toHaveLength(3)

    expect(dist.find(m => m.slug === 'chest')).toEqual({
      slug: 'chest',
      name: 'Chest',
      effectiveSets: 3,
      primarySets: 3,
      secondarySets: 0,
      assistSets: 0,
      compoundSets: 0,
      exercises: ['barbell bench press'],
    })

    expect(dist.find(m => m.slug === 'triceps')).toEqual({
      slug: 'triceps',
      name: 'Triceps',
      effectiveSets: 1.2,
      primarySets: 0,
      secondarySets: 3,
      assistSets: 1.2,
      compoundSets: 3,
      exercises: ['barbell bench press'],
    })

    expect(dist.find(m => m.slug === 'front-delts')).toEqual({
      slug: 'front-delts',
      name: 'Front delts',
      effectiveSets: 1.2,
      primarySets: 0,
      secondarySets: 3,
      assistSets: 1.2,
      compoundSets: 3,
      exercises: ['barbell bench press'],
    })
  })

  it('reads one attribution for a bodypart-only back custom: lats Primary, the other back muscles Secondaries', () => {
    const customs = catalogueOf([{ id: 'c-back', name: 'Old Pull', bodyPart: 'back', eq: 'custom', custom: true }])
    const workout = { entries: [{ id: 'c-back', sets: [{ done: true }, { done: true }] }] }

    expect(loadOfWorkouts([workout], customs, null)).toEqual({
      lats: 2,
      'upper-back': 0.8,
      'lower-back': 0.8,
    })

    const dist = sessionMuscleDistribution(workout, customs)
    expect(dist.find(m => m.slug === 'lats')).toMatchObject({
      effectiveSets: 2,
      primarySets: 2,
      secondarySets: 0,
      assistSets: 0,
    })
    expect(dist.find(m => m.slug === 'upper-back')).toMatchObject({
      effectiveSets: 0.8,
      primarySets: 0,
      secondarySets: 2,
      assistSets: 0.8,
    })
    expect(dist.find(m => m.slug === 'lower-back')).toMatchObject({
      effectiveSets: 0.8,
      primarySets: 0,
      secondarySets: 2,
      assistSets: 0.8,
    })
  })

  it('excludes warm-up sets from effective sets and set counts', () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 40, r: 10, done: true, phase: 'warmup' },
            { weight: 60, r: 5, done: true, phase: 'warmup' },
            { weight: 80, r: 8, done: true },
            { weight: 80, r: 8, done: false },
          ],
        },
      ],
    }

    const dist = sessionMuscleDistribution(workout, builtIns)
    expect(dist.find(m => m.slug === 'chest').primarySets).toBe(1)
    expect(dist.find(m => m.slug === 'chest').effectiveSets).toBe(1)
    expect(dist.find(m => m.slug === 'triceps')).toMatchObject({
      secondarySets: 1,
      assistSets: 0.4,
      compoundSets: 1,
      effectiveSets: 0.4,
    })
  })

  it('returns empty array when workout has zero completed work sets or only warm-ups', () => {
    expect(sessionMuscleDistribution(null, builtIns)).toEqual([])
    expect(sessionMuscleDistribution({}, builtIns)).toEqual([])
    expect(sessionMuscleDistribution({ entries: [] }, builtIns)).toEqual([])

    const warmOnly = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 40, r: 10, done: true, phase: 'warmup' },
            { weight: 80, r: 8, done: false },
          ],
        },
      ],
    }
    expect(sessionMuscleDistribution(warmOnly, builtIns)).toEqual([])
  })

  it('accumulates multi-exercise work and assistance across overlapping muscles', () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 100, r: 5, done: true },
            { weight: 100, r: 5, done: true },
            { weight: 100, r: 5, done: true },
          ],
        },
        {
          id: '0018',
          sets: [
            { weight: 20, r: 10, done: true },
            { weight: 20, r: 10, done: true },
          ],
        },
      ],
    }

    const dist = sessionMuscleDistribution(workout, builtIns)
    expect(dist.find(m => m.slug === 'triceps')).toMatchObject({
      primarySets: 2,
      secondarySets: 3,
      assistSets: 1.2,
      compoundSets: 3,
      effectiveSets: 3.2,
      exercises: [
        'barbell bench press',
        'assisted standing triceps extension (with towel)',
      ],
    })
    expect(dist[0].slug).toBe('triceps')
    expect(dist[1].slug).toBe('chest')
  })

  it('sorts by effectiveSets descending, then primarySets descending, then alphabetical', () => {
    const workout = {
      entries: [
        {
          id: '0025',
          sets: [
            { weight: 100, r: 5, done: true },
            { weight: 100, r: 5, done: true },
            { weight: 100, r: 5, done: true },
          ],
        },
      ],
    }

    const dist = sessionMuscleDistribution(workout, builtIns)
    expect(dist.map(m => m.slug)).toEqual(['chest', 'front-delts', 'triceps'])
  })

  it('supports custom exercises with muscleWeights snapshot fallback', () => {
    const workout = {
      entries: [
        {
          id: 'custom-arms',
          name: 'Arm Blast',
          muscleWeights: { biceps: 0.5, triceps: 0.5 },
          sets: [
            { weight: 20, r: 10, done: true },
            { weight: 20, r: 10, done: true },
            { weight: 20, r: 10, done: true },
          ],
        },
      ],
    }

    const dist = sessionMuscleDistribution(workout, builtIns)
    expect(dist).toHaveLength(2)
    expect(dist.find(m => m.slug === 'biceps')).toMatchObject({
      primarySets: 1.5,
      effectiveSets: 1.5,
      exercises: ['Arm Blast'],
    })
  })
})
