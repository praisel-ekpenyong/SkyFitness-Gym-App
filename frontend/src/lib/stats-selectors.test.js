import { describe, it, expect } from 'vitest'
import { selectStatsOverview, selectExerciseStats } from './stats-selectors.ts'
import { STRENGTH_FLOOR } from './recovery.ts'
import { toScale } from './effort.ts'
import { isoOf, parseDay } from './dates.ts'
import { catalogueOf } from './catalogue.ts'
import { switchTrainingStyle, setVolumeRange, clearVolumeRanges } from './volume-ranges.ts'

const DAY = 24 * 60 * 60 * 1000
const NOW = new Date(2026, 6, 1, 12).getTime()

const MUSCLE_SLUGS = [
  'trapezius', 'front-delts', 'side-delts', 'rear-delts', 'chest', 'upper-back', 'lats',
  'serratus', 'biceps', 'triceps', 'forearm', 'abs', 'obliques', 'lower-back', 'gluteal',
  'quadriceps', 'hamstring', 'adductors', 'hip-flexors', 'calves', 'tibialis',
]

const LIFT = { id: 'lift', name: 'Bench', bodyPart: 'chest', tg: 'pectorals', sm: [], eq: 'barbell' }
const CARDIO = { id: 'run', name: 'Run', bodyPart: 'cardio', tg: 'cardio', sm: [], mode: 'cardio' }
const KNOWN = { id: 'hold', name: 'Hold', bodyPart: 'waist', tg: 'abs', sm: [], mode: 'time' }
const LIFT_SLUG = 'chest'
const records = [LIFT, CARDIO, KNOWN]
const catalogue = catalogueOf(records)

const isoOfTs = ts => isoOf(new Date(ts))
const workoutAt = (id, ageDays, sets, extra = {}) => ({
  id: `w-${id}-${ageDays}`,
  date: isoOfTs(NOW - ageDays * DAY),
  start: NOW - ageDays * DAY,
  entries: [{ id, sets: sets.map(s => ({ ...s })) }],
  ...extra,
})
const doneSet = (w, r, extra = {}) => ({ done: true, weight: w, r, ...extra })

const profile = () => ({
  unit: 'kg',
  effort: 'rir',
  bodyweight: [{ date: isoOfTs(NOW - 40 * DAY), weight: 80 }],
  workouts: [
    workoutAt(LIFT.id, 40, [doneSet(60, 8), doneSet(60, 8)]),
    workoutAt(LIFT.id, 10, [doneSet(70, 8, { rir: 3 }), doneSet(70, 8, { rir: 4 })]),
    workoutAt(LIFT.id, 2, [doneSet(80, 5, { rir: 1 }), doneSet(80, 5, { rir: 2 }), doneSet(80, 5, { rir: 2 })]),
    workoutAt(CARDIO.id, 3, [{ done: true, min: 20, speed: 9 }]),
  ],
})

describe('now is required', () => {
  it('throws without an injected now', () => {
    const S = profile()
    expect(() => selectStatsOverview(S, {})).toThrow()
    expect(() => selectStatsOverview(S)).toThrow()
    expect(() => selectStatsOverview(S, { now: null })).toThrow()
    expect(() => selectExerciseStats(S, LIFT.id, {})).toThrow()
    expect(() => selectExerciseStats(S, LIFT.id)).toThrow()
    for (const now of [undefined, null, NaN, '2026-07-01']) {
      expect(() => selectStatsOverview(S, { now })).toThrow(/selectStatsOverview: now is required/)
    }
  })
})

describe('empties', () => {
  it('returns zeroed overview values for empty history', () => {
    const S = { unit: 'kg', effort: 'none', bodyweight: [], workouts: [] }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.muscles.rated).toBe(false)
    expect(over.muscles.hardActive).toBe(false)
    expect(over.muscles.worked).toEqual([])
    expect(over.muscles.missed).toEqual(MUSCLE_SLUGS)
    expect(over.effort).toBe(null)
    expect(Object.values(over.fatigue.values).every(v => v === 0)).toBe(true)
    expect(Object.values(over.strength.values).every(v => v === STRENGTH_FLOOR)).toBe(true)
    expect(over.strength.latest.chest).toBe(null)
    expect(over.strength.weeks.chest).toBe(null)
    expect(over.bodyweight.latest).toBe(null)
    expect(over.bodyweight.delta30).toBe(null)
    expect(over.exercisesFor(LIFT_SLUG)).toEqual([])
  })

  it('returns null for an unknown exercise', () => {
    expect(selectExerciseStats(profile(), 'no-such-exercise', { now: NOW, catalogue })).toBe(null)
  })

  it('returns empty curves for a known exercise with no logged sets', () => {
    const S = { unit: 'kg', workouts: [] }
    const st = selectExerciseStats(S, KNOWN.id, { now: NOW, catalogue })
    expect(st).not.toBe(null)
    expect(st.points).toEqual([])
    expect(st.effort).toBe(null)
  })

  it('cleanly tolerates workout.entries containing null, undefined, or non-objects', () => {
    const corrupted = {
      unit: 'kg',
      effort: 'none',
      bodyweight: [],
      workouts: [
        {
          id: 'w-corrupt',
          date: isoOfTs(NOW),
          start: NOW,
          entries: [
            null,
            undefined,
            'invalid-entry',
            42,
            { id: LIFT.id, sets: [doneSet(80, 5)] },
            null,
          ],
        },
      ],
    }
    const overview = selectStatsOverview(corrupted, { now: NOW, catalogue })
    expect(overview).toBeDefined()
    expect(overview.muscles.load[LIFT_SLUG]).toBeGreaterThan(0)
    expect(overview.counts.total).toBe(1)

    const exerciseStats = selectExerciseStats(corrupted, LIFT.id, { now: NOW, catalogue })
    expect(exerciseStats).toBeDefined()
    expect(exerciseStats.best).toBe(80)
  })
})

describe('window slicing', () => {
  it('excludes out-of-window work from the muscle map but keeps it for all-time', () => {
    const S = profile()
    const scoped = selectStatsOverview(S, { now: NOW, catalogue, muscleDays: 30 })
    const all = selectStatsOverview(S, { now: NOW, catalogue, muscleDays: 0 })
    expect(scoped.muscles.load[LIFT_SLUG]).toBeGreaterThan(0)
    expect(all.muscles.load[LIFT_SLUG]).toBeGreaterThan(scoped.muscles.load[LIFT_SLUG])
  })

  it('slices the effort window off the injected now, not the wall clock', () => {
    const S = profile()
    const scoped = selectStatsOverview(S, { now: NOW, catalogue, effortDays: 5 })
    const wide = selectStatsOverview(S, { now: NOW, catalogue, effortDays: 30 })
    expect(scoped.effort.done).toBeLessThan(wide.effort.done)
    expect(scoped.effort.rated).toBe(3)
    expect(wide.effort.rated).toBe(5)
  })
})

describe('hard-set fallback', () => {
  it('applies the hard filter silently falling back when the window holds no hard sets', () => {
    const easy = {
      unit: 'kg', effort: 'rir', bodyweight: [], workouts: [
        workoutAt(LIFT.id, 2, [doneSet(50, 8, { rir: 5 }), doneSet(50, 8, { rir: 4 })]),
      ],
    }
    const on = selectStatsOverview(easy, { now: NOW, catalogue, muscleDays: 30, hardOnly: true })
    expect(on.muscles.rated).toBe(true)
    expect(on.muscles.hardActive).toBe(false)
    const off = selectStatsOverview(easy, { now: NOW, catalogue, muscleDays: 30, hardOnly: false })
    expect(on.muscles.load[LIFT_SLUG]).toBe(off.muscles.load[LIFT_SLUG])
  })

  it('narrows the map to hard sets when the window holds them', () => {
    const S = profile()
    const hard = selectStatsOverview(S, { now: NOW, catalogue, muscleDays: 30, hardOnly: true })
    const all = selectStatsOverview(S, { now: NOW, catalogue, muscleDays: 30, hardOnly: false })
    expect(hard.muscles.rated).toBe(true)
    expect(hard.muscles.hardActive).toBe(true)
    expect(hard.muscles.load[LIFT_SLUG]).toBeLessThan(all.muscles.load[LIFT_SLUG])
  })
})

