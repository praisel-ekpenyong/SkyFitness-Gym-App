import { describe, it, expect } from 'vitest'
import { selectStatsOverview, selectExerciseStats } from './stats-selectors.ts'
import { best1RM } from './training-log.ts'
import { switchUnit } from './units.ts'
import { isoOf } from './dates.ts'
import { catalogueOf } from './catalogue.ts'
import { strengthLevelsOf, strengthLevelOf } from './strength-level.ts'

const DAY = 24 * 60 * 60 * 1000
const NOW = Date.UTC(2026, 6, 1, 12)

const SQUAT = { id: '0043', name: 'barbell full squat', bodyPart: 'upper legs', eq: 'barbell', tg: 'glutes', mg: 'quadriceps', sm: [] }
const BENCH_NOT_GRADED = { id: 'lift', name: 'Cable fly', bodyPart: 'chest', tg: 'pectorals', sm: [], eq: 'cable' }
const catalogue = catalogueOf([SQUAT, BENCH_NOT_GRADED])

const isoAgo = ageDays => isoOf(new Date(NOW - ageDays * DAY))
const session = (id, ageDays, sets, extra = {}) => ({
  id: `w-${id}-${ageDays}`,
  date: isoAgo(ageDays),
  start: NOW - ageDays * DAY,
  entries: [{ id, sets }],
  ...extra,
})
const single = (w, extra = {}) => ({ done: true, weight: w, r: 1, ...extra })
const weighIn = (ageDays, w) => ({ date: isoAgo(ageDays), weight: w })
const profile = (over = {}) => ({
  unit: 'kg',
  sex: 'male',
  effort: 'none',
  bodyweight: [weighIn(5, 80)],
  workouts: [],
  ...over,
})

const overviewOf = S => selectStatsOverview(S, { now: NOW, catalogue })
const liftOf = (S, key = 'squat') => overviewOf(S).strengthLevels.lifts.find(l => l.key === key)

