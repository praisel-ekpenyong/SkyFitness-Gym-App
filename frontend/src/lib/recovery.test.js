import { describe, expect, it } from 'vitest'
import {
  FATIGUE_HALF_LIFE_MS,
  FATIGUE_MIN_REF_FLOOR,
  FATIGUE_MIN_SESSIONS,
  FATIGUE_REF_VOLUME,
  FATIGUE_STATES,
  STRENGTH_FLOOR,
  STRENGTH_FULL_MS,
  detrainedMuscles,
  fatiguedMuscles,
  fatigueOf,
  halfLifeDecay,
  strengthOf,
  fatigueStateOf,
} from './recovery.js'
import { EXDB } from './exercises.js'
import { MUSCLES, musclesOf } from './muscles.js'
import { estimate1RM } from './onerm.js'
import { catalogueOf } from './catalogue.js'

const builtIns = catalogueOf([])

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const NOW = Date.UTC(2026, 0, 1, 12)

const SINGLE = EXDB.find(ex => {
  const weights = musclesOf(ex)
  return ex.bp !== 'cardio' && Object.keys(weights).length === 1 && Object.values(weights)[0] === 1
})
const WEIGHTED = EXDB.find(ex => {
  const weights = musclesOf(ex)
  return ex.bp !== 'cardio' && Object.values(weights).includes(0.4)
})
if (!SINGLE || !WEIGHTED) throw new Error('recovery tests require single- and secondary-weight fixtures')

const SINGLE_WEIGHTS = musclesOf(SINGLE)
const WEIGHTED_WEIGHTS = musclesOf(WEIGHTED)
const SINGLE_SLUG = Object.keys(SINGLE_WEIGHTS)[0]
const WEIGHTED_PRIMARY_SLUG = Object.keys(WEIGHTED_WEIGHTS).find(slug => WEIGHTED_WEIGHTS[slug] === 1)
const SECONDARY_SLUG = Object.keys(WEIGHTED_WEIGHTS).find(slug => WEIGHTED_WEIGHTS[slug] === 0.4)
if (!WEIGHTED_PRIMARY_SLUG || !SECONDARY_SLUG) throw new Error('recovery tests require weighted primary and secondary fixtures')

const workoutAt = (id, start, sets = [{ done: true }]) => ({
  d: new Date(start).toISOString(),
  start,
  entries: [{ id, sets: sets.map(set => ({ ...set })) }],
})
const V = 640 * (30 / 38) ** 1.5

const doneWorkoutAt = (id, start, count = 1) =>
  workoutAt(id, start, Array.from({ length: count }, () => ({ done: true, w: 80, r: 8 })))
const zeroFatigue = () => Object.fromEntries(MUSCLES.map(slug => [slug, 0]))
const floorStrength = () => Object.fromEntries(MUSCLES.map(slug => [slug, STRENGTH_FLOOR]))

const stableFloat = value => Number(value.toFixed(12))
const referenceAfter = (reference, stimulus) => Math.max(
  FATIGUE_MIN_REF_FLOOR,
  Math.min(
    reference,
    reference + (stimulus - reference) / FATIGUE_MIN_SESSIONS,
  ),
)

const expectedFatigue = sessions => {
  let reference = FATIGUE_REF_VOLUME
  let normalised = 0
  for (const { stimulus, age = 0 } of sessions) {
    normalised += stimulus / reference * halfLifeDecay(age, FATIGUE_HALF_LIFE_MS)
    reference = referenceAfter(reference, stimulus)
  }
  return 1 - Math.exp(-normalised)
}