describe('mode gating', () => {
  it('resolves reps authoritatively when an entry mixes reps and timed rows', () => {
    const S = {
      unit: 'kg', workouts: [
        workoutAt(LIFT.id, 2, [
          doneSet(80, 5),
          { done: true, sec: 60, weight: 0 },
        ]),
      ],
    }
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.mode).toBe('reps')
    expect(st.e1rmPoints.length).toBeGreaterThan(0)
  })

  it('gates cardio and timed work out of the 1RM curve', () => {
    const cardio = selectExerciseStats(profile(), CARDIO.id, { now: NOW, catalogue })
    expect(cardio.mode).toBe('cardio')
    expect(cardio.e1rmPoints).toEqual([])
    expect(cardio.e1rmBest).toBe(null)

    const timed = {
      unit: 'kg', workouts: [
        { ...workoutAt(LIFT.id, 2, [{ done: true, sec: 60, weight: 10 }]), entries: [{ id: LIFT.id, target: { mode: 'time' }, sets: [{ done: true, sec: 60, weight: 10 }] }] },
      ],
    }
    const tst = selectExerciseStats(timed, LIFT.id, { now: NOW, catalogue })
    expect(tst.mode).toBe('time')
    expect(tst.e1rmPoints).toEqual([])
    expect(tst.e1rmBest).toBe(null)
  })
})

describe('effort scale', () => {
  it('reports the average in the profile display scale', () => {
    const S = profile()
    const rir = selectStatsOverview(S, { now: NOW, catalogue })
    expect(rir.scale).toBe('rir')
    expect(rir.effort.avg).toBeCloseTo(2.4, 10)

    const rpe = selectStatsOverview({ ...S, effort: 'rpe' }, { now: NOW, catalogue })
    expect(rpe.scale).toBe('rpe')
    expect(rpe.effort.avg).toBe(toScale('rpe', 2.4))
  })

  it('is null when nothing was rated', () => {
    const S = {
      unit: 'kg', effort: 'none', bodyweight: [], workouts: [
        workoutAt(LIFT.id, 2, [doneSet(80, 5), doneSet(80, 5)]),
      ],
    }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.effort).toBe(null)
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.effort).toBe(null)
  })
})

describe('estimated 1RM best', () => {
  it('peaks at the strongest session estimate', () => {
    const st = selectExerciseStats(profile(), LIFT.id, { now: NOW, catalogue })
    expect(st.e1rmBest.est).toBeCloseTo(93.3, 1)
  })
})

describe('work-set-only counting', () => {
  it('ignores warm-ups and unchecked sets everywhere', () => {
    const S = {
      unit: 'kg', effort: 'rir', bodyweight: [], workouts: [{
        id: 'w1', date: isoOfTs(NOW - DAY), start: NOW - DAY,
        entries: [{ id: LIFT.id, sets: [
          { done: true, phase: 'warmup', weight: 200, r: 1, rir: 0 },
          { done: false, weight: 200, r: 5, rir: 0 },
          doneSet(60, 8, { rir: 2 }),
        ] }],
      }],
    }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.muscles.load[LIFT_SLUG]).toBe(1)
    expect(over.effort.rated).toBe(1)
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.best).toBe(60)
  })
})

describe('bodyweight and catalogue', () => {
  it('resolves bodyweight from the profile and lets the override win', () => {
    const a = selectStatsOverview(profile(), { now: NOW, catalogue })
    expect(a.bodyweightKg).toBe(80)
    const b = selectStatsOverview(profile(), { now: NOW, catalogue, bodyweightKg: 90 })
    expect(b.bodyweightKg).toBe(90)
  })

  it('accepts a catalogue', () => {
    const custom = { id: 'custom-lift', name: 'Custom lift', bodyPart: 'chest', tg: 'chest', sm: [] }
    const S = {
      unit: 'kg', workouts: [workoutAt(custom.id, 2, [doneSet(50, 8)])],
    }
    expect(selectExerciseStats(S, custom.id, { now: NOW })).toBe(null)
    const catalogue = catalogueOf([custom])
    const st = selectExerciseStats(S, custom.id, { now: NOW, catalogue })
    expect(st).not.toBe(null)
    expect(st.name).toBe('Custom lift')
  })
})

describe('display-ready values', () => {
  it('rounds loads and pre-sizes top-set dots', () => {
    const st = selectExerciseStats(profile(), LIFT.id, { now: NOW, catalogue })
    expect(Number.isInteger(st.best * 10)).toBe(true)
    const sized = st.points.filter(p => p.m != null)
    expect(sized.length, 'the lift has top-set dots to size').toBeGreaterThan(0)
    for (const p of sized) {
      expect(p.m).toBeGreaterThanOrEqual(0)
      expect(p.m).toBeLessThanOrEqual(1)
    }
    const rpe = selectExerciseStats({ ...profile(), effort: 'rpe' }, LIFT.id, { now: NOW, catalogue })
    expect(rpe.points.length).toBe(st.points.length)
  })
})

describe('calendar windows', () => {
  it('uses the current calendar week for the Week muscle window', () => {
    const S = { workouts: [
      workoutAt(LIFT.id, 3, [doneSet(50, 5)]),
      workoutAt(LIFT.id, 1, [doneSet(60, 5), doneSet(60, 5)]),
    ] }
    const over = selectStatsOverview(S, { now: NOW, catalogue, muscleDays: 7 })
    expect(over.muscles.load.chest).toBe(2)
    expect(over.muscles.count).toBe(1)
  })
})

describe('overview history', () => {
  it('derives month counts, the trailing week streak and recent Workouts from the injected clock', () => {
    const S = { workouts: [
      workoutAt(LIFT.id, 15, [doneSet(50, 5)]),
      workoutAt(LIFT.id, 8, [doneSet(60, 5)]),
      workoutAt(LIFT.id, 0, [doneSet(70, 5)]),
    ] }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.counts).toEqual({ total: 3, month: 1, streak: { current: 3, best: 3 }, weeks12: 3 })
    expect(over.workouts.recent.map(w => w.date)).toEqual(['2026-07-01', '2026-06-23', '2026-06-16'])
    expect(over.workouts.forDay('2026-06-23')).toEqual([S.workouts[1]])
    expect(over.workouts.forDay('2026-06-24')).toEqual([])
  })
})

describe('exercise sessions read in the Profile unit (ADR 0031)', () => {
  it('lists the sets of a kg Workout in pounds after a switch, as the chart does', () => {
    const S = { unit: 'lb', effort: 'none', bodyweight: [], workouts: [workoutAt(LIFT.id, 2, [doneSet(100, 5)], { unit: 'kg' })] }
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.recent[0].y).toBe(220.5)
    expect(st.recent[0].sets.map(s => s.weight)).toEqual([220.5])
    expect(S.workouts[0].entries[0].sets[0].weight).toBe(100)
  })
})

describe('body-weight log readings', () => {
  it('returns selected-window chart points, the latest weigh-in, a 30-day delta and goal', () => {
    const S = { unit: 'lb', targetW: 165, bodyweight: [
      { date: '2026-05-01', weight: 185 }, { date: '2026-06-10', weight: 180 }, { date: '2026-06-30', weight: 176 },
    ] }
    const over = selectStatsOverview(S, { now: NOW, catalogue, bodyweightDays: 7 })
    expect(over.bodyweight.points).toEqual([{ t: new Date('2026-06-30T12:00:00').getTime(), date: '2026-06-30', y: 176 }])
    expect(over.bodyweight.latest).toEqual({ date: '2026-06-30', weight: 176 })
    expect(over.bodyweight.delta30).toBe(-4)
    expect(over.bodyweight.goal).toBe(165)
    expect(over.bodyweightKg).toBe(79.8)
  })
  it('reads Weigh-ins stamped in kg in a pounds profile, after a unit switch (ADR 0031)', () => {
    const S = { unit: 'lb', targetW: 165.3, bodyweight: [
      { date: '2026-06-10', weight: 80, unit: 'kg' }, { date: '2026-06-30', weight: 176 },
    ] }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.bodyweight.points.map(p => p.y)).toEqual([176.4, 176])
    expect(over.bodyweight.latest.weight).toBe(176)
    expect(over.bodyweight.delta30).toBe(-0.4)
    const kgLatest = selectStatsOverview({ unit: 'lb', bodyweight: [{ date: '2026-06-30', weight: 80, unit: 'kg' }] }, { now: NOW, catalogue })
    expect(kgLatest.bodyweightKg).toBeCloseTo(80, 6)
  })
})

describe('muscle attribution prefers the logged snapshot', () => {
  it('reads fatigue from a deleted exercise snapshot', () => {
    const workout = workoutAt('deleted', 1, [doneSet(60, 5)])
    workout.entries[0].name = 'Old bench'
    workout.entries[0].muscleWeights = { quadriceps: 1 }
    const S = { unit: 'kg', workouts: [workout] }

    const fatigue = selectStatsOverview(S, { now: NOW }).fatigue

    expect(fatigue.exercisesOf('quadriceps')).toEqual([{ id: 'deleted', name: 'Old bench', sets: 1 }])
    expect(fatigue.values.quadriceps).toBeGreaterThan(0)
    expect(fatigue.values.chest).toBe(0)
  })

  it('attributes load, fatigue and latest-trained by logged muscleWeights when they differ from the catalogue', () => {
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 2, [doneSet(50, 5)])] }
    S.workouts[0].entries[0].muscleWeights = { quadriceps: 1 }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.muscles.load.quadriceps).toBe(1)
    expect(over.muscles.load.chest).toBe(0)
    expect(over.fatigue.values.quadriceps).toBeGreaterThan(0)
    expect(over.fatigue.values.chest).toBe(0)
    expect(over.strength.latest.quadriceps).not.toBe(null)
    expect(over.strength.latest.chest).toBe(null)
    expect(selectExerciseStats(S, LIFT.id, { now: NOW, catalogue }).name).toBe('Bench')
  })
})

