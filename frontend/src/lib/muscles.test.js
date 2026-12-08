import { describe, expect, it } from 'vitest'
import { EXDB, smOf } from './exercises.js'
import { UPPER_BODY_CORRECTIONS } from './catalogue-corrections.js'
import { MUSCLES, PICKABLE_MUSCLES, FILTER_MUSCLES, muscleName, matchesMuscleFilter, isSecondaryMuscleMatch, musclesOf, muscleWeightsOf, primaryMuscleOf, primaryMuscleName, secondaryMusclesOf } from './muscles.js'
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
