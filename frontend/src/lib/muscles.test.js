import { describe, expect, it } from 'vitest'
import { EXDB, smOf } from './exercises.js'
import { UPPER_BODY_CORRECTIONS } from './catalogue-corrections.js'
import { MUSCLES, PICKABLE_MUSCLES, FILTER_MUSCLES, muscleName, matchesMuscleFilter, isSecondaryMuscleMatch, musclesOf, muscleWeightsOf, primaryMuscleOf, primaryMuscleName, secondaryMusclesOf, canonicalMuscle, resolveMuscleSlug, bodypartForMuscle, exerciseMuscleSnapshot } from './muscles.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])

describe('catalogue secondary muscles', () => {
  it('maps a bench press to chest, triceps and front delts', () => {
    expect(musclesOf(builtIns.get('0025'))).toMatchObject({
      chest: 1,
      triceps: 0.4,
      'front-delts': 0.4,
    })
  })


  it('maps common row variations to the upper back, biceps and rear deltoids', () => {
    for (const id of ['0027', '0293', '0499', '0861']) {
      expect(musclesOf(builtIns.get(id))).toMatchObject({
        'upper-back': 1,
        biceps: 0.4,
        'rear-delts': 0.4,
      })
    }
  })
})


describe('explicit muscle groups', () => {
  it('names the first group Primary and each later group a Secondary at 0.4', () => {
    const custom = { id: 'c-press', name: 'My Press', muscleGroups: ['chest', 'triceps'] }
    expect(musclesOf(custom)).toEqual({ chest: 1, triceps: 0.4 })
  })
})

describe('catalogue secondary additions', () => {
  it('enriches the muscle map without mutating the raw dataset', () => {
    const raw = EXDB.find(e => e.id === '0027')
    expect(raw.sm).not.toContain('rear deltoids')
    expect(smOf(raw)).toContain('rear deltoids')
    expect(musclesOf(raw)).toHaveProperty('rear-delts')
  })
})

describe('hamstring hinge catalogue curations and set distribution', () => {
  const HINGE_IDS = [
    '0085', '1459',
    '0116', '0432', '0434', '1009', '1023',
    '1756', '1757', '2805',
    '0115',
  ]

  it('curates primary to hamstring and secondaries to gluteal and lower-back for all hinge variations', () => {
    for (const id of HINGE_IDS) {
      expect(primaryMuscleOf(builtIns.get(id))).toBe('hamstring')
      const secondaries = secondaryMusclesOf(builtIns.get(id))
      expect(secondaries).toContain('gluteal')
      expect(secondaries).toContain('lower-back')
      expect(musclesOf(builtIns.get(id))).toEqual({
        hamstring: 1,
        gluteal: 0.4,
        'lower-back': 0.4,
      })
    }
  })

  it('resolves string exercise IDs transparently in musclesOf', () => {
    expect(musclesOf(builtIns.get('0085'))).toEqual({
      hamstring: 1,
      gluteal: 0.4,
      'lower-back': 0.4,
    })
  })

  it('continues to enrich rear delts for existing row variations', () => {
    for (const id of ['0027', '0293', '0499', '0861']) {
      expect(musclesOf(builtIns.get(id))).toMatchObject({
        'upper-back': 1,
        biceps: 0.4,
        'rear-delts': 0.4,
      })
    }
  })
})