describe('Fatigue load', () => {
  const chestFatigue = (S, opts = {}) => selectStatsOverview(S, { now: NOW, ...opts }).fatigue.values.chest

  it('counts the lifter\'s own weight on a bodyweight exercise', () => {
    /** @type {any} */
    const S = { unit: 'kg', customEx: [{ ...LIFT, eq: 'body weight' }], workouts: [workoutAt(LIFT.id, 1, [doneSet(0, 10)])] }
    expect(chestFatigue(S, { bodyweightKg: 100 })).toBeGreaterThan(chestFatigue(S, { bodyweightKg: 50 }))
  })

  it('reads a Workout with no unit of its own in the Profile unit', () => {
    /** @type {(unit: string, weight: number) => any} */
    const lifted = (unit, weight) => ({ unit, customEx: [LIFT], workouts: [workoutAt(LIFT.id, 1, [doneSet(weight, 5)])] })
    expect(chestFatigue(lifted('lb', 220.462))).toBeCloseTo(chestFatigue(lifted('kg', 100)), 4)
  })
})

describe('catalogue snapshot', () => {
  it('uses Profile customs consistently for balance, Fatigue, strength and drilldown', () => {
    const S = { unit: 'kg', customEx: [LIFT], workouts: [workoutAt(LIFT.id, 21, [doneSet(60, 5)])] }
    const over = selectStatsOverview(S, { now: NOW })
    expect(over.muscles.load.chest).toBe(1)
    expect(over.fatigue.values.chest).toBeGreaterThan(0)
    expect(over.strength.values.chest).toBeCloseTo(0.8409, 4)
    expect(over.strength.weeks.chest).toBe(3)
    expect(over.strength.weeks.quadriceps).toBe(null)
    expect(over.strength.order[0]).toBe('chest')
    expect(over.strength.detrained).toContain('chest')
    expect(over.exercisesFor('chest')[0]).toMatchObject({ id: 'lift', name: 'Bench', primary: 'chest', est: 70, current: 58.9 })
    expect(selectExerciseStats(S, 'lift', { now: NOW }).name).toBe('Bench')
  })
})

describe('exercise index and sessions', () => {
  it('puts the lift trained last first and keeps recent session rows and targets', () => {
    const target = { mode: 'reps', reps: 5, weight: 60 }
    const latest = workoutAt(LIFT.id, 1, [doneSet(60, 5, { rir: 2 })])
    latest.entries[0].target = target
    const S = { unit: 'kg', customEx: [LIFT, KNOWN], workouts: [
      workoutAt(LIFT.id, 20, [doneSet(100, 5)]),
      workoutAt(KNOWN.id, 10, [{ done: true, sec: 75 }]), latest,
    ] }
    const over = selectStatsOverview(S, { now: NOW })
    expect(over.exerciseIndex).toEqual([
      { id: 'lift', name: 'Bench', current: 60, mode: 'reps', unit: 'kg' },
      { id: 'hold', name: 'Hold', current: 75, mode: 'time', unit: 's' },
    ])
    const st = selectExerciseStats(S, 'lift', { now: NOW })
    expect(st.best).toBe(100)
    expect(st.recent[0]).toMatchObject({ y: 60, sets: [doneSet(60, 5, { rir: 2 })], targets: [target] })
    expect(st.points[1]).toMatchObject({ effort: 2, m: 0.5 })
  })

  it('opens a workout’s lifts ahead of its holds, in the order they were done', () => {
    const w = workoutAt(KNOWN.id, 1, [{ done: true, sec: 180 }])
    w.entries.push(workoutAt('light', 1, [doneSet(10, 5)]).entries[0], workoutAt(LIFT.id, 1, [doneSet(60, 5)]).entries[0])
    /** @type {any} */
    const S = { unit: 'kg', customEx: [LIFT, KNOWN, { ...LIFT, id: 'light', name: 'Light' }], workouts: [w] }
    expect(selectStatsOverview(S, { now: NOW }).exerciseIndex.map(ex => ex.id)).toEqual(['light', LIFT.id, KNOWN.id])
  })

  it('reads a lift never loaded by its most reps, and keeps an unloaded Workout of a loaded one in its history', () => {
    /** @type {any} */
    const none = { unit: 'kg', workouts: [workoutAt(LIFT.id, 9, [doneSet(0, 8), doneSet(0, 6)]), workoutAt(LIFT.id, 1, [doneSet(0, 11)])] }
    const st = selectExerciseStats(none, LIFT.id, { now: NOW, catalogue })
    expect(st).toMatchObject({ unweighted: true, unit: 'reps', peak: 11 })
    expect(st.points.map(p => p.y)).toEqual([8, 11])
    /** @type {any} */
    const mixed = { unit: 'kg', workouts: [workoutAt(LIFT.id, 9, [doneSet(5, 8)]), none.workouts[1]] }
    const some = selectExerciseStats(mixed, LIFT.id, { now: NOW, catalogue })
    expect(some).toMatchObject({ unweighted: false, unit: 'kg' })
    expect(some.points.map(p => p.y)).toEqual([5])
    expect(some.recent.map(p => p.sets[0].r)).toEqual([11, 8])
  })

  it('shows a loaded lift by its last loaded Workout when the latest one had no weight', () => {
    /** @type {any} */
    const S = { unit: 'kg', workouts: [
      workoutAt(LIFT.id, 20, [doneSet(50, 5)]), workoutAt(LIFT.id, 9, [doneSet(60, 5)]), workoutAt(LIFT.id, 1, [doneSet(0, 12)]),
    ] }
    expect(selectStatsOverview(S, { now: NOW, catalogue }).exerciseIndex[0]).toMatchObject({ id: LIFT.id, current: 60, unit: 'kg' })
  })

  it('marks only the Set that made a Record, read from the Training log: the heaviest Set of a Workout that beat every earlier one', () => {
    const S = { unit: 'kg', workouts: [
      workoutAt(LIFT.id, 20, [doneSet(90, 3)]),
      workoutAt(LIFT.id, 10, [doneSet(90, 10), doneSet(100, 3), doneSet(95, 6)]),
      workoutAt(LIFT.id, 1, [doneSet(80, 5)], { prs: [LIFT.id] }),
    ] }
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.recent.map(p => p.record)).toEqual([null, 1, null])
  })

  it('marks each lift\'s own Record when one Workout made two', () => {
    const both = (ageDays, benchLoad, rowLoad) => {
      const workout = workoutAt(LIFT.id, ageDays, [doneSet(benchLoad, 5)])
      workout.entries.push({ id: 'row', sets: [doneSet(40, 8), doneSet(rowLoad, 5)] })
      return workout
    }
    /** @type {any} */
    const S = { unit: 'kg', customEx: [LIFT, { ...LIFT, id: 'row', name: 'Row' }], workouts: [both(9, 60, 50), both(1, 70, 60)] }
    const recordOf = id => selectExerciseStats(S, id, { now: NOW }).recent[0].record
    expect([recordOf(LIFT.id), recordOf('row')]).toEqual([0, 1])
  })

  it('marks the first Set at the heaviest load when several Sets share it', () => {
    const S = { unit: 'kg', workouts: [
      workoutAt(LIFT.id, 5, [doneSet(80, 5)]),
      workoutAt(LIFT.id, 1, [doneSet(90, 8), doneSet(100, 5), doneSet(100, 6)]),
    ] }
    expect(selectExerciseStats(S, LIFT.id, { now: NOW, catalogue }).recent[0].record).toBe(1)
  })

  it('survives a legacy top-weight Workout, which has no Set to mark', () => {
    const legacy = workoutAt(LIFT.id, 1, [])
    legacy.entries[0].topW = 120
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 5, [doneSet(80, 5)]), legacy] }
    const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
    expect(st.recent.map(p => p.record)).toEqual([null])
  })

  it('marks no Set on a timed exercise, which has no estimate', () => {
    const S = { workouts: [workoutAt(KNOWN.id, 1, [{ done: true, sec: 60 }], { prs: [KNOWN.id] })] }
    expect(selectExerciseStats(S, KNOWN.id, { now: NOW, catalogue }).recent[0].record).toBe(null)
  })
})

it('uses the latest entry Mode when an exercise changes from reps to time', () => {
  const S = { workouts: [
    workoutAt(LIFT.id, 10, [doneSet(80, 5)]),
    workoutAt(LIFT.id, 1, [{ done: true, sec: 60 }]),
  ] }
  const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
  expect(st.mode).toBe('time')
  expect(st.points.map(p => p.y)).toEqual([60])
  expect(st.e1rmPoints).toEqual([])
})