describe('strength levels: reasons', () => {
  it('asks for sex and shows no levels when sex is not set', () => {
    const S = profile({ sex: undefined, workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    const reading = overviewOf(S).strengthLevels
    expect(reading.reason).toBe('sex')
    expect(reading.lifts.every(l => l.current === null && l.peak === null && l.next === null)).toBe(true)
  })

  it('asks for a weigh-in when no body weight is logged anywhere', () => {
    const S = profile({ bodyweight: [], workouts: [session(SQUAT.id, 10, [single(120)])] })
    expect(overviewOf(S).strengthLevels.reason).toBe('weighIn')
  })
})

describe('strength levels: body weight per workout', () => {
  it('grades a lift from the workout own weigh-in before the log', () => {
    const S = profile({
      bodyweight: [weighIn(5, 100)],
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('grades a workout without a weigh-in from a log entry within 30 days', () => {
    const S = profile({
      bodyweight: [weighIn(5, 80)],
      workouts: [session(SQUAT.id, 10, [single(120)])],
    })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('skips a workout with no body weight within 30 days', () => {
    const S = profile({
      bodyweight: [weighIn(45, 80)],
      workouts: [session(SQUAT.id, 10, [single(120)])],
    })
    const lift = liftOf(S)
    expect(lift.current).toBeNull()
    expect(lift.peak).toBeNull()
  })
})

describe('strength levels: current, peak and untrained', () => {
  it('takes the current level from the last 12 weeks and shows an older higher peak beside it', () => {
    const S = profile({
      workouts: [
        session(SQUAT.id, 100, [single(120)], { bw: 80 }),
        session(SQUAT.id, 10, [single(100)], { bw: 80 }),
      ],
    })
    const lift = liftOf(S)
    expect(lift.current).toEqual({ level: 'Novice', ratio: 1.25 })
    expect(lift.peak).toEqual({ level: 'Intermediate', ratio: 1.5 })
    expect(lift.trainedLately).toBe(true)
  })

  it('flags a lift trained long ago with no body weight on its sessions as ever trained, with no peak', () => {
    const S = profile({ bodyweight: [], workouts: [session(SQUAT.id, 100, [single(120)])] })
    const lift = liftOf(S)
    expect(lift.everTrained).toBe(true)
    expect(lift.trainedLately).toBe(false)
    expect(lift.peak).toBeNull()
    expect(lift.current).toBeNull()
  })

  it('flags a lift with no sessions at all as never trained', () => {
    const lift = liftOf(profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] }), 'bench')
    expect(lift.everTrained).toBe(false)
  })

  it('shows only the peak for a lift not trained in 12 weeks', () => {
    const S = profile({ workouts: [session(SQUAT.id, 100, [single(120)], { bw: 80 })] })
    const lift = liftOf(S)
    expect(lift.trainedLately).toBe(false)
    expect(lift.current).toBeNull()
    expect(lift.peak).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('never grades a set above 12 reps', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(100, { r: 13 })], { bw: 80 })] })
    const lift = liftOf(S)
    expect(lift.current).toBeNull()
    expect(lift.peak).toBeNull()
  })

  it('grades all four squat catalogue ids as one lift', () => {
    const squatIds = ['0043', '1461', '1462', '1436']
    const S = profile({
      workouts: squatIds.map((id, i) => session(id, 10 + i * 5, [single(100)], { bw: 80 })),
    })
    const squats = overviewOf(S).strengthLevels.lifts.filter(l => l.key === 'squat')
    expect(squats).toHaveLength(1)
    expect(squats[0].current).toEqual({ level: 'Novice', ratio: 1.25 })
  })
})

describe('strength levels: sex tables', () => {
  it('uses the women table for a female profile', () => {
    const S = profile({
      sex: 'female',
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(liftOf(S).current).toEqual({ level: 'Advanced', ratio: 1.5 })
  })

  it('uses the men table for a male profile on the same lift', () => {
    const S = profile({
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })
})

describe('strength levels: thresholds and next level', () => {
  it('counts a ratio exactly on a threshold as that level', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    expect(liftOf(S).current.level).toBe('Intermediate')
  })

  it('reports the weight that reaches the next level, rounded up to a loadable step', () => {
    const S = profile({
      bodyweight: [weighIn(5, 81)],
      workouts: [session(SQUAT.id, 10, [single(100)], { bw: 80 })],
    })
    expect(liftOf(S).next).toEqual({ level: 'Intermediate', weight: 122.5 })
  })

  it('reaches the next level at the latest weigh-in, not an earlier one', () => {
    const S = profile({
      bodyweight: [weighIn(10, 60), weighIn(5, 81)],
      workouts: [session(SQUAT.id, 10, [single(100)], { bw: 80 })],
    })
    expect(liftOf(S).next).toEqual({ level: 'Intermediate', weight: 122.5 })
  })

  it('has no next level at Elite', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(240)], { bw: 80 })] })
    const lift = liftOf(S)
    expect(lift.current).toEqual({ level: 'Elite', ratio: 3 })
    expect(lift.next).toBeNull()
  })

  it('gives a pounds profile the same level and a next-level weight in pounds', () => {
    const kg = liftOf(profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] }))
    const lb = liftOf(profile({
      unit: 'lb',
      bodyweight: [weighIn(5, 176)],
      workouts: [session(SQUAT.id, 10, [single(264)])],
    }))
    expect(lb.current.level).toBe(kg.current.level)
    expect(lb.next).toEqual({ level: 'Advanced', weight: 400 })
  })

  it('grades the same after a switch to pounds: stamped Weigh-ins and Session body weight read converted (ADR 0031)', () => {
    const kg = liftOf(profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80, unit: 'kg' })] }))
    const fromWorkout = liftOf(profile({
      unit: 'lb',
      bodyweight: [],
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80, unit: 'kg' })],
    }))
    const fromLog = liftOf(profile({
      unit: 'lb',
      bodyweight: [{ ...weighIn(5, 80), unit: 'kg' }],
      workouts: [session(SQUAT.id, 10, [single(120)], { unit: 'kg' })],
    }))
    expect(fromWorkout.current).toEqual(kg.current)
    expect(fromLog.current).toEqual(kg.current)
  })
})