describe('lower-body movement corrections', () => {
  it('credits a back squat to quads, with glutes and adductors secondary', () => {
    expect(musclesOf(builtIns.get('0043'))).toEqual({ quadriceps: 1, gluteal: 0.4, adductors: 0.4 })
  })

  it.each([
    ['front squat', '0042', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['sled hack squat', '0743', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['goblet squat', '1760', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['leg press', '0739', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['lunge', '0054', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['split squat', '2368', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['step-up', '0431', { quadriceps: 1, gluteal: 0.4, adductors: 0.4 }],
    ['hip thrust', '3236', { gluteal: 1, hamstring: 0.4 }],
    ['glute bridge', '1409', { gluteal: 1, hamstring: 0.4 }],
    ['deadlift', '0032', { gluteal: 1, hamstring: 0.4, 'lower-back': 0.4, quadriceps: 0.4, trapezius: 0.4, forearm: 0.4 }],
    ['rack pull', '0074', { gluteal: 1, hamstring: 0.4, 'lower-back': 0.4, quadriceps: 0.4, trapezius: 0.4, forearm: 0.4 }],
    ['Romanian deadlift', '0085', { hamstring: 1, gluteal: 0.4, 'lower-back': 0.4 }],
    ['lying leg curl', '0586', { hamstring: 1, calves: 0.4 }],
    ['kneeling leg curl', '0582', { hamstring: 1, calves: 0.4 }],
    ['leg extension', '0585', { quadriceps: 1 }],
    ['standing calf raise', '1372', { calves: 1 }],
    ['seated calf raise', '0088', { calves: 1 }],
    ['back extension', '0489', { 'lower-back': 1, gluteal: 0.4, hamstring: 0.4 }],
  ])('credits a %s (%s) with its corrected weights', (_name, id, weights) => {
    expect(musclesOf(builtIns.get(id))).toEqual(weights)
  })

  it('shows the corrected primary in the Library filter and exercise detail', () => {
    expect(matchesMuscleFilter(builtIns.get('0043'), 'quadriceps')).toBe(true)
    expect(isSecondaryMuscleMatch(builtIns.get('0043'), 'quadriceps')).toBe(false)
    expect(isSecondaryMuscleMatch(builtIns.get('0043'), 'gluteal')).toBe(true)
    expect(matchesMuscleFilter(builtIns.get('0043'), 'hamstring')).toBe(false)
    expect(matchesMuscleFilter(builtIns.get('0585'), 'hamstring')).toBe(false)
    expect(primaryMuscleName(builtIns.get('0043'))).toBe('Quads')
    expect(primaryMuscleName(builtIns.get('0739'))).toBe('Quads')
  })

  it('keeps catalogue tags on an exercise the review left out', () => {
    expect(musclesOf(builtIns.get('1489'))).toEqual({ quadriceps: 1, calves: 0.4, gluteal: 0.4 })
    expect(musclesOf(builtIns.get('2798'))).toEqual({ quadriceps: 1, gluteal: 0.4, hamstring: 0.4, calves: 0.4 })
  })

  it('keeps the muscles a lifter picked for a custom squat', () => {
    const custom = { id: 'custom-squat', name: 'My squat', bodyPart: 'upper legs', tg: 'glutes', sm: ['hamstrings'] }
    expect(musclesOf(custom)).toEqual({ gluteal: 1, hamstring: 0.4 })
  })
})

describe('upper-body and core movement corrections', () => {
  it.each([
    ['barbell bench press', '0025', { chest: 1, 'front-delts': 0.4, triceps: 0.4 }],
    ['barbell incline bench press', '0047', { chest: 1, 'front-delts': 0.4, triceps: 0.4 }],
    ['standing military press', '1456', { 'front-delts': 1, 'side-delts': 0.4, triceps: 0.4 }],
    ['dumbbell lateral raise', '0334', { 'side-delts': 1, trapezius: 0.4 }],
    ['rope rear-delt row (face pull)', '0203', { 'rear-delts': 1, 'upper-back': 0.4, trapezius: 0.4 }],
    ['band reverse fly (face pull)', '0993', { 'rear-delts': 1, 'upper-back': 0.4, trapezius: 0.4 }],
    ['barbell upright row', '0120', { 'side-delts': 1, trapezius: 0.4, biceps: 0.4 }],
    ['barbell bent over row', '0027', { 'upper-back': 1, lats: 0.4, 'rear-delts': 0.4, biceps: 0.4 }],
    ['cable pulldown', '0198', { lats: 1, 'upper-back': 0.4, biceps: 0.4 }],
    ['pull-up', '0652', { lats: 1, 'upper-back': 0.4, biceps: 0.4 }],
    ['cable triceps pushdown', '0241', { triceps: 1 }],
    ['barbell curl', '0031', { biceps: 1, forearm: 0.4 }],
    ['dumbbell hammer curl', '0313', { forearm: 1, biceps: 0.4 }],
    ['crunch', '0274', { abs: 1, obliques: 0.4 }],
  ])('credits a %s (%s) with its corrected weights', (_name, id, weights) => {
    expect(musclesOf(builtIns.get(id))).toEqual(weights)
  })

  const TABLE = {
    'pull-up, chin-up, pulldown': { lats: 1, 'upper-back': 0.4, biceps: 0.4 },
    pullover: { lats: 1, chest: 0.4, triceps: 0.4 },
    row: { 'upper-back': 1, lats: 0.4, 'rear-delts': 0.4, biceps: 0.4 },
    'face pull, rear-delt raise, reverse fly': { 'rear-delts': 1, 'upper-back': 0.4, trapezius: 0.4 },
    shrug: { trapezius: 1, forearm: 0.4 },
    'lateral raise': { 'side-delts': 1, trapezius: 0.4 },
    'upright row': { 'side-delts': 1, trapezius: 0.4, biceps: 0.4 },
    'front raise': { 'front-delts': 1 },
    'overhead press': { 'front-delts': 1, 'side-delts': 0.4, triceps: 0.4 },
    'bench, chest press, push-up, chest dip, incline press': { chest: 1, 'front-delts': 0.4, triceps: 0.4 },
    'close-grip bench, triceps dip': { triceps: 1, chest: 0.4, 'front-delts': 0.4 },
    'fly, crossover, pec deck': { chest: 1, 'front-delts': 0.4 },
    'triceps extension, pushdown, kickback': { triceps: 1 },
    curl: { biceps: 1, forearm: 0.4 },
    'hammer and reverse curl': { forearm: 1, biceps: 0.4 },
    'crunch, sit-up': { abs: 1, obliques: 0.4 },
    'leg raise': { abs: 1, 'hip-flexors': 0.4 },
    'twist, woodchop': { obliques: 1, abs: 0.4 },
    'plank, rollout': { abs: 1, obliques: 0.4 },
  }

  it('covers every row of the table', () => {
    expect(UPPER_BODY_CORRECTIONS.map(p => p.pattern).sort()).toEqual(Object.keys(TABLE).sort())
  })

  it.each(Object.entries(TABLE))('credits every reviewed %s id with the table weights', (pattern, weights) => {
    const { ids } = UPPER_BODY_CORRECTIONS.find(p => p.pattern === pattern)
    for (const id of ids) expect([id, musclesOf(builtIns.get(id))]).toEqual([id, weights])
  })

  it('shows the corrected primary in the Library filter and exercise detail', () => {
    expect(primaryMuscleName(builtIns.get('0313'))).toBe('Forearms')
    expect(primaryMuscleName(builtIns.get('0687'))).toBe('Obliques')
    expect(matchesMuscleFilter(builtIns.get('0027'), 'lats')).toBe(true)
    expect(isSecondaryMuscleMatch(builtIns.get('0027'), 'lats')).toBe(true)
    expect(matchesMuscleFilter(builtIns.get('0241'), 'front-delts')).toBe(false)
  })

  it('keeps catalogue tags on a combination move the review left out', () => {
    expect(musclesOf(builtIns.get('3547'))).toEqual({ biceps: 1, 'front-delts': 0.4 })
  })
})

describe('canonical muscle filter taxonomy & extraction helpers', () => {
  it('correctly extracts primary muscle from catalogue exercises and custom exercises', async () => {
    const { primaryMuscleOf } = await import('./muscles.js')
    expect(primaryMuscleOf(builtIns.get('0025'))).toBe('chest')
    expect(primaryMuscleOf(builtIns.get('0027'))).toBe('upper-back')
    expect(primaryMuscleOf(builtIns.get('0043'))).toBe('quadriceps')
    expect(primaryMuscleOf({ id: 'c1', name: 'Incline Curl', tg: 'biceps', bodyPart: 'upper arms' })).toBe('biceps')
    expect(primaryMuscleOf({ id: 'c2', name: 'Leg Extension', tg: 'quads', bodyPart: 'upper legs' })).toBe('quadriceps')
    expect(primaryMuscleOf({ id: 'c3', name: 'Pullup', bodyPart: 'back' })).toBe('lats')
    expect(primaryMuscleOf({ id: 'c4', name: 'Bench', bodyPart: 'chest' })).toBe('chest')
    expect(primaryMuscleOf({ id: 'c5', name: 'Treadmill', bodyPart: 'cardio' })).toBe('cardio')
    expect(primaryMuscleOf({ id: 'c6', name: 'Running', tg: 'cardiovascular system', bodyPart: 'cardio' })).toBe('cardio')
  })

  it('correctly extracts secondary muscles excluding the primary muscle', async () => {
    const { secondaryMusclesOf } = await import('./muscles.js')
    const benchSm = secondaryMusclesOf(builtIns.get('0025'))
    expect(benchSm).toContain('triceps')
    expect(benchSm).toContain('front-delts')
    expect(benchSm).not.toContain('chest')

    const rowSm = secondaryMusclesOf(builtIns.get('0027'))
    expect(rowSm).toContain('biceps')
    expect(rowSm).toContain('rear-delts')
    expect(rowSm).not.toContain('upper-back')

    const squatSm = secondaryMusclesOf(builtIns.get('0043'))
    expect(squatSm).toContain('gluteal')
    expect(squatSm).not.toContain('hamstring')
    expect(squatSm).not.toContain('quadriceps')

    const customSm = secondaryMusclesOf({ id: 'c1', name: 'Hammer Curl', tg: 'biceps', sm: ['forearms', 'brachialis'] })
    expect(customSm).toEqual(['forearm'])

    expect(secondaryMusclesOf({ id: 'c5', bodyPart: 'cardio' })).toEqual([])

    const legacyBackSm = secondaryMusclesOf({ id: 'c3', bodyPart: 'back' })
    expect(legacyBackSm).toContain('upper-back')
    expect(legacyBackSm).toContain('lower-back')
    expect(legacyBackSm).not.toContain('lats')
  })

  it('matches muscle filter for primary, secondary, and cardio movements', async () => {
    const { matchesMuscleFilter } = await import('./muscles.js')
    const bench = builtIns.get('0025')

    expect(matchesMuscleFilter(bench, '')).toBe(true)
    expect(matchesMuscleFilter(bench, null)).toBe(true)

    expect(matchesMuscleFilter(bench, 'chest')).toBe(true)
    expect(matchesMuscleFilter(bench, 'pectorals')).toBe(true)

    expect(matchesMuscleFilter(bench, 'triceps')).toBe(true)
    expect(matchesMuscleFilter(bench, 'front-delts')).toBe(true)
    expect(matchesMuscleFilter(bench, 'shoulders')).toBe(true)

    expect(matchesMuscleFilter(bench, 'biceps')).toBe(false)
    expect(matchesMuscleFilter(bench, 'quadriceps')).toBe(false)
    expect(matchesMuscleFilter(bench, 'cardio')).toBe(false)

    const cardioEx = { id: 'c1', bodyPart: 'cardio', tg: 'cardio' }
    expect(matchesMuscleFilter(cardioEx, 'cardio')).toBe(true)
    expect(matchesMuscleFilter(cardioEx, 'chest')).toBe(false)
  })

  it('derives legacy bodypart from canonical muscle group via bodypartForMuscle', async () => {
    const { bodypartForMuscle } = await import('./muscles.js')
    expect(bodypartForMuscle('trapezius')).toBe('neck')
    expect(bodypartForMuscle('traps')).toBe('neck')
    expect(bodypartForMuscle('front-delts')).toBe('shoulders')
    expect(bodypartForMuscle('rear-delts')).toBe('shoulders')
    expect(bodypartForMuscle('chest')).toBe('chest')
    expect(bodypartForMuscle('upper-back')).toBe('back')
    expect(bodypartForMuscle('lats')).toBe('back')
    expect(bodypartForMuscle('LATS')).toBe('back')
    expect(bodypartForMuscle('serratus')).toBe('chest')
    expect(bodypartForMuscle('biceps')).toBe('upper arms')
    expect(bodypartForMuscle('triceps')).toBe('upper arms')
    expect(bodypartForMuscle('forearm')).toBe('lower arms')
    expect(bodypartForMuscle('abs')).toBe('waist')
    expect(bodypartForMuscle('obliques')).toBe('waist')
    expect(bodypartForMuscle('lower-back')).toBe('back')
    expect(bodypartForMuscle('gluteal')).toBe('upper legs')
    expect(bodypartForMuscle('quadriceps')).toBe('upper legs')
    expect(bodypartForMuscle('hamstring')).toBe('upper legs')
    expect(bodypartForMuscle('adductors')).toBe('upper legs')
    expect(bodypartForMuscle('hip-flexors')).toBe('upper legs')
    expect(bodypartForMuscle('calves')).toBe('lower legs')
    expect(bodypartForMuscle('tibialis')).toBe('lower legs')
    expect(bodypartForMuscle('cardio')).toBe('cardio')
  })

  it('determines whether an exercise matched as a secondary muscle', async () => {
    const { isSecondaryMuscleMatch } = await import('./muscles.js')
    const bench = builtIns.get('0025')

    expect(isSecondaryMuscleMatch(bench, 'triceps')).toBe(true)
    expect(isSecondaryMuscleMatch(bench, 'front-delts')).toBe(true)
    expect(isSecondaryMuscleMatch(bench, 'shoulders')).toBe(true)
    expect(isSecondaryMuscleMatch(builtIns.get('0025'), 'triceps')).toBe(true)

    expect(isSecondaryMuscleMatch(bench, 'chest')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'biceps')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'cardio')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'favorites')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, '')).toBe(false)
  })

  it('normalizes cardio target strings case-insensitively', async () => {
    const { primaryMuscleOf, secondaryMusclesOf, canonicalMuscle } = await import('./muscles.js')
    expect(canonicalMuscle('Cardiovascular System')).toBe('cardio')
    expect(canonicalMuscle('Cardio')).toBe('cardio')
    expect(primaryMuscleOf({ id: 'c1', tg: 'Cardiovascular System' })).toBe('cardio')
    expect(secondaryMusclesOf({ id: 'c1', tg: 'Cardiovascular System' })).toEqual([])
  })
})

describe('lats taxonomy expansion', () => {
  it('resolves lats aliases to lats and keeps rhomboids on upper-back', async () => {
    const { canonicalMuscle, resolveMuscleSlug } = await import('./muscles.js')
    expect(canonicalMuscle('lats')).toBe('lats')
    expect(canonicalMuscle('LATS')).toBe('lats')
    expect(canonicalMuscle('Latissimus Dorsi')).toBe('lats')
    expect(canonicalMuscle('latissimus dorsi')).toBe('lats')
    expect(resolveMuscleSlug('LATS')).toBe('lats')
    expect(resolveMuscleSlug('LATISSIMUS DORSI')).toBe('lats')
    expect(canonicalMuscle('rhomboids')).toBe('upper-back')
    expect(canonicalMuscle('RHOMBOIDS')).toBe('upper-back')
    expect(canonicalMuscle('upper back')).toBe('upper-back')
    expect(canonicalMuscle('back')).toBe('upper-back')
    expect(resolveMuscleSlug('back')).toBe('upper-back')
  })

  it('names lats Primary and the other back muscles Secondaries for legacy { bodyPart: back }', async () => {
    const { musclesOf } = await import('./muscles.js')
    const legacy = { id: 'c-back', name: 'Old Pull', bodyPart: 'back' }
    expect(musclesOf(legacy)).toEqual({ lats: 1, 'upper-back': 0.4, 'lower-back': 0.4 })
  })

  it('correctly handles lat-dominant and upper-back-dominant catalogue entries with cross-credit', async () => {
    const { primaryMuscleOf, secondaryMusclesOf, matchesMuscleFilter, isSecondaryMuscleMatch, musclesOf } = await import('./muscles.js')
    const latEx = builtIns.get('0007')
    expect(primaryMuscleOf(latEx)).toBe('lats')
    const latSm = secondaryMusclesOf(latEx)
    expect(latSm).toContain('biceps')
    expect(latSm).toContain('upper-back')
    expect(latSm).not.toContain('lats')
    expect(musclesOf(latEx)).toEqual({ lats: 1, 'upper-back': 0.4, biceps: 0.4 })
    expect(matchesMuscleFilter(latEx, 'lats')).toBe(true)
    expect(matchesMuscleFilter(latEx, 'upper-back')).toBe(true)
    expect(isSecondaryMuscleMatch(latEx, 'upper-back')).toBe(true)
    expect(isSecondaryMuscleMatch(latEx, 'lats')).toBe(false)

    const rowEx = builtIns.get('0027')
    expect(primaryMuscleOf(rowEx)).toBe('upper-back')
    const rowSm = secondaryMusclesOf(rowEx)
    expect(rowSm).not.toContain('upper-back')
    expect(musclesOf(rowEx)).toMatchObject({ 'upper-back': 1 })
    expect(matchesMuscleFilter(rowEx, 'upper-back')).toBe(true)
    expect(isSecondaryMuscleMatch(rowEx, 'lats')).toBe(true)

    const latWithRhomboids = { id: 'c-lat', name: 'Custom Pulldown', tg: 'lats', sm: ['rhomboids'], bodyPart: 'back' }
    expect(primaryMuscleOf(latWithRhomboids)).toBe('lats')
    expect(secondaryMusclesOf(latWithRhomboids)).toEqual(['upper-back'])
    expect(musclesOf(latWithRhomboids)).toEqual({ lats: 1, 'upper-back': 0.4 })
    const dup = { id: 'c-dup', name: 'Dup', tg: 'lats', sm: ['lats', 'latissimus dorsi'], bodyPart: 'back' }
    expect(secondaryMusclesOf(dup)).toEqual([])
    expect(musclesOf(dup)).toEqual({ lats: 1 })
  })

  it('handles case-insensitive lats slug via canonicalMuscle and resolveMuscleSlug', async () => {
    const { canonicalMuscle, resolveMuscleSlug, bodypartForMuscle } = await import('./muscles.js')
    expect(canonicalMuscle('Lats')).toBe('lats')
    expect(canonicalMuscle('LATS')).toBe('lats')
    expect(canonicalMuscle('LaTs')).toBe('lats')
    expect(resolveMuscleSlug('Lats')).toBe('lats')
    expect(resolveMuscleSlug('LATS')).toBe('lats')
    expect(bodypartForMuscle('lats')).toBe('back')
    expect(bodypartForMuscle('Lats')).toBe('back')
    expect(bodypartForMuscle('LATS')).toBe('back')
  })

  it('reinterprets a historic 2-way back snapshot and leaves a frozen 3-way one as it was', async () => {
    const { musclesOf } = await import('./muscles.js')
    const staleSnapshot = { name: 'Old Back Lift', bodyPart: 'back', muscleWeights: { 'upper-back': 0.75, 'lower-back': 0.25 } }
    expect(musclesOf(staleSnapshot)).toEqual({ lats: 1, 'upper-back': 0.4, 'lower-back': 0.4 })
    const freshSnapshot = { name: 'New Back Lift', bodyPart: 'back', muscleWeights: { lats: 0.5, 'upper-back': 0.35, 'lower-back': 0.15 } }
    expect(musclesOf(freshSnapshot)).toEqual({ lats: 0.5, 'upper-back': 0.35, 'lower-back': 0.15 })
    const explicitSnapshot = { name: 'Row', bodyPart: 'back', muscleWeights: { 'upper-back': 1, biceps: 0.4 }, muscleGroups: ['upper-back', 'biceps'] }
    expect(musclesOf(explicitSnapshot)).toEqual({ 'upper-back': 1, biceps: 0.4 })
    const { canonicalMuscle } = await import('./muscles.js')
    expect(canonicalMuscle('latissimus')).toBe('lats')
  })
})

describe('legacy custom exercises and BY_BODYPART fallbacks', () => {
  it('resolves primary and secondary muscles across all 10 legacy body parts', async () => {
    const { primaryMuscleOf, secondaryMusclesOf, matchesMuscleFilter, isSecondaryMuscleMatch, musclesOf } = await import('./muscles.js')

    const legacyChest = { id: 'c-chest', name: 'Old Fly', bodyPart: 'chest' }
    expect(primaryMuscleOf(legacyChest)).toBe('chest')
    expect(secondaryMusclesOf(legacyChest)).toEqual([])
    expect(matchesMuscleFilter(legacyChest, 'chest')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyChest, 'chest')).toBe(false)
    expect(musclesOf(legacyChest)).toEqual({ chest: 1 })

    const legacyBack = { id: 'c-back', name: 'Old Pull', bodyPart: 'back' }
    expect(primaryMuscleOf(legacyBack)).toBe('lats')
    expect(secondaryMusclesOf(legacyBack)).toEqual(['upper-back', 'lower-back'])
    expect(matchesMuscleFilter(legacyBack, 'lats')).toBe(true)
    expect(matchesMuscleFilter(legacyBack, 'upper-back')).toBe(true)
    expect(matchesMuscleFilter(legacyBack, 'lower-back')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyBack, 'lats')).toBe(false)
    expect(isSecondaryMuscleMatch(legacyBack, 'upper-back')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyBack, 'lower-back')).toBe(true)
    expect(musclesOf(legacyBack)).toEqual({ lats: 1, 'upper-back': 0.4, 'lower-back': 0.4 })

    const legacyShoulders = { id: 'c-sh', name: 'Old Press', bodyPart: 'shoulders' }
    expect(primaryMuscleOf(legacyShoulders)).toBe('front-delts')
    expect(secondaryMusclesOf(legacyShoulders)).toEqual(['side-delts', 'rear-delts'])
    expect(matchesMuscleFilter(legacyShoulders, 'shoulders')).toBe(true)
    expect(musclesOf(legacyShoulders)).toEqual({ 'front-delts': 1, 'side-delts': 0.4, 'rear-delts': 0.4 })

    const legacyUpperArms = { id: 'c-arms', name: 'Old Arm Lift', bodyPart: 'upper arms' }
    expect(primaryMuscleOf(legacyUpperArms)).toBe('biceps')
    expect(secondaryMusclesOf(legacyUpperArms)).toEqual(['triceps'])
    expect(matchesMuscleFilter(legacyUpperArms, 'biceps')).toBe(true)
    expect(matchesMuscleFilter(legacyUpperArms, 'triceps')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyUpperArms, 'biceps')).toBe(false)
    expect(isSecondaryMuscleMatch(legacyUpperArms, 'triceps')).toBe(true)
    expect(musclesOf(legacyUpperArms)).toEqual({ biceps: 1, triceps: 0.4 })

    const legacyLowerArms = { id: 'c-larms', name: 'Old Wrist Roll', bodyPart: 'lower arms' }
    expect(primaryMuscleOf(legacyLowerArms)).toBe('forearm')
    expect(secondaryMusclesOf(legacyLowerArms)).toEqual([])
    expect(matchesMuscleFilter(legacyLowerArms, 'forearm')).toBe(true)
    expect(musclesOf(legacyLowerArms)).toEqual({ forearm: 1 })

    const legacyWaist = { id: 'c-waist', name: 'Old Crunch', bodyPart: 'waist' }
    expect(primaryMuscleOf(legacyWaist)).toBe('abs')
    expect(secondaryMusclesOf(legacyWaist)).toEqual(['obliques'])
    expect(matchesMuscleFilter(legacyWaist, 'abs')).toBe(true)
    expect(matchesMuscleFilter(legacyWaist, 'obliques')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyWaist, 'abs')).toBe(false)
    expect(isSecondaryMuscleMatch(legacyWaist, 'obliques')).toBe(true)
    expect(musclesOf(legacyWaist)).toEqual({ abs: 1, obliques: 0.4 })

    const legacyUpperLegs = { id: 'c-ulegs', name: 'Old Leg Move', bodyPart: 'upper legs' }
    expect(primaryMuscleOf(legacyUpperLegs)).toBe('quadriceps')
    expect(secondaryMusclesOf(legacyUpperLegs)).toEqual(['hamstring', 'gluteal'])
    expect(matchesMuscleFilter(legacyUpperLegs, 'quadriceps')).toBe(true)
    expect(matchesMuscleFilter(legacyUpperLegs, 'hamstring')).toBe(true)
    expect(matchesMuscleFilter(legacyUpperLegs, 'gluteal')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyUpperLegs, 'quadriceps')).toBe(false)
    expect(isSecondaryMuscleMatch(legacyUpperLegs, 'hamstring')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyUpperLegs, 'gluteal')).toBe(true)
    expect(musclesOf(legacyUpperLegs)).toEqual({ quadriceps: 1, hamstring: 0.4, gluteal: 0.4 })

    const legacyLowerLegs = { id: 'c-llegs', name: 'Old Calf Raise', bodyPart: 'lower legs' }
    expect(primaryMuscleOf(legacyLowerLegs)).toBe('calves')
    expect(secondaryMusclesOf(legacyLowerLegs)).toEqual(['tibialis'])
    expect(matchesMuscleFilter(legacyLowerLegs, 'calves')).toBe(true)
    expect(matchesMuscleFilter(legacyLowerLegs, 'tibialis')).toBe(true)
    expect(isSecondaryMuscleMatch(legacyLowerLegs, 'calves')).toBe(false)
    expect(isSecondaryMuscleMatch(legacyLowerLegs, 'tibialis')).toBe(true)
    expect(musclesOf(legacyLowerLegs)).toEqual({ calves: 1, tibialis: 0.4 })

    const legacyNeck = { id: 'c-neck', name: 'Old Shrug', bodyPart: 'neck' }
    expect(primaryMuscleOf(legacyNeck)).toBe('trapezius')
    expect(secondaryMusclesOf(legacyNeck)).toEqual([])
    expect(matchesMuscleFilter(legacyNeck, 'trapezius')).toBe(true)
    expect(musclesOf(legacyNeck)).toEqual({ trapezius: 1 })

    const legacyCardio = { id: 'c-cardio', name: 'Old Run', bodyPart: 'cardio' }
    expect(primaryMuscleOf(legacyCardio)).toBe('cardio')
    expect(secondaryMusclesOf(legacyCardio)).toEqual([])
    expect(matchesMuscleFilter(legacyCardio, 'cardio')).toBe(true)
    expect(musclesOf(legacyCardio)).toEqual({})
  })

  it('keeps explicit empty secondary muscles when tg is set, without falling back to bodypart secondaries', async () => {
    const { primaryMuscleOf, secondaryMusclesOf } = await import('./muscles.js')

    const explicitBicepIsolation = {
      id: 'c-iso-1',
      name: 'Strict Preacher Curl',
      tg: 'biceps',
      sm: [],
      bodyPart: 'upper arms',
    }

    expect(primaryMuscleOf(explicitBicepIsolation)).toBe('biceps')
    expect(secondaryMusclesOf(explicitBicepIsolation)).toEqual([])
  })
})