it('returns scaled effort thresholds, histogram labels and bar widths', () => {
  const over = selectStatsOverview({ ...profile(), effort: 'rpe' }, { now: NOW, catalogue })
  expect(over.effort.hardThreshold).toBe(7)
  expect(over.effort.histogram[2]).toMatchObject({ value: 8, hard: true, width: 100, percent: 40 })
  expect(over.effort.histogram[4]).toMatchObject({ value: 6, tail: true, hard: false, width: 50, percent: 20 })
})

it('keeps a named historical exercise selectable after its Custom exercise was deleted', () => {
  const workout = workoutAt('deleted', 1, [doneSet(60, 5)])
  workout.entries[0].name = 'Old bench'
  workout.entries[0].muscleWeights = { chest: 1 }
  const S = { workouts: [workout] }
  const over = selectStatsOverview(S, { now: NOW })
  expect(over.exerciseIndex[0]).toMatchObject({ id: 'deleted', name: 'Old bench', current: 60 })
  expect(selectExerciseStats(S, 'deleted', { now: NOW }).best).toBe(60)
  expect(over.exercisesFor('chest')[0].name).toBe('Old bench')
})

describe('read-time unit normalization across selectors (ADR 0031)', () => {
  it('normalizes exercise stats points and overview index to active profile unit', () => {
    const workoutLb = workoutAt(LIFT.id, 5, [doneSet(200, 5)], { unit: 'lb' })
    const stateKg = { unit: 'kg', customEx: [LIFT], workouts: [workoutLb] }

    const stKg = selectExerciseStats(stateKg, LIFT.id, { now: NOW, catalogue })
    expect(stKg.unit).toBe('kg')
    expect(stKg.best).toBe(90.7)
    expect(stKg.points[0].y).toBe(90.7)

    const overKg = selectStatsOverview(stateKg, { now: NOW, catalogue })
    expect(overKg.exerciseIndex[0]).toMatchObject({ id: LIFT.id, current: 90.7, unit: 'kg' })

    const stateLb = { unit: 'lb', customEx: [LIFT], workouts: [workoutLb] }
    const stLb = selectExerciseStats(stateLb, LIFT.id, { now: NOW, catalogue })
    expect(stLb.unit).toBe('lb')
    expect(stLb.best).toBe(200)
    expect(stLb.points[0].y).toBe(200)

    const overLb = selectStatsOverview(stateLb, { now: NOW, catalogue })
    expect(overLb.exerciseIndex[0]).toMatchObject({ id: LIFT.id, current: 200, unit: 'lb' })
  })
})

describe('history re-read through the catalogue corrections', () => {
  it('credits a stored back squat workout to quads in load and fatigue', () => {
    const stored = workoutAt('0043', 1, [doneSet(100, 5), doneSet(100, 5), doneSet(100, 5)])
    const S = { unit: 'kg', effort: 'none', bodyweight: [], workouts: [stored] }
    const before = JSON.stringify(S)

    const over = selectStatsOverview(S, { now: NOW })

    expect(over.muscles.load.quadriceps).toBe(3)
    expect(over.muscles.load.gluteal).toBe(1.2)
    expect(over.muscles.load.adductors).toBe(1.2)
    expect(over.muscles.load.hamstring).toBe(0)
    expect(over.fatigue.values.quadriceps).toBeGreaterThan(over.fatigue.values.gluteal)
    expect(over.fatigue.values.hamstring).toBe(0)
    expect(JSON.stringify(S)).toBe(before)
  })
})

describe('weekly volume', () => {
  const COUNT_ONLY = ['trapezius', 'forearm', 'lower-back', 'obliques', 'adductors', 'serratus', 'hip-flexors', 'tibialis']

  it('reads an empty week as zero done against the Standard volume ranges, with count-only muscles unranged', () => {
    const over = selectStatsOverview({ workouts: [] }, { now: NOW, catalogue })
    const { muscles } = over.weeklyVolume
    expect(Object.keys(muscles).sort()).toEqual([...MUSCLE_SLUGS].sort())
    expect(muscles.chest).toEqual({ done: 0, projected: null, planned: 0, range: [10, 20], verdict: 'below', edited: false })
    expect(muscles['side-delts'].range).toEqual([8, 20])
    expect(muscles.gluteal.range).toEqual([4, 16])
    for (const slug of COUNT_ONLY) {
      expect(muscles[slug]).toEqual({ done: 0, projected: null, planned: 0, range: null, verdict: null, edited: false })
    }
  })

  it('counts performed work sets from this week only, leaving out warm-ups, unchecked sets and last week', () => {
    const S = { workouts: [
      workoutAt(LIFT.id, 3, [doneSet(60, 8), doneSet(60, 8)]),
      workoutAt(LIFT.id, 1, [
        { done: true, phase: 'warmup', weight: 40, r: 10 },
        { done: false, weight: 60, r: 8 },
        doneSet(60, 8), doneSet(60, 8), doneSet(60, 8),
      ]),
    ] }
    const { chest } = selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles
    expect(chest.done).toBe(3)
    expect(chest.verdict).toBe('below')
  })

  it('counts the Active workout as done mid-session', () => {
    const S = {
      workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 8 }, () => doneSet(60, 8)))],
      active: { name: 'Push', start: NOW - 3600e3, entries: [{ id: LIFT.id, sets: [
        doneSet(60, 8), doneSet(60, 8), { done: false, weight: 60, r: 8 }, { done: true, phase: 'warmup', weight: 40, r: 10 },
      ] }] },
    }
    const { chest } = selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles
    expect(chest.done).toBe(10)
    expect(chest.verdict).toBe('in')
  })

  it('reads above when the sets pass the top of the range, and secondary work counts 0.4', () => {
    const PRESS = { id: 'press', name: 'Press', muscleWeights: { 'front-delts': 1, triceps: 0.4 } }
    const withPress = catalogueOf([LIFT, PRESS])
    const S = { workouts: [workoutAt(PRESS.id, 0, Array.from({ length: 13 }, () => doneSet(40, 8)))] }
    const { muscles } = selectStatsOverview(S, { now: NOW, catalogue: withPress }).weeklyVolume
    expect(muscles['front-delts']).toMatchObject({ done: 13, range: [0, 12], verdict: 'above' })
    expect(muscles.triceps).toMatchObject({ done: 5.2, verdict: 'below' })
  })

  it('never reads front delts as below, even untrained', () => {
    const { muscles } = selectStatsOverview({ workouts: [] }, { now: NOW, catalogue }).weeklyVolume
    expect(muscles['front-delts'].verdict).toBe('in')
  })

  it('never reads front delts as below after a per-muscle edit: the low end stays at 0', () => {
    const stored = { workouts: [], volumeRanges: { 'front-delts': [4, 10] } }
    expect(selectStatsOverview(stored, { now: NOW, catalogue }).weeklyVolume.muscles['front-delts'])
      .toMatchObject({ range: [0, 10], verdict: 'in', edited: true })
    const edited = { workouts: [] }
    setVolumeRange(edited, 'front-delts', [6, 14])
    expect(selectStatsOverview(edited, { now: NOW, catalogue }).weeklyVolume.muscles['front-delts'])
      .toMatchObject({ range: [0, 14], verdict: 'in', edited: true })
  })

  it('gives a count-only muscle its count and no verdict', () => {
    const SHRUG = { id: 'shrug', name: 'Shrug', muscleWeights: { trapezius: 1 } }
    const withShrug = catalogueOf([SHRUG])
    const S = { workouts: [workoutAt(SHRUG.id, 0, [doneSet(80, 10), doneSet(80, 10)])] }
    const { trapezius } = selectStatsOverview(S, { now: NOW, catalogue: withShrug }).weeklyVolume.muscles
    expect(trapezius).toEqual({ done: 2, projected: null, planned: 0, range: null, verdict: null, edited: false })
  })
})