describe('strength levels: read from the Training log', () => {
  it('grades from the Training log estimate after a switch to pounds, across the lift exercises of one Workout', () => {
    const S = profile({
      bodyweight: [],
      workouts: [{
        ...session(SQUAT.id, 10, [{ done: true, weight: 100, r: 5 }], { bw: 80 }),
        entries: [
          { id: SQUAT.id, sets: [{ done: true, weight: 100, r: 5 }] },
          { id: '1461', sets: [{ done: true, weight: 225, r: 3, unit: 'lb' }] },
        ],
      }],
    })
    expect(switchUnit(S, 'lb')).toBe(true)
    const estimate = Math.max(best1RM(S, SQUAT.id).est, best1RM(S, '1461').est)
    expect(estimate).toBe(257.3)
    const bodyweightThen = 176.4
    const lift = liftOf(S)
    expect(lift.current).toEqual({ level: 'Novice', ratio: Math.round(estimate / bodyweightThen * 100) / 100 })
    expect(lift.peak).toEqual(lift.current)
  })
})

describe('strength levels: exercise stats', () => {
  it('returns the level for a graded lift', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    const stats = selectExerciseStats(S, SQUAT.id, { now: NOW, catalogue })
    expect(stats.strength.current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('returns no strength reading for an exercise that is not graded', () => {
    const S = profile({ workouts: [session(BENCH_NOT_GRADED.id, 10, [single(60)], { bw: 80 })] })
    const stats = selectExerciseStats(S, BENCH_NOT_GRADED.id, { now: NOW, catalogue })
    expect(stats.strength).toBeNull()
  })

  it('shows the squat level on any squat catalogue id', () => {
    const HIGH_BAR = { ...SQUAT, id: '1461', name: 'barbell high bar squat' }
    const squatCatalogue = catalogueOf([HIGH_BAR, SQUAT, BENCH_NOT_GRADED])
    const S = profile({ workouts: [session(HIGH_BAR.id, 10, [single(120)], { bw: 80 })] })
    const stats = selectExerciseStats(S, HIGH_BAR.id, { now: NOW, catalogue: squatCatalogue })
    expect(stats.strength.current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('gives the sex reason and no levels when sex is not set', () => {
    const S = profile({ sex: undefined, workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    const stats = selectExerciseStats(S, SQUAT.id, { now: NOW, catalogue })
    expect(stats.strength.reason).toBe('sex')
    expect(stats.strength.current).toBeNull()
    expect(stats.strength.peak).toBeNull()
  })

  it('gives the next level from a workout weigh-in when the body-weight log is empty', () => {
    const S = profile({ bodyweight: [], workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 180 })
  })

  it('takes the next level from the most recent weigh-in across the log and workouts', () => {
    const S = profile({
      bodyweight: [weighIn(20, 100)],
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 180 })
  })

  it('takes the next level from a newer log entry over an older workout weigh-in', () => {
    const S = profile({
      bodyweight: [weighIn(5, 81)],
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 182.5 })
  })

  it('gives the weigh-in reason when no body weight is logged anywhere', () => {
    const S = profile({ bodyweight: [], workouts: [session(SQUAT.id, 10, [single(120)])] })
    const stats = selectExerciseStats(S, SQUAT.id, { now: NOW, catalogue })
    expect(stats.strength.reason).toBe('weighIn')
    expect(stats.strength.current).toBeNull()
  })

  it('marks a lift not trained in 12 weeks as not trained lately and keeps its peak', () => {
    const S = profile({ workouts: [session(SQUAT.id, 100, [single(120)], { bw: 80 })] })
    const stats = selectExerciseStats(S, SQUAT.id, { now: NOW, catalogue })
    expect(stats.strength.trainedLately).toBe(false)
    expect(stats.strength.current).toBeNull()
    expect(stats.strength.peak).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('gives the next level and its weight from the latest weigh-in', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })] })
    const stats = selectExerciseStats(S, SQUAT.id, { now: NOW, catalogue })
    expect(stats.strength.next).toEqual({ level: 'Advanced', weight: 180 })
  })
})

describe('strength levels: age adjustment', () => {
  it('leaves the thresholds unchanged at age 40', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], birthYear: 1986, workouts: [session(SQUAT.id, 10, [single(150)], { bw: 100 })] })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 225 })
  })

  it('divides the thresholds by the age-60 coefficient of 1.30', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], birthYear: 1966, workouts: [session(SQUAT.id, 10, [single(120)], { bw: 100 })] })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.2 })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 175 })
  })

  it('interpolates the coefficient between the age-40 and age-45 rows', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], birthYear: 1984, workouts: [session(SQUAT.id, 10, [single(150)], { bw: 100 })] })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 220 })
  })

  it('caps the coefficient at age 80 and above', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], birthYear: 1930, workouts: [session(SQUAT.id, 10, [single(100)], { bw: 100 })] })
    expect(liftOf(S).current).toEqual({ level: 'Intermediate', ratio: 1 })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 112.5 })
  })

  it('does not adjust under 40', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], birthYear: 1990, workouts: [session(SQUAT.id, 10, [single(150)], { bw: 100 })] })
    expect(liftOf(S).next).toEqual({ level: 'Advanced', weight: 225 })
  })

  it('does not adjust without a birth year', () => {
    const S = profile({ bodyweight: [weighIn(5, 100)], workouts: [session(SQUAT.id, 10, [single(120)], { bw: 100 })] })
    expect(liftOf(S).current).toEqual({ level: 'Beginner', ratio: 1.2 })
    expect(liftOf(S).next).toEqual({ level: 'Novice', weight: 125 })
  })
})