describe('muscleWeightsOf', () => {
  it('reads own metadata first, then the live catalogue, then a deleted custom snapshot', () => {
    const customs = catalogueOf([{ id: 'c-live', name: 'Curl', tg: 'biceps' }])
    expect(muscleWeightsOf({ id: 'c-live', muscleSnapshot: { muscleWeights: { chest: 1 } } }, customs)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: { triceps: 1 } }, customs)).toEqual({ triceps: 1 })
    expect(muscleWeightsOf({
      id: 'c-gone',
      muscleWeights: { triceps: 1 },
      muscleSnapshot: { muscleWeights: { chest: 1 } },
    }, customs)).toEqual({ triceps: 1 })
    expect(muscleWeightsOf({ id: 'c-gone', muscleSnapshot: { muscleWeights: { chest: 1 } } }, customs)).toEqual({ chest: 1 })
    expect(muscleWeightsOf({ id: 'c-gone' }, customs)).toEqual({})
    expect(muscleWeightsOf(null, customs)).toEqual({})
  })
})


describe('primaryMuscleName', () => {
  it('names a bench press "Chest", not the dataset\'s "pectorals"', () => {
    expect(builtIns.get('0025').tg).toBe('pectorals')
    expect(primaryMuscleName(builtIns.get('0025'))).toBe('Chest')
  })

  it('falls back to the dataset spelling for an exercise that maps to no drawable muscle', () => {
    expect(primaryMuscleName({ id: 'c-odd', name: 'Jaw clench', tg: 'jaw' })).toBe('jaw')
  })

  it('falls through to the custom exercise\'s tg then bp when no muscle resolves', () => {
    expect(primaryMuscleName({ id: 'c-odd', name: 'Odd', tg: 'jaw', bodyPart: 'face' })).toBe('jaw')
    expect(primaryMuscleName({ id: 'c-odd2', name: 'Odd', bodyPart: 'face' })).toBe('face')
  })
})