describe('projected volume', () => {
  const MONDAY = NOW - 2 * DAY
  const push = { id: 'push', name: 'Push', ex: [{ id: LIFT.id, sets: 4 }] }
  const legs = { id: 'legs', name: 'Legs', ex: [{ id: 'squat', sets: 5 }] }
  const SQUAT = { id: 'squat', name: 'Squat', muscleWeights: { quadriceps: 1, gluteal: 0.4 } }
  const withSquat = catalogueOf([LIFT, SQUAT])
  const monWedFri = () => ({ routines: [push, legs], week: [null, 'push', null, 'push', null, 'push', null], workouts: [] })
  const volume = (S, now = NOW) => selectStatsOverview(S, { now, catalogue: withSquat }).weeklyVolume.muscles

  it('reads a Monday with a full week schedule and nothing trained as on track', () => {
    const { chest } = volume(monWedFri(), MONDAY)
    expect(chest).toMatchObject({ done: 0, projected: 12, range: [10, 20], verdict: 'in' })
  })

  it('adds nothing for a missed past day mid-week', () => {
    const { chest } = volume(monWedFri())
    expect(chest).toMatchObject({ done: 0, projected: 8, verdict: 'below' })
  })

  it('counts a Rescheduled day in place of the week schedule', () => {
    const S = { ...monWedFri(), dayPlan: { '2026-07-03': 'legs', '2026-07-02': 'push' } }
    const { chest, quadriceps, gluteal } = volume(S)
    expect(chest.projected).toBe(8)
    expect(quadriceps).toMatchObject({ done: 0, projected: 5, verdict: 'below' })
    expect(gluteal.projected).toBe(2)
  })

  it('adds nothing for a declared rest day', () => {
    const S = { ...monWedFri(), dayPlan: { '2026-07-03': 'rest' } }
    expect(volume(S).chest.projected).toBe(4)
  })

  it('has no projection without a week schedule, and the verdict reads sets done', () => {
    const S = { routines: [push], workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 10 }, () => doneSet(60, 8)))] }
    expect(volume(S).chest).toMatchObject({ done: 10, projected: null, verdict: 'in' })
  })

  it('does not count today\'s routine again once today is trained', () => {
    const S = { ...monWedFri(), workouts: [workoutAt(LIFT.id, 0, [doneSet(60, 8), doneSet(60, 8), doneSet(60, 8)])] }
    expect(volume(S).chest).toMatchObject({ done: 3, projected: 7, verdict: 'below' })
  })

  it('counts an Active workout mid-session as done and leaves today\'s routine out', () => {
    const S = { ...monWedFri(), active: { name: 'Push', start: NOW - 1800e3, entries: [{ id: LIFT.id, sets: [
      doneSet(60, 8), doneSet(60, 8), { done: false, weight: 60, r: 8 }, { done: true, phase: 'warmup', weight: 40, r: 10 },
    ] }] } }
    expect(volume(S).chest).toMatchObject({ done: 2, projected: 6, verdict: 'below' })
  })

  it('reads above from the projection when the plan passes the top of the range', () => {
    const big = { ...push, ex: [{ id: LIFT.id, sets: 8 }] }
    const S = { ...monWedFri(), routines: [big, legs], workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 6 }, () => doneSet(60, 8)))] }
    expect(volume(S).chest).toMatchObject({ done: 6, projected: 22, verdict: 'above' })
  })

  it('leaves out an Active workout left over from last week and still counts today\'s routine', () => {
    const lastWeek = NOW - 7 * DAY
    const S = { ...monWedFri(), active: { name: 'Push', date: '2026-06-24', start: lastWeek, entries: [{ id: LIFT.id, sets: [
      doneSet(60, 8), doneSet(60, 8), doneSet(60, 8),
    ] }] } }
    expect(volume(S).chest).toMatchObject({ done: 0, projected: 8, verdict: 'below' })
  })

  it('counts an Active workout from earlier this week as done but still projects today\'s routine', () => {
    const S = { ...monWedFri(), active: { name: 'Push', date: '2026-06-30', start: NOW - DAY, entries: [{ id: LIFT.id, sets: [
      doneSet(60, 8), doneSet(60, 8),
    ] }] } }
    expect(volume(S).chest).toMatchObject({ done: 2, projected: 10, verdict: 'in' })
  })

  it('has no projection when the week schedule only names routines that no longer exist', () => {
    const S = { routines: [push], week: [null, 'gone', null, 'gone', null, 'gone', null], workouts: [
      workoutAt(LIFT.id, 1, Array.from({ length: 10 }, () => doneSet(60, 8))),
    ] }
    expect(volume(S).chest).toMatchObject({ done: 10, projected: null, verdict: 'in' })
  })

  it('on Sunday counts the whole week from Monday and projects only Sunday\'s routine', () => {
    const SUNDAY = NOW + 4 * DAY
    const S = { ...monWedFri(), week: ['push', 'push', null, null, null, null, null], workouts: [
      { ...workoutAt(LIFT.id, -4, [doneSet(60, 8)]), date: '2026-06-29' },
      { ...workoutAt(LIFT.id, -3, [doneSet(60, 8), doneSet(60, 8)]), date: '2026-07-04' },
    ] }
    expect(volume(S, SUNDAY).chest).toMatchObject({ done: 3, projected: 7 })
    S.workouts.push({ ...workoutAt(LIFT.id, -5, [doneSet(60, 8)]), date: '2026-07-05' })
    expect(volume(S, SUNDAY).chest).toMatchObject({ done: 4, projected: 4 })
  })

  it('reports the sets still planned, which is the projection minus what is done', () => {
    const S = { ...monWedFri(), workouts: [workoutAt(LIFT.id, 0, [doneSet(60, 8), doneSet(60, 8), doneSet(60, 8)])] }
    expect(volume(S).chest).toMatchObject({ done: 3, projected: 7, planned: 4 })
    expect(volume(monWedFri(), MONDAY).chest.planned).toBe(12)
  })

  it('on Monday starts a fresh week: last week\'s workouts are not counted', () => {
    const NEXT_MONDAY = NOW + 5 * DAY
    const S = { ...monWedFri(), workouts: [
      workoutAt(LIFT.id, 0, Array.from({ length: 6 }, () => doneSet(60, 8))),
      { ...workoutAt(LIFT.id, -4, Array.from({ length: 6 }, () => doneSet(60, 8))), date: '2026-07-05' },
    ] }
    expect(volume(S, NEXT_MONDAY).chest).toMatchObject({ done: 0, projected: 12, verdict: 'in' })
  })
})

describe('weekly volume bar scale', () => {
  const scaleOf = S => selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.scale

  it('scales to the highest range top when nothing is trained', () => {
    expect(scaleOf({ workouts: [] })).toBe(20)
  })

  it('scales to the most sets any muscle has done, once that passes every range', () => {
    const S = { workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 27 }, () => doneSet(60, 8)))] }
    expect(scaleOf(S)).toBe(27)
  })

  it('scales to done plus planned sets when the plan runs past every range', () => {
    const push = { id: 'push', name: 'Push', ex: [{ id: LIFT.id, sets: 8 }] }
    const S = { routines: [push], week: [null, 'push', null, 'push', null, 'push', null],
      workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 6 }, () => doneSet(60, 8)))] }
    expect(scaleOf(S)).toBe(22)
  })
})

describe('training styles and range edits', () => {
  const ranges = S => Object.fromEntries(Object.entries(selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles)
    .map(([slug, m]) => [slug, m.range]))

  it('Low volume builds the ranges around the research minimum', () => {
    const r = ranges({ workouts: [], trainingStyle: 'low' })
    expect(r).toMatchObject({
      chest: [4, 10], lats: [4, 10], 'upper-back': [3, 8], 'front-delts': [0, 6], 'side-delts': [4, 10],
      'rear-delts': [3, 8], biceps: [3, 8], triceps: [3, 8], quadriceps: [4, 10], hamstring: [3, 8],
      gluteal: [2, 8], calves: [4, 8], abs: [3, 8], trapezius: null,
    })
  })

  it('High volume stretches every range', () => {
    const r = ranges({ workouts: [], trainingStyle: 'high' })
    expect(r).toMatchObject({
      chest: [14, 26], lats: [14, 26], 'upper-back': [10, 22], 'front-delts': [0, 16], 'side-delts': [12, 26],
      'rear-delts': [10, 22], biceps: [12, 22], triceps: [10, 20], quadriceps: [12, 22], hamstring: [10, 20],
      gluteal: [8, 20], calves: [12, 20], abs: [10, 20], trapezius: null,
    })
  })

  it('Standard is the style when none is set, or the stored one is unknown', () => {
    expect(ranges({ workouts: [], trainingStyle: 'standard' }).chest).toEqual([10, 20])
    expect(ranges({ workouts: [], trainingStyle: 'extreme' }).chest).toEqual([10, 20])
  })

  it('a lighter style reads the same sets as in range', () => {
    const S = { workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 6 }, () => doneSet(60, 8)))] }
    expect(selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles.chest.verdict).toBe('below')
    expect(selectStatsOverview({ ...S, trainingStyle: 'low' }, { now: NOW, catalogue }).weeklyVolume.muscles.chest.verdict).toBe('in')
  })

  it('an edited range applies on top of the style and is marked as edited', () => {
    const S = { workouts: [workoutAt(LIFT.id, 1, Array.from({ length: 6 }, () => doneSet(60, 8)))], trainingStyle: 'high' }
    setVolumeRange(S, 'chest', [4, 8])
    const { chest, lats } = selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles
    expect(chest).toMatchObject({ done: 6, range: [4, 8], verdict: 'in', edited: true })
    expect(lats).toMatchObject({ range: [14, 26], edited: false })
  })

  it('an edit equal to the style range is not an edit', () => {
    const S = { workouts: [] }
    setVolumeRange(S, 'chest', [8, 12])
    setVolumeRange(S, 'chest', [10, 20])
    expect(selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles.chest).toMatchObject({ range: [10, 20], edited: false })
  })

  it('ignores stored edits that are not whole numbers from 0 to 40 with the low end at most the high end', () => {
    const S = { workouts: [], volumeRanges: {
      chest: [12, 8], lats: [-1, 10], 'upper-back': [5, 41], biceps: [2.5, 9], triceps: '4-8',
      quadriceps: [4], trapezius: [2, 6], calves: [0, 40],
    } }
    const m = selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles
    for (const slug of ['chest', 'lats', 'upper-back', 'biceps', 'triceps', 'quadriceps']) expect(m[slug].edited).toBe(false)
    expect(m.trapezius).toMatchObject({ range: null, verdict: null, edited: false })
    expect(m.calves).toMatchObject({ range: [0, 40], edited: true })
  })

  it('switching style clears every edit', () => {
    const S = { workouts: [] }
    setVolumeRange(S, 'chest', [4, 8])
    setVolumeRange(S, 'biceps', [2, 6])
    switchTrainingStyle(S, 'low')
    const m = selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles
    expect(m.chest).toMatchObject({ range: [4, 10], edited: false })
    expect(m.biceps).toMatchObject({ range: [3, 8], edited: false })
  })

  it('going back to the style\'s ranges keeps the style and clears the edits', () => {
    const S = { workouts: [], trainingStyle: 'high' }
    setVolumeRange(S, 'chest', [4, 8])
    clearVolumeRanges(S)
    expect(selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles.chest).toMatchObject({ range: [14, 26], edited: false })
  })
})