const nowLevels = S => strengthLevelsOf(S, NOW)
const squatOf = S => nowLevels(S).lifts.find(l => l.key === 'squat')
const atMidnight = ageDays => ({ start: undefined, date: isoAgo(ageDays) })

describe('strength levels: the climb to the next level', () => {
  const reps = (weight, r) => [{ done: true, weight, r }]
  const climbOf = (sets, over = {}) => liftOf(profile({ workouts: [session(SQUAT.id, 10, sets, { bw: 80 })], bodyweight: [weighIn(5, 80)], ...over })).climb

  it('asks for more reps at the same weight when 12 or fewer reach the next level', () => {
    expect(climbOf(reps(140, 5))).toEqual({ set: { weight: 140, r: 5 }, nextSet: { weight: 140, r: 9 }, progress: expect.closeTo((163.3 / 80 - 1.5) / 0.75, 5) })
    expect(climbOf([], { workouts: [session(SQUAT.id, 10, reps(100, 5), { bw: 92 })], bodyweight: [weighIn(5, 92)] }).nextSet).toEqual({ weight: 100, r: 12 })
  })

  it('asks for a heavier loadable weight at the same reps when 12 are not enough', () => {
    expect(climbOf(reps(105, 8)).nextSet).toEqual({ weight: 142.5, r: 8 })
    expect(climbOf([single(120)]).nextSet).toEqual({ weight: 180, r: 1 })
  })

  it.each([[140, 5], [105, 8], [62.5, 12], [30, 10], [97.5, 3], [150, 1]])('names a set that reaches the next level once logged, from %s kg for %s reps', (weight, r) => {
    const before = liftOf(profile({ workouts: [session(SQUAT.id, 10, reps(weight, r), { bw: 80 })] }))
    const { nextSet } = before.climb
    const after = liftOf(profile({ workouts: [session(SQUAT.id, 1, reps(nextSet.weight, nextSet.r), { bw: 80 })] }))
    expect(after.current.level).toBe(before.next.level)
  })

  it('reads the strongest recent set, not an older heavier one', () => {
    const S = profile({ workouts: [session(SQUAT.id, 200, reps(150, 5), { bw: 80 }), session(SQUAT.id, 10, reps(100, 5), { bw: 80 })] })
    expect(liftOf(S).climb.set).toEqual({ weight: 100, r: 5 })
  })

  it('starts from zero below Beginner', () => {
    expect(climbOf([single(30)]).progress).toBeCloseTo(0.5)
  })

  it('is full with no next set at Elite, and missing for a lift not trained lately', () => {
    expect(climbOf([single(240)])).toEqual({ set: { weight: 240, r: 1 }, nextSet: null, progress: 1 })
    expect(liftOf(profile({ workouts: [session(SQUAT.id, 100, [single(120)], { bw: 80 })] })).climb).toBeNull()
  })

  it('steps in pounds for a pounds profile', () => {
    const { nextSet } = climbOf([], { unit: 'lb', bodyweight: [weighIn(5, 190)], workouts: [session(SQUAT.id, 10, reps(225, 8), { bw: 190, unit: 'lb' })] })
    expect(nextSet).toEqual({ weight: 340, r: 8 })
  })

  it('asks for a harder set than the one done, even when a lighter lifter could repeat it', () => {
    const lighter = profile({ workouts: [session(SQUAT.id, 10, reps(100, 5), { bw: 80 })], bodyweight: [weighIn(5, 75)] })
    expect(liftOf(lighter).current.level).toBe('Novice')
    expect(liftOf(lighter).climb.nextSet).toEqual({ weight: 100, r: 6 })
  })

  it('asks a lighter lifter for more weight once the set is already 12 reps', () => {
    expect(climbOf(reps(62.5, 12), { bodyweight: [weighIn(5, 65)] }).nextSet).toEqual({ weight: 65, r: 12 })
  })

  it('goes one step heavier when rounding leaves the first weight just short', () => {
    expect(climbOf([], { workouts: [session(SQUAT.id, 10, reps(40, 8), { bw: 97.1 })], bodyweight: [weighIn(5, 97.1)] }).nextSet).toEqual({ weight: 60, r: 8 })
  })
})