describe('muscleName', () => {
  it('names every muscle slug, filter chip and pickable muscle', () => {
    for (const slug of new Set([...MUSCLES, ...PICKABLE_MUSCLES, ...FILTER_MUSCLES])) {
      expect(muscleName(slug), slug).not.toBe(slug)
    }
  })

  it('falls back to the slug for an unknown muscle and to an empty string for none', () => {
    expect(muscleName('quadriceps')).toBe('Quads')
    expect(muscleName('mystery-muscle')).toBe('mystery-muscle')
    expect(muscleName('')).toBe('')
    expect(muscleName(null)).toBe('')
    expect(muscleName(undefined)).toBe('')
  })
})

describe('where an exercise keeps its muscles', () => {
  it('reads a lone group written as a string, under any of the three keys', () => {
    expect(musclesOf({ muscleGroups: 'chest' })).toEqual({ chest: 1 })
    expect(musclesOf({ muscles: ['biceps', 'forearms'] })).toEqual({ biceps: 1, forearm: 0.4 })
    expect(musclesOf({ targetMuscles: ['lats', 'biceps'] })).toEqual({ lats: 1, biceps: 0.4 })
  })

  it('treats an empty group list as none and reads tg, mg and sm instead', () => {
    expect(musclesOf({ muscleGroups: '', tg: 'chest' })).toEqual({ chest: 1 })
    expect(musclesOf({ muscleGroups: [], tg: 'chest', mg: 'triceps' })).toEqual({ chest: 1, triceps: 0.4 })
    expect(musclesOf({ muscles: [], tg: 'lats' })).toEqual({ lats: 1 })
    expect(musclesOf({ targetMuscles: [], tg: 'abs' })).toEqual({ abs: 1 })
  })

  it('reads sm given as a single string, and ignores a blank one', () => {
    expect(musclesOf({ tg: 'chest', sm: 'triceps' })).toEqual({ chest: 1, triceps: 0.4 })
    expect(secondaryMusclesOf({ tg: 'chest', sm: 'triceps' })).toEqual(['triceps'])
    expect(musclesOf({ bodyPart: 'chest', sm: '' })).toEqual({ chest: 1 })
  })

  it('credits tg, mg and sm when there are no explicit groups', () => {
    expect(musclesOf({ tg: 'chest', mg: 'biceps', sm: ['triceps', 'abs'] })).toEqual({
      chest: 1, biceps: 0.4, triceps: 0.4, abs: 0.4,
    })
  })

  it('reads an Entry\'s frozen muscleSnapshot only when the Entry has no muscles of its own', () => {
    const snapshot = { muscleGroups: ['chest', 'triceps'] }
    expect(musclesOf({ id: 'x', muscleSnapshot: snapshot })).toEqual({ chest: 1, triceps: 0.4 })
    expect(primaryMuscleOf({ id: 'x', muscleSnapshot: snapshot })).toBe('chest')
    expect(musclesOf({ id: 'x', tg: 'lats', muscleSnapshot: snapshot })).toEqual({ lats: 1 })
    expect(musclesOf({ id: 'x', muscleSnapshot: [] })).toEqual({})
    expect(musclesOf({ id: 'x', muscleSnapshot: null, bodyPart: 'chest' })).toEqual({ chest: 1 })
  })

  it('counts muscleWeights as the Entry\'s own muscles when it has at least one, else asks the catalogue', () => {
    const catalogue = catalogueOf([{ id: 'c-live', name: 'Curl', tg: 'biceps' }])
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: { chest: 1 } }, catalogue)).toEqual({ chest: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: {} }, catalogue)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: null }, catalogue)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: 'chest' }, catalogue)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleWeights: ['chest'] }, catalogue)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf({ id: 'c-live', muscleGroups: ['abs'] }, catalogue)).toEqual({ abs: 1 })
    expect(muscleWeightsOf({ id: 'c-live', tg: 'lats' }, catalogue)).toEqual({ lats: 1 })
    expect(muscleWeightsOf({ id: 'c-live', mg: 'abs' }, catalogue)).toEqual({ abs: 0.4 })
    expect(muscleWeightsOf({ id: 'c-live', sm: ['abs'] }, catalogue)).toEqual({ abs: 0.4 })
    expect(muscleWeightsOf({ id: 'c-live', tg: '', mg: '', sm: [''] }, catalogue)).toEqual({ biceps: 1 })
    expect(muscleWeightsOf('c-live', catalogue)).toEqual({})
  })
})