describe('fatigueOf and strengthOf', () => {
  it('returns every muscle, ready/floor defaults, and hook defaults for empty history', () => {
    const fatigue = fatigueOf([], NOW, builtIns)
    const strength = strengthOf([], NOW, builtIns)

    expect(Object.keys(fatigue)).toEqual(MUSCLES)
    expect(fatigue).toEqual(zeroFatigue())
    expect(Object.values(fatigue).map(fatigueStateOf)).toEqual(
      MUSCLES.map(() => FATIGUE_STATES.READY),
    )
    expect(Object.keys(strength)).toEqual(MUSCLES)
    expect(strength).toEqual(floorStrength())
    expect(fatiguedMuscles([], NOW, builtIns)).toEqual([])
    expect(detrainedMuscles([], NOW, builtIns)).toEqual(MUSCLES)
  })

  it('applies one completed set to each of the exercise muscle weights', () => {
    const workouts = [doneWorkoutAt(WEIGHTED.id, NOW)]
    const fatigue = fatigueOf(workouts, NOW, builtIns)
    const strength = strengthOf(workouts, NOW, builtIns)

    for (const slug of MUSCLES) {
      const weight = WEIGHTED_WEIGHTS[slug] || 0
      expect(fatigue[slug]).toBeCloseTo(1 - Math.exp(-V * weight / FATIGUE_REF_VOLUME), 10)
      expect(strength[slug]).toBe(weight ? 1 : STRENGTH_FLOOR)
    }
    expect(fatiguedMuscles(workouts, NOW, builtIns)).toEqual([])

    const highRep = [doneWorkoutAt(SINGLE.id, NOW, 1)]
    highRep[0].entries[0].sets[0].w = 50
    highRep[0].entries[0].sets[0].r = 50
    const weighted = 2500 * (50 / (50 * (1 + 12 / 30))) ** 1.5
    expect(fatigueOf(highRep, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-weighted / FATIGUE_REF_VOLUME),
      10,
    )
    expect(fatigueOf(highRep, NOW, builtIns)[SINGLE_SLUG]).toBeGreaterThan(0.5)
  })

  it('clamps 15-rep sets at REP_CAP for intensity weighting even though estimate1RM refuses them', () => {
    expect(estimate1RM(50, 15)).toBeNull()
    const fifteen = [workoutAt(SINGLE.id, NOW, [{ done: true, w: 50, r: 15 }])]
    const weighted = 750 * (5 / 7) ** 1.5
    expect(fatigueOf(fifteen, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-weighted / FATIGUE_REF_VOLUME),
      10,
    )
    expect(fatigueOf(fifteen, NOW, builtIns)[SINGLE_SLUG]).toBeLessThan(
      1 - Math.exp(-750 / FATIGUE_REF_VOLUME),
    )
  })

  it('counts a timed set (sec, no reps) as minutes of cardio-equivalent tonnage', () => {
    const timed = [workoutAt(SINGLE.id, NOW, [{ done: true, sec: 90 }])]
    expect(fatigueOf(timed, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-75 / FATIGUE_REF_VOLUME),
      10,
    )
  })

  it('treats a set carrying both sec and reps as a weighted rep set, not a timed one', () => {
    const both = [workoutAt(SINGLE.id, NOW, [{ done: true, sec: 90, w: 50, r: 5 }])]
    const weighted = 250 * (50 / (50 * (1 + 5 / 30))) ** 1.5
    expect(fatigueOf(both, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-weighted / FATIGUE_REF_VOLUME),
      10,
    )
  })

  it('raises starting fatigue with volume, never pins, and fades without a cliff', () => {
    const at0 = count => fatigueOf([doneWorkoutAt(SINGLE.id, NOW, count)], NOW, builtIns)[SINGLE_SLUG]
    expect(at0(1)).toBeCloseTo(1 - Math.exp(-V / FATIGUE_REF_VOLUME), 10)
    expect(at0(5)).toBeCloseTo(1 - Math.exp(-5 * V / FATIGUE_REF_VOLUME), 10)
    expect(at0(12)).toBeCloseTo(1 - Math.exp(-12 * V / FATIGUE_REF_VOLUME), 10)
    expect(at0(12)).toBeGreaterThan(at0(5))
    expect(at0(5)).toBeGreaterThan(at0(1))
    expect(at0(12)).toBeLessThan(1)
    const later = fatigueOf([doneWorkoutAt(SINGLE.id, NOW - FATIGUE_HALF_LIFE_MS, 12)], NOW, builtIns)[SINGLE_SLUG]
    expect(later).toBeCloseTo(1 - Math.exp(-6 * V / FATIGUE_REF_VOLUME), 10)
    expect(later).toBeLessThan(at0(12))
    const old = fatigueOf([doneWorkoutAt(SINGLE.id, NOW - 72 * HOUR)], NOW, builtIns)[SINGLE_SLUG]
    expect(old).toBeGreaterThan(0)
    expect(old).toBeLessThan(0.25)
  })

  it('decays each weighted stimulus exactly at 36 hours and by sqrt-half at 18 hours', () => {
    for (const [age, primaryDecay] of [[FATIGUE_HALF_LIFE_MS, 0.5], [FATIGUE_HALF_LIFE_MS / 2, 0.5 ** 0.5]]) {
      const fatigue = fatigueOf([doneWorkoutAt(WEIGHTED.id, NOW - age)], NOW, builtIns)
      const expectedDecay = 0.5 ** (age / FATIGUE_HALF_LIFE_MS)
      for (const [slug, weight] of Object.entries(WEIGHTED_WEIGHTS)) {
        expect(fatigue[slug]).toBeCloseTo(
          1 - Math.exp(-V * weight * expectedDecay / FATIGUE_REF_VOLUME),
          10,
        )
      }
      expect(fatigue[WEIGHTED_PRIMARY_SLUG]).toBeCloseTo(
        1 - Math.exp(-V * primaryDecay / FATIGUE_REF_VOLUME),
        10,
      )
    }
  })

  it('fades a 72-hour-old set below the ready threshold instead of hard-cutting', () => {
    const workouts = [doneWorkoutAt(SINGLE.id, NOW - 72 * HOUR)]
    const value = fatigueOf(workouts, NOW, builtIns)[SINGLE_SLUG]
    expect(value).toBeGreaterThan(0)
    expect(value).toBeLessThan(0.25)
    expect(fatigueStateOf(value)).toBe(FATIGUE_STATES.READY)
    expect(strengthOf(workouts, NOW, builtIns)[SINGLE_SLUG]).toBe(1)
  })

  it('ignores sets whose done flag is false for both axes', () => {
    const workouts = [workoutAt(WEIGHTED.id, NOW, [{ done: false }])]
    expect(fatigueOf(workouts, NOW, builtIns)).toEqual(zeroFatigue())
    expect(strengthOf(workouts, NOW, builtIns)).toEqual(floorStrength())
    expect(fatiguedMuscles(workouts, NOW, builtIns)).toEqual([])
    expect(detrainedMuscles(workouts, NOW, builtIns)).toEqual(MUSCLES)
  })
})