describe('a Set stamped in another unit from its Entry', () => {
  it('reads the row from its own stamp in the exercise points', () => {
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 2, [doneSet(100, 5, { unit: 'lb' })], { unit: 'kg' })] }
    S.workouts[0].entries[0].unit = 'kg'
    const [point] = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue }).points
    expect(point.sets[0].weight).toBe(45.4)
  })
})

describe('an exercise with two Entries in one Workout', () => {
  const entryOf = (sets, mode = 'reps') => ({ id: LIFT.id, target: { mode, sets: sets.length }, sets })
  const logOf = (...entries) => ({ unit: 'kg', workouts: [{ id: 'w', date: isoOfTs(NOW - DAY), start: NOW - DAY, entries }] })
  const statsOf = S => selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
  const pickerOf = S => selectStatsOverview(S, { now: NOW, catalogue }).exerciseIndex[0]
  const heavy = () => entryOf([doneSet(100, 5, { rir: 1 })])
  const light = () => entryOf([doneSet(60, 10, { rir: 3 })])

  it.each([
    ['heavy first', [heavy(), light()], [100, 60]],
    ['light first', [light(), heavy()], [60, 100]],
  ])('reads one point across both, %s', (_, entries, loads) => {
    const S = logOf(...entries)
    const st = statsOf(S)
    expect(st.points.map(p => p.y)).toEqual([100])
    expect(st.best).toBe(100)
    expect(pickerOf(S).current).toBe(100)
    expect(st.recent.map(p => p.sets.map(s => s.weight))).toEqual([loads])
    expect(st.effort.avg).toBe(2)
    expect(st.effort.ratedCount).toBe(1)
  })

  it('marks a Record made by a Set of the second Entry', () => {
    const S = logOf(light(), heavy())
    S.workouts.unshift(workoutAt(LIFT.id, 5, [doneSet(80, 5)]))
    expect(statsOf(S).recent[0].record).toBe(1)
  })

  it('keeps each Set with its own Entry\'s Target', () => {
    const first = heavy()
    const second = light()
    expect(statsOf(logOf(first, second)).recent[0].targets).toEqual([first.target, second.target])
  })

  it.each([
    ['time', 'sec', 's'],
    ['cardio', 'speed', 'km/h'],
  ])('takes the greatest %s result across both', (mode, field, unit) => {
    const of = n => entryOf([{ done: true, [field]: n }], mode)
    const S = logOf(of(12), of(9))
    expect(statsOf(S).points.map(p => p.y)).toEqual([12])
    expect(pickerOf(S)).toMatchObject({ current: 12, mode, unit })
  })

  it('leaves an Entry of another Mode off the chart and the picker, the last Entry setting the Mode', () => {
    const S = logOf(heavy(), entryOf([{ done: true, sec: 45 }], 'time'))
    const st = statsOf(S)
    expect(st.mode).toBe('time')
    expect(st.points.map(p => p.y)).toEqual([45])
    expect(st.recent[0].sets).toEqual([{ done: true, sec: 45 }])
    expect(pickerOf(S)).toMatchObject({ current: 45, mode: 'time' })
  })
})

describe('the Stats counts read the Week reading', () => {
  const MID_MONTH = new Date(2026, 6, 15, 12).getTime()
  const at = (date, sets, id = 'w-' + date + '-' + sets.length) => ({
    id, date, start: 1, end: 2, name: 'Push',
    entries: [{ id: LIFT.id, sets }],
  })

  it('counts Active days as distinct Trained days, not Workouts', () => {
    const S = profile()
    S.workouts = [
      at('2026-07-10', [doneSet(60, 5)], 'w-a'),
      at('2026-07-10', [doneSet(62, 5)], 'w-b'),
      at('2026-07-11', [doneSet(60, 5)], 'w-c'),
    ]
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.total).toBe(3)
    expect(overview.counts.month).toBe(2)
  })

  it('a warm-up-only day is not an Active day', () => {
    const S = profile()
    S.workouts = [at('2026-07-10', [doneSet(20, 10, { phase: 'warmup' })])]
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.month).toBe(0)
  })

  it('counts Weeks trained by the counted-week rule: a warm-up-only week does not count', () => {
    const S = profile()
    S.workouts = [
      at('2026-06-16', [doneSet(60, 5)]),
      at('2026-06-30', [doneSet(60, 5)]),
      at('2026-07-07', [doneSet(20, 10, { phase: 'warmup' })]),
      at('2026-07-14', [doneSet(60, 5)]),
    ]
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.weeks12).toBe(3)
    expect(overview.counts.streak.current).toBe(1)
  })

  it('counts at most the last 12 weeks', () => {
    const S = profile()
    const mondays = [
      '2026-07-13', '2026-07-06', '2026-06-29', '2026-06-22', '2026-06-15', '2026-06-08', '2026-06-01',
      '2026-05-25', '2026-05-18', '2026-05-11', '2026-05-04', '2026-04-27', '2026-04-20', '2026-04-13',
    ]
    S.workouts = mondays.map(monday => {
      const d = parseDay(monday)
      d.setDate(d.getDate() + 1)
      return at(isoOf(d), [doneSet(60, 5)])
    })
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.streak.current).toBe(14)
    expect(overview.counts.weeks12).toBe(12)
  })

  it('reads the last 12 weeks by calendar, not the last 12 counted marks', () => {
    const S = profile()
    const mondays = [
      '2026-04-13', '2026-04-20', '2026-04-27', '2026-05-04', '2026-05-11', '2026-05-18', '2026-05-25',
      '2026-06-01', '2026-06-08', '2026-06-15', '2026-06-22', '2026-06-29', '2026-07-06', '2026-07-13',
    ]
    S.workouts = mondays
      .filter(monday => monday !== '2026-04-27')
      .map(monday => {
        const d = parseDay(monday)
        d.setDate(d.getDate() + 1)
        return at(isoOf(d), [doneSet(60, 5)])
      })
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.weeks12).toBe(11)
  })

  it('a warm-up-only current week leaves the streak uncounted', () => {
    const S = profile()
    S.workouts = [at('2026-07-14', [doneSet(20, 10, { phase: 'warmup' })])]
    const overview = selectStatsOverview(S, { now: MID_MONTH, catalogue })
    expect(overview.counts.weeks12).toBe(0)
    expect(overview.counts.streak.current).toBe(0)
  })
})