describe('muscle weights saved on an exercise', () => {
  it('credits only positive finite weights for known muscles, keeping the largest per muscle', () => {
    expect(musclesOf({ muscleWeights: { chest: 0, triceps: 0.4, biceps: -1, abs: 'x', bogus: 1, lats: '1' } }))
      .toEqual({ triceps: 0.4, lats: 1 })
  })

  it('spreads a plain Shoulders weight over the heads: a Primary weight gives all three, a lesser one only the front', () => {
    expect(musclesOf({ muscleWeights: { shoulders: 1 } })).toEqual({ 'front-delts': 1, 'side-delts': 0.4, 'rear-delts': 0.4 })
    expect(musclesOf({ muscleWeights: { shoulders: 0.4 } })).toEqual({ 'front-delts': 0.4 })
    expect(musclesOf({ muscleWeights: { delts: 0.7, 'side-delts': 1 } })).toEqual({ 'front-delts': 0.4, 'side-delts': 1 })
  })

  it('falls back to the other fields when no weight is usable', () => {
    expect(musclesOf({ bodyPart: 'chest', muscleWeights: { chest: 0 } })).toEqual({ chest: 1 })
    expect(musclesOf({ bodyPart: 'chest', muscleWeights: { bogus: 1 } })).toEqual({ chest: 1 })
    expect(musclesOf({ bodyPart: 'chest', muscleWeights: 'abs' })).toEqual({ chest: 1 })
    expect(musclesOf({ bodyPart: 'chest', muscleWeights: null })).toEqual({ chest: 1 })
  })

  it('keeps a back snapshot that credits lats, and one whose exercise names its muscles', () => {
    expect(musclesOf({ bodyPart: 'back', muscleWeights: { lats: 1, 'upper-back': 0.4 } })).toEqual({ lats: 1, 'upper-back': 0.4 })
    expect(musclesOf({ bodyPart: 'back', muscleWeights: { 'upper-back': 0.75 }, muscleGroups: ['upper-back'] }))
      .toEqual({ 'upper-back': 0.75 })
    expect(musclesOf({ bodyPart: 'chest', muscleWeights: { 'upper-back': 0.75 } })).toEqual({ 'upper-back': 0.75 })
    expect(musclesOf({ muscleWeights: { 'upper-back': 0.75 } })).toEqual({ 'upper-back': 0.75 })
  })

  it('falls back to the body part when nothing else credits a muscle', () => {
    expect(musclesOf({ tg: 'bogus', bodyPart: 'chest' })).toEqual({ chest: 1 })
    expect(musclesOf({ tg: 'bogus', bodyPart: 'nowhere' })).toEqual({})
    expect(musclesOf({ tg: 'cardio', bodyPart: 'chest' })).toEqual({ chest: 1 })
    expect(musclesOf(null)).toEqual({})
  })
})