describe('strength levels: an empty profile', () => {
  it('asks for sex and lists every lift ungraded for a missing profile', () => {
    for (const S of [null, undefined]) {
      const reading = strengthLevelsOf(S, NOW)
      expect(reading.reason).toBe('sex')
      expect(reading.lifts).toHaveLength(9)
      expect(reading.lifts.every(l => !l.everTrained && l.current === null)).toBe(true)
    }
  })
})

describe('strength levels: which weigh-ins count', () => {
  it('ignores a logged weight of zero, a negative one and text', () => {
    for (const weight of [0, -80, 'heavy']) {
      const S = profile({ bodyweight: [weighIn(5, weight)], workouts: [session(SQUAT.id, 10, [single(120)])] })
      expect(nowLevels(S).reason).toBe('weighIn')
    }
  })

  it('ignores a logged weigh-in with no usable date', () => {
    const S = profile({ bodyweight: [{ date: 'sometime', weight: 80 }, null], workouts: [] })
    expect(nowLevels(S).reason).toBe('weighIn')
  })

  it('ignores a workout weigh-in on a workout with no usable date', () => {
    const S = profile({ bodyweight: [], workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80, date: 'sometime', start: undefined })] })
    expect(nowLevels(S).reason).toBe('weighIn')
  })

  it('does not grade a workout with no usable date', () => {
    const S = profile({ workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80, date: 'sometime', start: undefined })] })
    expect(squatOf(S).peak).toBeNull()
  })

  it('takes a weigh-in exactly 30 days from the workout', () => {
    const S = profile({
      bodyweight: [weighIn(40, 80)],
      workouts: [session(SQUAT.id, 10, [single(120)], atMidnight(10))],
    })
    expect(squatOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('takes the earlier of two weigh-ins equally far from the workout, whatever order they were logged in', () => {
    const S = profile({
      bodyweight: [weighIn(5, 90), weighIn(15, 80)],
      workouts: [session(SQUAT.id, 10, [single(120)], atMidnight(10))],
    })
    expect(squatOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })
})

describe('strength levels: the latest weigh-in', () => {
  it('prefers the body-weight log when a workout weigh-in falls on the same moment', () => {
    const S = profile({
      bodyweight: [weighIn(10, 100)],
      workouts: [session(SQUAT.id, 10, [single(120)], { ...atMidnight(10), bw: 80 })],
    })
    expect(squatOf(S).next).toEqual({ level: 'Advanced', weight: 225 })
  })

  it('keeps the first of two log entries on the same moment', () => {
    const S = profile({
      bodyweight: [weighIn(5, 90), weighIn(5, 100)],
      workouts: [session(SQUAT.id, 10, [single(120)], { bw: 80 })],
    })
    expect(squatOf(S).next).toEqual({ level: 'Advanced', weight: 202.5 })
  })

  it('takes an older log entry over nothing when workouts have no weigh-in', () => {
    const S = profile({ bodyweight: [weighIn(5, 90), weighIn(20, 70)], workouts: [] })
    expect(nowLevels(S).reason).toBeNull()
  })
})

describe('strength levels: current and peak windows', () => {
  it('does not count a workout exactly 12 weeks old as current or recent', () => {
    const S = profile({ workouts: [session(SQUAT.id, 84, [single(120)], { bw: 80 })] })
    const lift = squatOf(S)
    expect(lift.trainedLately).toBe(false)
    expect(lift.current).toBeNull()
    expect(lift.peak).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('counts a workout just inside 12 weeks as current', () => {
    const S = profile({ workouts: [session(SQUAT.id, 83, [single(120)], { bw: 80 })] })
    expect(squatOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('gives no next level for a lift trained only long ago', () => {
    const S = profile({ workouts: [session(SQUAT.id, 100, [single(120)], { bw: 80 })] })
    expect(squatOf(S).next).toBeNull()
  })

  it('keeps the highest ratio as the peak when a lighter session came later', () => {
    const S = profile({
      workouts: [
        session(SQUAT.id, 40, [single(100)], { bw: 80 }),
        session(SQUAT.id, 20, [single(120)], { bw: 80 }),
        session(SQUAT.id, 10, [single(100)], { bw: 80 }),
      ],
    })
    expect(squatOf(S).peak).toEqual({ level: 'Intermediate', ratio: 1.5 })
    expect(squatOf(S).current).toEqual({ level: 'Intermediate', ratio: 1.5 })
  })

  it('reads a workout from its heaviest squat variation in either entry order', () => {
    const sets = id => ({ id, sets: [single(id === '0043' ? 120 : 100)] })
    const mixed = order => profile({
      workouts: [{ id: 'w', date: isoAgo(10), start: NOW - 10 * DAY, bw: 80, entries: order.map(sets) }],
    })
    expect(squatOf(mixed(['0043', '1461'])).peak.ratio).toBe(1.5)
    expect(squatOf(mixed(['1461', '0043'])).peak.ratio).toBe(1.5)
  })

  it('counts a squat variation trained lately whichever id was trained last', () => {
    const recentOn = id => profile({
      workouts: [
        session(id, 10, [single(100)], { bw: 80 }),
        session(id === '0043' ? '1461' : '0043', 100, [single(100)], { bw: 80 }),
      ],
    })
    expect(squatOf(recentOn('0043')).trainedLately).toBe(true)
    expect(squatOf(recentOn('1461')).trainedLately).toBe(true)
  })
})

describe('strength levels: one lift by exercise id', () => {
  it('returns the reading of the lift the id belongs to with the reason', () => {
    const S = profile({ workouts: [session('0025', 10, [single(80)], { bw: 80 })] })
    const reading = strengthLevelOf(S, '0025', NOW)
    expect(reading.key).toBe('bench')
    expect(reading.reason).toBeNull()
    expect(reading.current).toEqual({ level: 'Intermediate', ratio: 1 })
  })

  it('returns null for an exercise that is not a graded lift', () => {
    expect(strengthLevelOf(profile(), 'not-a-lift', NOW)).toBeNull()
  })
})