describe('sparse and malformed Profiles', () => {
  it('reads a missing Profile, or one without its lists, as empty history', () => {
    for (const S of [null, undefined, {}]) {
      expect(Object.values(selectStatsOverview(S, { now: NOW }).fatigue.values).every(v => v === 0)).toBe(true)
      const over = selectStatsOverview(S, { now: NOW, catalogue })
      expect(over.counts.total).toBe(0)
      expect(over.bodyweight).toMatchObject({ points: [], latest: null, delta30: null, goal: null })
      expect(over.weeklyVolume.muscles.chest.done).toBe(0)
      expect(over.exerciseIndex).toEqual([])
      const st = selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })
      expect(st.points).toEqual([])
      expect(st.name).toBe('Bench')
    }
  })

  it('fails with the clock message when the options are missing', () => {
    expect(() => selectExerciseStats(profile(), LIFT.id, null)).toThrow(/selectExerciseStats: now is required/)
    expect(() => selectStatsOverview(profile(), { now: Infinity })).toThrow(/selectStatsOverview: now is required/)
  })

  it('reads a Workout without entries, and an Active workout without a Profile list, as empty', () => {
    const S = {
      routines: [null, { id: 'push', name: 'Push', ex: [{ id: LIFT.id, sets: 4 }] }],
      week: [null, 'push', null, null, null, null, null],
      workouts: [{ id: 'bare', date: isoOfTs(NOW - DAY), start: NOW - DAY }],
    }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.counts.total).toBe(1)
    expect(over.exerciseIndex).toEqual([])
    expect(selectExerciseStats(S, LIFT.id, { now: NOW, catalogue }).points).toEqual([])
    expect(selectStatsOverview(S, { now: NOW }).fatigue.values.chest).toBe(0)
    const noList = { active: { start: NOW - 1800e3, entries: [{ id: LIFT.id, sets: [doneSet(60, 8)] }] } }
    expect(selectStatsOverview(noList, { now: NOW, catalogue }).weeklyVolume.muscles.chest.done).toBe(1)
  })

  it('keeps every other Workout when an Entry is null or not an object', () => {
    const S = { unit: 'kg', customEx: [LIFT], workouts: [{ id: 'w', date: isoOfTs(NOW), start: NOW, entries: [null, 7, { id: LIFT.id, sets: [doneSet(60, 8)] }] }] }
    S.workouts[0].date = isoOfTs(NOW - DAY)
    S.workouts[0].start = NOW - DAY
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.exerciseIndex.map(e => e.id)).toEqual([LIFT.id])
    expect(selectStatsOverview(S, { now: NOW }).fatigue.values.chest).toBeGreaterThan(0)
  })
})

describe('muscles read from the logged snapshot', () => {
  const loggedAs = (entry, extra = []) => ({ unit: 'kg', workouts: [
    ...extra,
    { id: 'w', date: isoOfTs(NOW - DAY), start: NOW - DAY, entries: [{ id: 'gone', sets: [doneSet(60, 8)], ...entry }] },
  ] })
  const load = S => selectStatsOverview(S, { now: NOW, catalogue }).muscles.load

  it('prefers the Entry exercise snapshot, then muscleSnapshot, then the Entry itself', () => {
    const both = load(loggedAs({ exercise: { name: 'A', muscleWeights: { quadriceps: 1 } }, muscleSnapshot: { muscleWeights: { lats: 1 } } }))
    expect([both.quadriceps, both.lats, both.chest]).toEqual([1, 0, 0])
    const snap = load(loggedAs({ muscleSnapshot: { name: 'B', muscleWeights: { lats: 1 } } }))
    expect([snap.lats, snap.chest]).toEqual([1, 0])
    const own = load(loggedAs({ name: 'C', muscleWeights: { chest: 1 } }))
    expect(own.chest).toBe(1)
  })

  it('names a deleted exercise by its snapshot, else by the Entry', () => {
    const named = selectExerciseStats(loggedAs({ name: 'Entry name', exercise: { name: 'Snapshot name', muscleWeights: { chest: 1 } } }), 'gone', { now: NOW, catalogue })
    expect(named.name).toBe('Snapshot name')
    const fromEntry = selectExerciseStats(loggedAs({ name: 'Entry name', muscleSnapshot: { muscleWeights: { chest: 1 } } }), 'gone', { now: NOW, catalogue })
    expect(fromEntry.name).toBe('Entry name')
  })

  it('ignores muscle weights that are empty, a list or a string and falls back to the catalogue', () => {
    for (const muscleWeights of [{}, ['quadriceps'], 'quadriceps', null]) {
      const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8)])] }
      S.workouts[0].entries[0].muscleWeights = muscleWeights
      const l = load(S)
      expect([l.chest, l.quadriceps]).toEqual([1, 0])
    }
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8)])] }
    S.workouts[0].entries[0].exercise = ['quadriceps']
    expect(load(S).chest).toBe(1)
  })

  it('reads every Entry of an exercise by the first logged snapshot', () => {
    const first = { id: 'w1', date: isoOfTs(NOW - 2 * DAY), start: NOW - 2 * DAY, entries: [{ id: 'gone', exercise: { name: 'X', muscleWeights: { quadriceps: 1 } }, sets: [doneSet(60, 8)] }] }
    const l = load(loggedAs({ exercise: { name: 'X', muscleWeights: { chest: 1 } } }, [first]))
    expect([l.quadriceps, l.chest]).toEqual([2, 0])
  })

  it('names nothing from an Entry without a name, and falls back to the catalogue exercise', () => {
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8)])] }
    S.workouts[0].entries[0].muscleWeights = { quadriceps: 1 }
    expect(selectStatsOverview(S, { now: NOW, catalogue }).exerciseIndex[0].name).toBe('Bench')
    expect(selectExerciseStats({ workouts: [] }, 'nobody', { now: NOW, catalogue })).toBe(null)
  })
})

describe('overview windows and body weight', () => {
  it('leaves out a Workout exactly at the edge of the window', () => {
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 30, [doneSet(60, 8)]), workoutAt(LIFT.id, 29, [doneSet(60, 8)])] }
    expect(selectStatsOverview(S, { now: NOW, catalogue }).muscles.count).toBe(1)
  })

  it('takes a body weight override only when it is a positive finite number', () => {
    const S = { unit: 'kg', bodyweight: [{ date: isoOfTs(NOW - DAY), weight: 80 }], workouts: [] }
    const kg = bodyweightKg => selectStatsOverview(S, { now: NOW, catalogue, bodyweightKg }).bodyweightKg
    expect(kg(undefined)).toBe(80)
    expect(kg(null)).toBe(80)
    expect(kg(0)).toBe(null)
    expect(kg(-5)).toBe(null)
    expect(kg(Infinity)).toBe(null)
    expect(kg('abc')).toBe(null)
    expect(kg('90')).toBe(90)
    expect(kg(0.5)).toBe(0.5)
  })

  it('charts only valid weigh-ins in date order, without reordering the Profile', () => {
    const S = { unit: 'kg', bodyweight: [
      { date: isoOfTs(NOW - DAY), weight: 78 },
      { date: isoOfTs(NOW - 2 * DAY), weight: 0 },
      { date: isoOfTs(NOW - 3 * DAY), weight: -4 },
      { date: isoOfTs(NOW - 4 * DAY), weight: 'x' },
      { date: isoOfTs(NOW - 20 * DAY), weight: 82 },
      { date: 'not a date', weight: 90 },
    ], workouts: [] }
    const before = S.bodyweight.map(b => b.date)
    const bw = selectStatsOverview(S, { now: NOW, catalogue }).bodyweight
    expect(bw.points.map(p => p.y)).toEqual([82, 78])
    expect(bw.latest.weight).toBe(78)
    expect(bw.delta30).toBe(-4)
    expect(S.bodyweight.map(b => b.date)).toEqual(before)
  })

  it('has no 30-day change from a single recent weigh-in or none', () => {
    const one = { bodyweight: [{ date: isoOfTs(NOW - DAY), weight: 78 }, { date: isoOfTs(NOW - 60 * DAY), weight: 90 }] }
    expect(selectStatsOverview(one, { now: NOW, catalogue }).bodyweight.delta30).toBe(null)
    const none = { bodyweight: [{ date: isoOfTs(NOW - 60 * DAY), weight: 90 }] }
    expect(selectStatsOverview(none, { now: NOW, catalogue }).bodyweight.delta30).toBe(null)
  })

  it('reads a goal only when it is a positive number', () => {
    const goal = targetW => selectStatsOverview({ targetW, workouts: [] }, { now: NOW, catalogue }).bodyweight.goal
    expect([goal(70), goal(0), goal(-1), goal(NaN), goal(Infinity), goal(null), goal(undefined)]).toEqual([70, null, null, null, null, null, null])
  })

  it('lists the six newest Workouts, newest first, and the five most worked muscles', () => {
    const S = { unit: 'kg', workouts: Array.from({ length: 8 }, (_, i) => workoutAt(LIFT.id, 8 - i, [doneSet(60, 8)])) }
    const over = selectStatsOverview(S, { now: NOW, catalogue })
    expect(over.workouts.recent.map(w => w.id)).toEqual([1, 2, 3, 4, 5, 6].map(a => `w-lift-${a}`))
    const many = { unit: 'kg', workouts: [{ id: 'w', date: isoOfTs(NOW - DAY), start: NOW - DAY, entries: [{
      id: 'wide', name: 'Wide', muscleWeights: { chest: 1, lats: 0.9, biceps: 0.8, triceps: 0.7, abs: 0.6, calves: 0.5, quadriceps: 0.4 }, sets: [doneSet(60, 8)],
    }] }] }
    const muscles = selectStatsOverview(many, { now: NOW, catalogue }).muscles
    expect(muscles.worked.length).toBe(7)
    expect(muscles.top).toEqual(['chest', 'lats', 'biceps', 'triceps', 'abs'])
  })

  it('turns the effort display on unless the Profile opts out', () => {
    expect(selectStatsOverview({ effort: 'none', workouts: [] }, { now: NOW, catalogue }).effortEnabled).toBe(false)
    expect(selectStatsOverview({ effort: 'rir', workouts: [] }, { now: NOW, catalogue }).effortEnabled).toBe(true)
  })

  it('reads the muscle map as rated only when a counted set carries an effort rating', () => {
    const plain = { workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8)])] }
    expect(selectStatsOverview(plain, { now: NOW, catalogue }).muscles.rated).toBe(false)
    const rated = { workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8, { rir: 2 })])] }
    expect(selectStatsOverview(rated, { now: NOW, catalogue }).muscles.rated).toBe(true)
  })

  it('shapes the weekly effort rows and marks the hard-set boundary in the histogram', () => {
    const S = { effort: 'rir', workouts: [workoutAt(LIFT.id, 2, [doneSet(60, 8, { rir: 3 }), doneSet(60, 8, { rir: 4 })])] }
    const { effort } = selectStatsOverview(S, { now: NOW, catalogue })
    expect(effort.weeks.length).toBeGreaterThan(0)
    for (const week of effort.weeks) expect(Object.keys(week).sort()).toEqual(['n', 'rir', 'sets', 't', 'y'])
    expect(effort.histogram[3].hard).toBe(true)
    expect(effort.histogram[4].hard).toBe(false)
  })

  it('lists as detrained only the muscles whose strength is under the bodyweight line', () => {
    const S = { unit: 'kg', bodyweight: [{ date: isoOfTs(NOW - DAY), weight: 60 }], workouts: [
      workoutAt(LIFT.id, 1, [doneSet(200, 5)]),
      workoutAt('squat', 1, [doneSet(10, 5)]),
    ] }
    const cat = catalogueOf([LIFT, { id: 'squat', name: 'Squat', bodyPart: 'upper legs', tg: 'quads', sm: [], muscleWeights: { quadriceps: 1 } }])
    const { strength } = selectStatsOverview(S, { now: NOW, catalogue: cat })
    expect(strength.values.chest).toBeGreaterThanOrEqual(1)
    expect(strength.order).toContain('chest')
    expect(strength.detrained).not.toContain('chest')
    expect(strength.detrained).not.toContain('quadriceps')
    expect(strength.detrained).toContain('trapezius')
  })
})