describe('exerciseMuscleSnapshot', () => {
  it('returns an empty snapshot for nothing or a non-object', () => {
    expect(exerciseMuscleSnapshot(null)).toEqual({})
    expect(exerciseMuscleSnapshot(undefined)).toEqual({})
    expect(exerciseMuscleSnapshot('0025')).toEqual({})
  })

  it('freezes name, body part and weights only when the exercise has them', () => {
    expect(exerciseMuscleSnapshot({ name: 'Curl', bodyPart: 'upper arms', tg: 'biceps' })).toEqual({
      name: 'Curl', bodyPart: 'upper arms', muscleWeights: { biceps: 1 }, muscleGroups: ['biceps'],
    })
    expect(exerciseMuscleSnapshot({ name: null, bodyPart: null, tg: 'biceps' })).toEqual({
      muscleWeights: { biceps: 1 }, muscleGroups: ['biceps'],
    })
    expect(exerciseMuscleSnapshot({ id: 'x' })).toEqual({})
    expect(exerciseMuscleSnapshot({ bodyPart: 'chest' })).toEqual({ bodyPart: 'chest', muscleWeights: { chest: 1 } })
  })

  it('copies the weights rather than sharing them', () => {
    const source = { muscleWeights: { chest: 1 } }
    const snapshot = exerciseMuscleSnapshot(source)
    expect(snapshot.muscleWeights).toEqual({ chest: 1 })
    expect(snapshot.muscleWeights).not.toBe(source.muscleWeights)
  })

  it('lists muscleGroups from tg, mg and sm, without repeats or cardio', () => {
    expect(exerciseMuscleSnapshot({ tg: 'chest', mg: 'triceps', sm: ['biceps', 'pectorals'], bodyPart: 'back' }).muscleGroups)
      .toEqual(['chest', 'triceps', 'biceps'])
    expect(exerciseMuscleSnapshot({ muscleGroups: ['abs', 'cardio', 'bogus', 'core'] }).muscleGroups).toEqual(['abs'])
  })

  it('lists the body part\'s muscles only when metadata exists but none of it is drawable', () => {
    expect(exerciseMuscleSnapshot({ tg: 'cardio', bodyPart: 'back' }).muscleGroups).toEqual(['lats', 'upper-back', 'lower-back'])
    expect(exerciseMuscleSnapshot({ tg: 'cardio', bodyPart: 'nowhere' }).muscleGroups).toEqual([])
    expect(exerciseMuscleSnapshot({ muscleGroups: ['cardio'], bodyPart: 'back' }).muscleGroups).toEqual([])
  })

  it('leaves muscleGroups out unless some tg, mg, sm or group names a muscle', () => {
    expect(exerciseMuscleSnapshot({ bodyPart: 'back' })).not.toHaveProperty('muscleGroups')
    expect(exerciseMuscleSnapshot({ tg: 'bogus', bodyPart: 'back' })).not.toHaveProperty('muscleGroups')
    expect(exerciseMuscleSnapshot({ muscleGroups: ['bogus'], bodyPart: 'back' })).not.toHaveProperty('muscleGroups')
    expect(exerciseMuscleSnapshot({ muscleGroups: ['chest', 'bogus'] }).muscleGroups).toEqual(['chest'])
    expect(exerciseMuscleSnapshot({ mg: 'abs' }).muscleGroups).toEqual(['abs'])
    expect(exerciseMuscleSnapshot({ sm: ['bogus', 'abs'] }).muscleGroups).toEqual(['abs'])
    expect(exerciseMuscleSnapshot({ sm: ['bogus', 'worse'], bodyPart: 'back' })).not.toHaveProperty('muscleGroups')
  })

  it('reads through an Entry\'s muscleSnapshot', () => {
    expect(exerciseMuscleSnapshot({ muscleSnapshot: { muscleGroups: ['abs'] } }).muscleGroups).toEqual(['abs'])
  })
})