describe('fatigue state boundaries', () => {
  const rawAt = target => -FATIGUE_REF_VOLUME * Math.log(1 - target)

  it('classifies exactly .25 as recovering and .2499 as ready', () => {
    const weight = WEIGHTED_WEIGHTS[SECONDARY_SLUG]
    const sets = 4
    const valueAt = target => {
      const age = FATIGUE_HALF_LIFE_MS * Math.log2(sets * V * weight / rawAt(target))
      const value = fatigueOf([doneWorkoutAt(WEIGHTED.id, NOW - age, sets)], NOW, builtIns)[SECONDARY_SLUG]
      expect(value).toBeCloseTo(target, 10)
      return stableFloat(value)
    }

    expect(fatigueStateOf(valueAt(0.25))).toBe(FATIGUE_STATES.RECOVERING)
    expect(fatigueStateOf(valueAt(0.2499))).toBe(FATIGUE_STATES.READY)
  })

  it('classifies exactly .5 as recovering, .5001 as fatigued, and hooks only fatigued muscles', () => {
    const sets = 4
    const atHalf = [doneWorkoutAt(
      SINGLE.id,
      NOW - FATIGUE_HALF_LIFE_MS * Math.log2(sets * V / rawAt(0.4999)),
      sets,
    )]
    const aboveHalf = [
      doneWorkoutAt(
        SINGLE.id,
        NOW - FATIGUE_HALF_LIFE_MS * Math.log2(sets * V / rawAt(0.5001)),
        sets,
      ),
    ]
    const half = fatigueOf(atHalf, NOW, builtIns)[SINGLE_SLUG]
    const above = fatigueOf(aboveHalf, NOW, builtIns)[SINGLE_SLUG]

    expect(half).toBeCloseTo(0.4999, 10)
    expect(fatigueStateOf(stableFloat(half))).toBe(FATIGUE_STATES.RECOVERING)
    expect(fatiguedMuscles(atHalf, NOW, builtIns)).toEqual([])
    expect(above).toBeCloseTo(0.5001, 10)
    expect(fatigueStateOf(stableFloat(above))).toBe(FATIGUE_STATES.FATIGUED)
    expect(fatiguedMuscles(aboveHalf, NOW, builtIns)).toEqual([SINGLE_SLUG])
  })
})