describe('exercise stats effort and records', () => {
  const sessions = rirs => ({ unit: 'kg', effort: 'rir', workouts: rirs.map((rir, i) =>
    workoutAt(LIFT.id, rirs.length - i, [doneSet(60, 8, rir == null ? {} : { rir })])) })
  const stats = S => selectExerciseStats(S, LIFT.id, { now: NOW, catalogue })

  it('shows an effort curve only from the third rated session', () => {
    expect(stats(sessions([null, null])).hasEffort).toBe(false)
    expect(stats(sessions([null, null])).effort).toBe(null)
    expect(stats(sessions([2, null])).hasEffort).toBe(true)
    expect(stats(sessions([2, 3])).effort).toMatchObject({ ratedCount: 2, hasCurve: false })
    expect(stats(sessions([2, 3, 1])).effort).toMatchObject({ ratedCount: 3, hasCurve: true })
    expect(stats(sessions([2, 3, 1, 0])).effort.hasCurve).toBe(true)
  })

  it('plots effort only for rated sessions and reads each dot from the RIR', () => {
    const st = stats(sessions([null, 0, 2, 6]))
    expect(st.effort.points.map(p => p.y)).toEqual([0, 2, 6])
    expect(st.points.map(p => p.m)).toEqual([null, 1, 0.5, 0])
  })

  it('keeps the last five sessions, newest first', () => {
    const st = stats(sessions([null, null, null, null, null, null, null]))
    expect(st.recent.map(p => p.t)).toEqual(st.points.slice(-5).map(p => p.t).reverse())
    expect(st.recent.length).toBe(5)
    expect(st.recent[0].t).toBeGreaterThan(st.recent[4].t)
  })

  it('marks the first Set of a Workout as its Record at index 0', () => {
    const st = stats({ unit: 'kg', workouts: [workoutAt(LIFT.id, 5, [doneSet(80, 5)]), workoutAt(LIFT.id, 1, [doneSet(100, 5), doneSet(90, 5)])] })
    expect(st.recent[0].record).toBe(0)
  })

  it('has no estimated 1RM for cardio and timed work', () => {
    const S = { workouts: [workoutAt(CARDIO.id, 1, [{ done: true, min: 20, speed: 9, weight: 50, r: 5 }])] }
    const st = selectExerciseStats(S, CARDIO.id, { now: NOW, catalogue })
    expect(st.mode).toBe('cardio')
    expect(st.e1rmBest).toBe(null)
  })
})

describe('mode resolution across entries', () => {
  const timedEntry = { id: LIFT.id, target: { mode: 'time' }, sets: [{ done: true, sec: 60, weight: 10 }] }
  const mixedUndone = {
    id: LIFT.id,
    sets: [{ done: false, weight: 60, r: 8 }, { done: false, sec: 30, weight: 10 }],
  }
  const mixedDone = {
    id: LIFT.id,
    sets: [{ done: true, weight: 80, r: 5 }, { done: true, sec: 30, weight: 10 }],
  }
  const logWith = (...entries) => ({
    unit: 'kg',
    workouts: [{ id: 'w', date: isoOfTs(NOW - DAY), start: NOW - DAY, entries }],
  })

  it('falls back to an earlier entry\'s Mode when the latest entry has none', () => {
    const st = selectExerciseStats(logWith(timedEntry, mixedUndone), LIFT.id, { now: NOW, catalogue })
    expect(st.mode).toBe('time')
  })

  it('falls back to the planned Mode when no entry carries one', () => {
    const st = selectExerciseStats(logWith(mixedUndone), LIFT.id, { now: NOW, catalogue })
    expect(st.mode).toBe('reps')
    expect(st.points).toEqual([])
  })

  it('reads a mixed done entry as reps and charts only its reps rows', () => {
    const st = selectExerciseStats(logWith(timedEntry, mixedDone), LIFT.id, { now: NOW, catalogue })
    expect(st.mode).toBe('reps')
    expect(st.points.map(p => p.y)).toEqual([80])
  })
})

describe('window rated flags read only counted sets', () => {
  it('is not rated by an unchecked or warm-up rating', () => {
    const unchecked = { workouts: [workoutAt(LIFT.id, 1, [{ done: false, weight: 60, r: 8, rir: 0 }])] }
    expect(selectStatsOverview(unchecked, { now: NOW, catalogue }).muscles.rated).toBe(false)
    const warmOnly = { workouts: [workoutAt(LIFT.id, 1, [{ done: true, phase: 'warmup', weight: 60, r: 8, rir: 0 }])] }
    const over = selectStatsOverview(warmOnly, { now: NOW, catalogue, hardOnly: true })
    expect(over.muscles.rated).toBe(false)
    expect(over.muscles.hardActive).toBe(false)
  })
})

describe('logged snapshot edges', () => {
  it('ignores muscle weights carried on an array snapshot and falls back to the catalogue', () => {
    const snapshot = ['quadriceps']
    snapshot.muscleWeights = { quadriceps: 1 }
    const S = { unit: 'kg', workouts: [workoutAt(LIFT.id, 1, [doneSet(60, 8)])] }
    S.workouts[0].entries[0].exercise = snapshot
    const load = selectStatsOverview(S, { now: NOW, catalogue }).muscles.load
    expect([load.chest, load.quadriceps]).toEqual([1, 0])
  })

  it('names a deleted exercise from its snapshot in the muscle drilldown', () => {
    const workout = workoutAt('gone', 1, [doneSet(60, 8)])
    workout.entries[0].exercise = { name: 'Old bench', muscleWeights: { chest: 1 } }
    const over = selectStatsOverview({ workouts: [workout] }, { now: NOW, catalogue })
    expect(over.exercisesFor('chest')[0].name).toBe('Old bench')
  })

  it('counts an Active workout by its date ahead of a stale start from another week', () => {
    const S = {
      workouts: [],
      active: {
        date: isoOfTs(NOW - DAY),
        start: NOW - 40 * DAY,
        entries: [{ id: LIFT.id, sets: [doneSet(60, 8), doneSet(60, 8)] }],
      },
    }
    expect(selectStatsOverview(S, { now: NOW, catalogue }).weeklyVolume.muscles.chest.done).toBe(2)
  })
})