describe('resolving a muscle spelling', () => {
  it('canonicalMuscle maps names and aliases, and returns null for the unknown or blank', () => {
    expect(canonicalMuscle('  Quads ')).toBe('quadriceps')
    expect(canonicalMuscle('chest')).toBe('chest')
    expect(canonicalMuscle('cardiovascular system')).toBe('cardio')
    expect(canonicalMuscle('ankles')).toBeNull()
    expect(canonicalMuscle('bogus')).toBeNull()
    expect(canonicalMuscle('')).toBeNull()
    expect(canonicalMuscle(null)).toBeNull()
  })

  it('resolveMuscleSlug keeps the Shoulders chip whole, resolves aliases and passes unknown spellings through', () => {
    expect(resolveMuscleSlug('Shoulders')).toBe('shoulders')
    expect(resolveMuscleSlug('delts')).toBe('shoulders')
    expect(resolveMuscleSlug('front delts')).toBe('front-delts')
    expect(resolveMuscleSlug('Pectorals')).toBe('chest')
    expect(resolveMuscleSlug(' Jaw ')).toBe('jaw')
    expect(resolveMuscleSlug('')).toBeNull()
    expect(resolveMuscleSlug('   ')).toBeNull()
    expect(resolveMuscleSlug(null)).toBeNull()
  })

  it('bodypartForMuscle maps the Shoulders chip to shoulders and anything unplaced to chest', () => {
    expect(bodypartForMuscle('shoulders')).toBe('shoulders')
    expect(bodypartForMuscle('neck')).toBe('neck')
    expect(bodypartForMuscle('jaw')).toBe('chest')
    expect(bodypartForMuscle('')).toBe('chest')
    expect(bodypartForMuscle(null)).toBe('chest')
  })

  it('lists the filter chips in order: Traps, Shoulders, the rest of the 21, cardio', () => {
    expect(FILTER_MUSCLES).toEqual(['trapezius', 'shoulders', ...MUSCLES.slice(1), 'cardio'])
    expect(PICKABLE_MUSCLES).toEqual([...MUSCLES, 'cardio'])
  })
})

describe('primaryMuscleOf edge cases', () => {
  it('returns null for nothing, a non-object, or an exercise with no muscle at all', () => {
    expect(primaryMuscleOf(null)).toBeNull()
    expect(primaryMuscleOf('0025')).toBeNull()
    expect(primaryMuscleOf({ id: 'x' })).toBeNull()
    expect(primaryMuscleOf({ bodyPart: 'nowhere' })).toBeNull()
  })

  it('skips an unresolvable first group to tg, then to the body part', () => {
    expect(primaryMuscleOf({ muscleGroups: ['bogus', 'chest'], tg: 'lats' })).toBe('lats')
    expect(primaryMuscleOf({ muscleGroups: ['bogus', 'chest'], bodyPart: 'waist' })).toBe('abs')
    expect(primaryMuscleOf({ muscleGroups: [], tg: 'lats' })).toBe('lats')
    expect(primaryMuscleOf({ tg: 'bogus', bodyPart: 'waist' })).toBe('abs')
    expect(primaryMuscleOf({ muscleGroups: ['biceps'], bodyPart: 'cardio' })).toBe('cardio')
  })
})