describe('causal fatigue reference', () => {
  const loadedWorkout = (start, weight, count = 8) => workoutAt(
    '1254',
    start,
    Array.from({ length: count }, () => ({ done: true, w: weight, r: 8 })),
  )

  it('scores each session against only the reference left by strictly earlier sessions', () => {
    const old = doneWorkoutAt(SINGLE.id, NOW - DAY)
    const today = doneWorkoutAt(SINGLE.id, NOW)
    const earlierReference = referenceAfter(FATIGUE_REF_VOLUME, V)
    const expected = 1 - Math.exp(-(
      V / FATIGUE_REF_VOLUME * halfLifeDecay(DAY, FATIGUE_HALF_LIFE_MS)
      + V / earlierReference
    ))

    expect(fatigueOf([old, today], NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(expected, 10)
    expect(fatigueOf([today], NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-V / FATIGUE_REF_VOLUME),
      10,
    )
  })

  it('keeps the 8x100x8 ten-day reproduction non-increasing as sessions leave the scan', () => {
    const base = Date.UTC(2026, 0, 31, 12)
    const workouts = [-20, -10, 0].map(days => loadedWorkout(base + days * DAY, 100))
    const observed = Array.from(
      { length: 31 * 24 + 1 },
      (_, hour) => fatigueOf(workouts, base + hour * HOUR, builtIns).chest,
    )

    expect(observed[0]).toBeGreaterThan(0.5)
    expect(observed.at(-1)).toBe(0)
    for (let index = 1; index < observed.length; index += 1) {
      expect(observed[index]).toBeLessThanOrEqual(observed[index - 1] + Number.EPSILON)
    }
  })

  it('ignores imports older than the scan, including their heavier 1RM data', () => {
    const today = loadedWorkout(NOW, 100, 5)
    const baseline = fatigueOf([today], NOW, builtIns).chest
    const heavyImport = loadedWorkout(NOW - 90 * DAY, 140, 10)
    const highVolumeImport = loadedWorkout(NOW - 90 * DAY, 100, 20)

    expect(fatigueOf([heavyImport, today], NOW, builtIns).chest).toBe(baseline)
    expect(fatigueOf([highVolumeImport, today], NOW, builtIns).chest).toBe(baseline)
  })

  it('never increases fatigue when any one workout is deleted', () => {
    const workouts = [
      loadedWorkout(NOW - 40 * DAY, 100, 15),
      loadedWorkout(NOW - 3 * DAY, 100, 8),
      loadedWorkout(NOW - 2 * DAY, 100, 8),
      loadedWorkout(NOW - DAY, 60, 4),
      loadedWorkout(NOW, 120, 10),
    ]
    const before = fatigueOf(workouts, NOW, builtIns)

    workouts.forEach((_, deletedIndex) => {
      const after = fatigueOf(workouts.filter((__, index) => index !== deletedIndex), NOW, builtIns)
      for (const slug of MUSCLES) expect(after[slug]).toBeLessThanOrEqual(before[slug] + Number.EPSILON)
    })
  })

  it('rates a lighter current week below repeating the established load', () => {
    const prior = [-21, -14, -7].map(days => loadedWorkout(NOW + days * DAY, 100))
    const lighter = fatigueOf([...prior, loadedWorkout(NOW, 50)], NOW, builtIns).chest
    const repeated = fatigueOf([...prior, loadedWorkout(NOW, 100)], NOW, builtIns).chest

    expect(lighter).toBeLessThan(repeated)
  })

  it('uses the last registered bodyweight for bodyweight exercises', () => {
    const bwEx = EXDB.find(ex => ex.eq === 'body weight' && ex.bp !== 'cardio')
    if (!bwEx) throw new Error('test requires a bodyweight exercise fixture')
    const slug = Object.keys(musclesOf(bwEx))[0]
    const workout = { d: new Date(NOW).toISOString(), start: NOW, entries: [{ id: bwEx.id, sets: [{ done: true, r: 10 }] }] }
    const at80 = fatigueOf([workout], NOW, builtIns, { bodyweightKg: 80 })[slug]
    const at90 = fatigueOf([workout], NOW, builtIns, { bodyweightKg: 90 })[slug]
    expect(at80).toBeCloseTo(1 - Math.exp(-800 / FATIGUE_REF_VOLUME), 10)
    expect(at90).toBeCloseTo(1 - Math.exp(-900 / FATIGUE_REF_VOLUME), 10)
    expect(at90).toBeGreaterThan(at80)
  })

  it('bounds the EWMA reference volume at FATIGUE_MIN_REF_FLOOR under multiple light sessions', () => {
    const lightWorkouts = Array.from({ length: 15 }, (_, i) =>
      workoutAt(SINGLE.id, NOW - (20 - i) * DAY, [{ done: true, w: 10, r: 1 }]),
    )
    const today = workoutAt(SINGLE.id, NOW, [{ done: true, w: 100, r: 1 }])
    const fatigue = fatigueOf([...lightWorkouts, today], NOW, builtIns)[SINGLE_SLUG]
    expect(fatigue).toBeCloseTo(1 - Math.exp(-100 / FATIGUE_MIN_REF_FLOOR), 1)
    expect(fatigue).toBeLessThan(0.25)
  })

  it('prevents future-dated workouts from decaying past events into the future', () => {
    const past = doneWorkoutAt(SINGLE.id, NOW - 1 * HOUR)
    const future = doneWorkoutAt(SINGLE.id, NOW + 10 * DAY)

    const pastOnly = fatigueOf([past], NOW, builtIns)[SINGLE_SLUG]
    const both = fatigueOf([past, future], NOW, builtIns)[SINGLE_SLUG]

    expect(both).toBeGreaterThan(pastOnly)

    const pastDecayed = V / FATIGUE_REF_VOLUME * halfLifeDecay(1 * HOUR, FATIGUE_HALF_LIFE_MS)
    const refAfterPast = referenceAfter(FATIGUE_REF_VOLUME, V)
    const futureStimulus = V / refAfterPast
    const expected = 1 - Math.exp(-(pastDecayed + futureStimulus))
    expect(both).toBeCloseTo(expected, 10)
  })

  it('passes through 1-rep singles with full 100% intensity factor (1.0)', () => {
    const singleRepWorkout = workoutAt(SINGLE.id, NOW, [{ done: true, w: 100, r: 1 }])
    const fatigue = fatigueOf([singleRepWorkout], NOW, builtIns)[SINGLE_SLUG]
    expect(fatigue).toBeCloseTo(1 - Math.exp(-100 / FATIGUE_REF_VOLUME), 10)
  })
})

describe('strengthOf', () => {
  const strengthAt = age => strengthOf([doneWorkoutAt(SINGLE.id, NOW - age)], NOW, builtIns)[SINGLE_SLUG]

  it('stays at full retention through 14 days and decays from 15 days by the 28-day half-life', () => {
    expect(strengthAt(STRENGTH_FULL_MS)).toBe(1)
    expect(strengthAt(15 * DAY)).toBeCloseTo(0.5 ** (1 / 28), 10)
  })

  it('clamps the 42-day half-life point and later 56-day value at the .5 floor', () => {
    expect(strengthAt(42 * DAY)).toBe(0.5)
    expect(strengthAt(56 * DAY)).toBe(STRENGTH_FLOOR)
  })

  it('resets retained strength when a later completed session retrains the muscle', () => {
    const workouts = [
      doneWorkoutAt(SINGLE.id, NOW - 20 * DAY),
      doneWorkoutAt(SINGLE.id, NOW),
    ]
    expect(strengthOf(workouts, NOW, builtIns)[SINGLE_SLUG]).toBe(1)
  })
})

describe('accumulation and purity', () => {
  it('matches the saturated sum of independently decayed stimuli in chronological order', () => {
    const ages = [64 * HOUR, 40 * HOUR]
    const workouts = ages.map(age => doneWorkoutAt(SINGLE.id, NOW - age))
    const raw = ages.reduce(
      (sum, age) => sum + V * 0.5 ** (age / FATIGUE_HALF_LIFE_MS),
      0,
    )
    const firstAge = ages[0]
    const secondAge = ages[1]
    const expected = expectedFatigue([
      { stimulus: V, age: firstAge },
      { stimulus: V, age: secondAge },
    ])

    expect(raw).toBeLessThan(FATIGUE_REF_VOLUME)
    expect(fatigueOf(workouts, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(expected, 10)
    expect(fatigueOf([...workouts].reverse(), NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(expected, 10)
  })

  it('saturates without pinning and returns identical results without mutating inputs or sharing state', () => {
    const saturated = [doneWorkoutAt(SINGLE.id, NOW, 2)]
    expect(fatigueOf(saturated, NOW, builtIns)[SINGLE_SLUG]).toBeCloseTo(
      1 - Math.exp(-2 * V / FATIGUE_REF_VOLUME),
      10,
    )
    expect(fatigueOf(saturated, NOW, builtIns)[SINGLE_SLUG]).toBeLessThan(1)

    const workouts = [
      doneWorkoutAt(SINGLE.id, NOW - 64 * HOUR),
      doneWorkoutAt(SINGLE.id, NOW - 40 * HOUR),
    ]
    const before = JSON.parse(JSON.stringify(workouts))
    const firstFatigue = fatigueOf(workouts, NOW, builtIns)
    const firstStrength = strengthOf(workouts, NOW, builtIns)
    const secondFatigue = fatigueOf(workouts, NOW, builtIns)
    const secondStrength = strengthOf(workouts, NOW, builtIns)

    expect(secondFatigue).toEqual(firstFatigue)
    expect(secondStrength).toEqual(firstStrength)
    expect(workouts).toEqual(before)
  })
})


describe('warm-up phase in strength and fatigue', () => {
  it('a warm-up set does not reset strength and does not add fatigue volume', () => {
    const now = Date.UTC(2026, 7, 1, 12)
    const oldWork = { id: 'w1', d: '2026-07-10', start: now - 20 * 86400000, unit: 'kg',
      entries: [{ id: '1254', sets: [{ done: true, w: 80, r: 8 }] }] }
    const warm = { id: 'w2', d: '2026-08-01', start: now - 3600000, unit: 'kg',
      entries: [{ id: '1254', sets: [{ done: true, phase: 'warmup', w: 20, r: 8 }] }] }
    const workouts = [oldWork, warm]
    const strength = strengthOf(workouts, now, builtIns)
    expect(strength.chest).toBeLessThan(1)
    const fatigue = fatigueOf([warm], now, builtIns)
    expect(fatigue.chest).toBe(0)
  })

  it('excludes warm-up sets from session 1RM calculations and tonnage accumulation', () => {
    const now = Date.UTC(2026, 7, 1, 12)
    const workoutWithWarmups = {
      id: 'w1', d: '2026-08-01', start: now - 3600000, unit: 'kg',
      entries: [{
        id: '1254',
        sets: [
          { done: true, phase: 'warmup', w: 40, r: 10 },
          { done: true, phase: 'warmup', w: 120, r: 1 },
          { done: true, w: 80, r: 8 },
          { done: true, w: 80, r: 8 },
          { done: true, w: 80, r: 8 },
        ]
      }]
    }
    const workoutWorkOnly = {
      id: 'w2', d: '2026-08-01', start: now - 3600000, unit: 'kg',
      entries: [{
        id: '1254',
        sets: [
          { done: true, w: 80, r: 8 },
          { done: true, w: 80, r: 8 },
          { done: true, w: 80, r: 8 },
        ]
      }]
    }

    const fatigueWithWarmups = fatigueOf([workoutWithWarmups], now, builtIns)
    const fatigueWorkOnly = fatigueOf([workoutWorkOnly], now, builtIns)

    expect(fatigueWithWarmups.chest).toBeCloseTo(fatigueWorkOnly.chest, 10)
  })
})

describe('deleted custom exercises', () => {
  it('keep counting in fatigue and strength through their logged muscle snapshot', () => {
    const now = Date.UTC(2026, 7, 1, 12)
    const deleted = {
      id: 'c-deleted',
      muscleSnapshot: { muscleWeights: { [SINGLE_SLUG]: 1 } },
      sets: [{ done: true, w: 80, r: 8 }],
    }
    const workouts = [{ id: 'w1', d: '2026-08-01', start: now - 3600000, unit: 'kg', entries: [deleted] }]
    expect(fatigueOf(workouts, now, builtIns)[SINGLE_SLUG]).toBeGreaterThan(0)
    expect(strengthOf(workouts, now, builtIns)[SINGLE_SLUG]).toBe(1)

    const bare = { id: 'c-bare', sets: [{ done: true, w: 80, r: 8 }] }
    const bareWorkouts = [{ id: 'w2', d: '2026-08-01', start: now - 3600000, unit: 'kg', entries: [bare] }]
    expect(fatigueOf(bareWorkouts, now, builtIns)[SINGLE_SLUG]).toBe(0)
  })
})

describe('canonical loads and configured bodyweight', () => {
  const loaded = EXDB.find(ex => {
    const weights = musclesOf(ex)
    return ex.bp !== 'cardio' && ex.eq !== 'body weight'
      && Object.keys(weights).length === 1 && Object.values(weights)[0] === 1
  })
  const bodyweight = EXDB.find(ex => ex.bp !== 'cardio' && ex.eq === 'body weight')
  if (!loaded || !bodyweight) throw new Error('recovery tests require loaded and bodyweight fixtures')
  const loadedSlug = Object.keys(musclesOf(loaded))[0]
  const bodyweightSlug = Object.keys(musclesOf(bodyweight))[0]
  const stampedWorkout = ({ id, start, unit, weight, target, bw }) => ({
    d: new Date(start).toISOString(), start, unit, bw,
    entries: [{ id, target, sets: [{ done: true, w: weight, r: 8 }] }],
  })

  it('gives kg and physically equivalent stamped-pound histories the same fatigue', () => {
    const kg = stampedWorkout({ id: loaded.id, start: NOW, unit: 'kg', weight: 80 })
    const lb = stampedWorkout({ id: loaded.id, start: NOW, unit: 'lb', weight: 176.3696 })

    expect(fatigueOf([lb], NOW, builtIns, { unit: 'kg' })[loadedSlug])
      .toBeCloseTo(fatigueOf([kg], NOW, builtIns, { unit: 'kg' })[loadedSlug], 6)
  })

  it('normalizes mixed stamped units before computing the causal reference volume', () => {
    const starts = [NOW - 3 * DAY, NOW - 2 * DAY, NOW - DAY, NOW]
    const kg = starts.map(start => stampedWorkout({ id: loaded.id, start, unit: 'kg', weight: 80 }))
    const mixed = starts.map((start, i) => stampedWorkout({
      id: loaded.id, start, unit: i % 2 ? 'lb' : 'kg', weight: i % 2 ? 176.3696 : 80,
    }))

    expect(fatigueOf(mixed, NOW, builtIns, { unit: 'kg' })[loadedSlug])
      .toBeCloseTo(fatigueOf(kg, NOW, builtIns, { unit: 'kg' })[loadedSlug], 6)
  })

  it('treats an unstamped legacy history as being in the profile unit', () => {
    const kg = stampedWorkout({ id: loaded.id, start: NOW, unit: 'kg', weight: 80 })
    const legacyLb = { ...kg, unit: undefined, entries: [{ ...kg.entries[0], sets: [{ done: true, w: 176.3696, r: 8 }] }] }

    expect(fatigueOf([legacyLb], NOW, builtIns, { unit: 'lb' })[loadedSlug])
      .toBeCloseTo(fatigueOf([kg], NOW, builtIns, { unit: 'kg' })[loadedSlug], 6)
  })

  it('uses configured bodyweight for a non-catalogue bodyweight target', () => {
    const workout = stampedWorkout({
      id: loaded.id, start: NOW, unit: 'kg', weight: 0,
      target: { bodyweight: true }, bw: 80,
    })

    expect(fatigueOf([workout], NOW, builtIns, { unit: 'kg' })[loadedSlug]).toBeGreaterThan(0)
    expect(strengthOf([workout], NOW, builtIns, { unit: 'kg' })[loadedSlug]).toBe(1)
  })

  it('adds external load to bodyweight instead of replacing the body mass', () => {
    const unloaded = stampedWorkout({ id: bodyweight.id, start: NOW, unit: 'kg', weight: 0, bw: 80 })
    const loadedSet = { done: true, w: 10, r: 8 }
    const added = { ...unloaded, entries: [{ ...unloaded.entries[0], sets: [loadedSet] }] }

    expect(fatigueOf([added], NOW, builtIns, { unit: 'kg' })[bodyweightSlug])
      .toBeGreaterThan(fatigueOf([unloaded], NOW, builtIns, { unit: 'kg' })[bodyweightSlug])
  })

  it('lets explicitly configured custom bodyweight work reset strength', () => {
    const id = 'recovery-custom-bodyweight'
    const custom = catalogueOf([{ id, n: 'Custom bodyweight', bp: 'chest', tg: 'chest', eq: 'custom', sm: [] }])
    const workout = stampedWorkout({ id, start: NOW, unit: 'kg', weight: 0, bw: 80, target: { bodyweight: true } })
    expect(fatigueOf([workout], NOW, custom, { unit: 'kg' }).chest).toBeGreaterThan(0)
    expect(strengthOf([workout], NOW, custom, { unit: 'kg' }).chest).toBe(1)
  })

  it('treats a future-dated workout as its own timestamp, never amplified', () => {
    const future = doneWorkoutAt(SINGLE.id, NOW + 10 * DAY, 5)
    const now = doneWorkoutAt(SINGLE.id, NOW, 5)
    const futureValue = fatigueOf([future], NOW, builtIns)[SINGLE_SLUG]
    const nowValue = fatigueOf([now], NOW, builtIns)[SINGLE_SLUG]
    expect(futureValue).toBeCloseTo(nowValue, 10)
    expect(futureValue).toBeLessThan(1)
  })

  it('counts a default custom zero-load ring push-up for fatigue and load-blind strength', () => {
    const id = 'recovery-ring-push-up'
    const custom = catalogueOf([{ id, n: 'Ring push-up', bp: 'chest', tg: 'chest', eq: 'custom', sm: [] }])
    const workout = workoutAt(id, NOW, [
      { done: true, w: 0, r: 20 },
      { done: true, w: 0, r: 20 },
    ])
    expect(fatigueOf([workout], NOW, custom).chest).toBeCloseTo(1 - Math.exp(-2 / 3), 10)
    expect(strengthOf([workout], NOW, custom).chest).toBe(1)
  })
})

describe('cardio detection', () => {
  it('prices a cardio-target exercise on another body part by minutes, like the shared isCardio', () => {
    const cardioTarget = { id: 'c-cardio-target', tg: 'cardio', bp: 'chest' }
    const lifting = { id: 'c-chest-lift', tg: 'pectorals', bp: 'chest' }
    const custom = catalogueOf([cardioTarget, lifting])
    const sets = [{ done: true, min: 30 }]
    const workouts = id => [{ id: 'w1', d: '2026-08-01', start: NOW - HOUR, unit: 'kg', entries: [{ id, sets }] }]
    const cardio = fatigueOf(workouts(cardioTarget.id), NOW, custom)
    const lift = fatigueOf(workouts(lifting.id), NOW, custom)
    const slug = MUSCLES.find(s => lift[s] > 0)
    expect(slug).toBeDefined()
    expect(cardio[slug]).toBeGreaterThan(lift[slug])
  })
})