describe('secondaryMusclesOf edge cases', () => {
  it('returns none for nothing, a non-object or a cardio exercise', () => {
    expect(secondaryMusclesOf(null)).toEqual([])
    expect(secondaryMusclesOf('0025')).toEqual([])
    expect(secondaryMusclesOf({ muscleGroups: ['chest', 'triceps'], bodyPart: 'cardio' })).toEqual([])
  })

  it('takes explicit groups after the first, without repeats, cardio or the Primary', () => {
    expect(secondaryMusclesOf({ muscleGroups: ['chest', 'triceps', 'triceps', 'cardio', 'bogus', 'pectorals'] })).toEqual(['triceps'])
    expect(secondaryMusclesOf({ muscles: ['chest', 'abs'] })).toEqual(['abs'])
    expect(secondaryMusclesOf({ targetMuscles: ['chest', 'abs'] })).toEqual(['abs'])
  })

  it('expands a plain Shoulders Primary into the other two heads', () => {
    expect(secondaryMusclesOf({ muscleGroups: ['shoulders', 'triceps'] })).toEqual(['side-delts', 'rear-delts', 'triceps'])
    expect(secondaryMusclesOf({ tg: 'shoulders', mg: 'triceps', sm: ['abs'] })).toEqual(['side-delts', 'rear-delts', 'triceps', 'abs'])
    expect(secondaryMusclesOf({ tg: 'shoulders' })).toEqual(['side-delts', 'rear-delts'])
  })

  it('reads mg alone, or sm alone, as the Secondaries and skips the body part', () => {
    expect(secondaryMusclesOf({ bodyPart: 'back', mg: 'biceps' })).toEqual(['biceps'])
    expect(secondaryMusclesOf({ bodyPart: 'back', sm: ['biceps'] })).toEqual(['biceps'])
    expect(secondaryMusclesOf({ bodyPart: 'back', sm: 'biceps' })).toEqual(['biceps'])
    expect(secondaryMusclesOf({ bodyPart: 'back', tg: 'lats' })).toEqual([])
    expect(secondaryMusclesOf({ tg: 'chest', mg: 'cardio', sm: ['chest', 'bogus'] })).toEqual([])
  })

  it('uses the body part\'s Secondaries when tg, mg and sm are all empty', () => {
    expect(secondaryMusclesOf({ bodyPart: 'back', sm: [] })).toEqual(['upper-back', 'lower-back'])
    expect(secondaryMusclesOf({ bodyPart: 'back', tg: '', mg: null })).toEqual(['upper-back', 'lower-back'])
    expect(secondaryMusclesOf({ bodyPart: 'nowhere' })).toEqual([])
    expect(secondaryMusclesOf({})).toEqual([])
  })
})

describe('matchesMuscleFilter edge cases', () => {
  const bench = { tg: 'chest', sm: ['triceps'] }

  it('matches everything for a blank filter, even without an exercise', () => {
    expect(matchesMuscleFilter(null, '')).toBe(true)
    expect(matchesMuscleFilter(null, null)).toBe(true)
    expect(matchesMuscleFilter(null, '   ')).toBe(true)
    expect(matchesMuscleFilter(bench, '   ')).toBe(true)
  })

  it('matches nothing without an exercise once the filter names a muscle', () => {
    expect(matchesMuscleFilter(null, 'chest')).toBe(false)
    expect(matchesMuscleFilter(undefined, 'cardio')).toBe(false)
    expect(matchesMuscleFilter(null, 'shoulders')).toBe(false)
  })

  it('matches the Shoulders chip on any head, as Primary or Secondary', () => {
    expect(matchesMuscleFilter({ tg: 'rear delts' }, 'shoulders')).toBe(true)
    expect(matchesMuscleFilter({ tg: 'chest', sm: ['side delts'] }, 'shoulders')).toBe(true)
    expect(matchesMuscleFilter({ tg: 'chest', sm: ['biceps'] }, 'shoulders')).toBe(false)
  })

  it('matches the cardio chip on the body part or the primary muscle, in any case', () => {
    expect(matchesMuscleFilter({ bodyPart: 'cardio' }, 'cardio')).toBe(true)
    expect(matchesMuscleFilter({ tg: 'cardiovascular system' }, 'cardio')).toBe(true)
    expect(matchesMuscleFilter({ muscleGroups: ['cardio'] }, 'Cardio')).toBe(true)
    expect(matchesMuscleFilter({ bodyPart: 'chest', tg: 'chest' }, 'cardio')).toBe(false)
    expect(matchesMuscleFilter({ bodyPart: 'cardio' }, 'chest')).toBe(false)
  })

  it('matches a Secondary, not just a Primary', () => {
    expect(matchesMuscleFilter(bench, 'triceps')).toBe(true)
    expect(matchesMuscleFilter(bench, 'chest')).toBe(true)
    expect(matchesMuscleFilter(bench, 'abs')).toBe(false)
  })
})

describe('isSecondaryMuscleMatch edge cases', () => {
  const bench = { tg: 'chest', sm: ['triceps', 'rear delts'] }

  it('is false for a blank, cardio, favorites or unknown filter', () => {
    expect(isSecondaryMuscleMatch(bench, null)).toBe(false)
    expect(isSecondaryMuscleMatch(bench, '   ')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'Cardio')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, ' cardiovascular system ')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'favorites')).toBe(false)
    expect(isSecondaryMuscleMatch(bench, 'jaw')).toBe(false)
  })

  it('is false when the muscle is the exercise\'s Primary', () => {
    expect(isSecondaryMuscleMatch(bench, 'Pectorals')).toBe(false)
    expect(isSecondaryMuscleMatch({ tg: 'triceps', sm: ['triceps'] }, 'triceps')).toBe(false)
  })

  it('for the Shoulders chip is true only when a head is Secondary and no head is Primary', () => {
    expect(isSecondaryMuscleMatch(bench, 'shoulders')).toBe(true)
    expect(isSecondaryMuscleMatch({ tg: 'front delts', sm: ['rear delts'] }, 'shoulders')).toBe(false)
    expect(isSecondaryMuscleMatch({ tg: 'chest', sm: ['triceps'] }, 'shoulders')).toBe(false)
    expect(isSecondaryMuscleMatch(null, 'shoulders')).toBe(false)
  })
})

describe('muscles mutation edges', () => {
  it('passes a body part name through bodypartForMuscle unchanged', () => {
    expect(bodypartForMuscle('upper legs')).toBe('upper legs')
    expect(bodypartForMuscle('waist')).toBe('waist')
    expect(bodypartForMuscle('neck')).toBe('neck')
  })

  it('credits only the front head for a plain Shoulders weight under a full share', () => {
    expect(musclesOf({ muscleWeights: { shoulders: 0.99 } })).toEqual({ 'front-delts': 0.4 })
  })

  it('keeps a back snapshot when the exercise names its muscles in tg or sm', () => {
    expect(musclesOf({ bodyPart: 'back', muscleWeights: { 'upper-back': 0.75 }, tg: 'lats' }))
      .toEqual({ 'upper-back': 0.75 })
    expect(musclesOf({ bodyPart: 'back', muscleWeights: { 'upper-back': 0.75 }, sm: ['biceps'] }))
      .toEqual({ 'upper-back': 0.75 })
  })

  it('ignores a muscle snapshot that is not an object', () => {
    expect(musclesOf({ muscleSnapshot: 'chest' })).toEqual({})
    expect(musclesOf({ muscleSnapshot: 42 })).toEqual({})
  })

  it('reads weights and shoulders groups from an Entry muscleSnapshot', () => {
    expect(musclesOf({ muscleSnapshot: { muscleWeights: { chest: 1 } } })).toEqual({ chest: 1 })
    expect(musclesOf({ muscleSnapshot: { muscleGroups: ['shoulders'] } }))
      .toEqual({ 'front-delts': 1, 'side-delts': 0.4, 'rear-delts': 0.4 })
  })

  it('matches the cardio chip on the Entry body part even when its snapshot names another Primary', () => {
    expect(matchesMuscleFilter({ bodyPart: 'cardio', muscleSnapshot: { tg: 'chest' } }, 'cardio')).toBe(true)
  })
})
