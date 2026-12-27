import { describe, it, expect } from 'vitest'
import { best, best1RM, e1rmByWorkout, e1rmRecords, e1rmSeries, loadRecords, metric, tonnage, lastExerciseWorkout, latestWorkSetAt, lastWorkoutInRoutine } from './training-log.ts'
import { isoOf } from './dates.ts'

const lift = (sets, extra = {}) => ({ id: 'bench', sets, ...extra })
const day = (d, entries, unit) => ({ date: d, entries, ...(unit ? { unit } : {}) })
const work = (w, r = 5) => ({ weight: w, r, done: true })

describe('Training log: Best', () => {
  it('reads a kg/lb mixed history in the Profile unit, whichever unit it is', () => {
    const workouts = [
      day('2026-11-01', [lift([work(100)])], 'kg'),
      day('2026-11-08', [lift([work(200)])], 'lb'),
    ]
    expect(best({ unit: 'kg', workouts }, 'bench')).toBe(100)
    expect(best({ unit: 'lb', workouts }, 'bench')).toBe(220.5)
  })

  it('honours a unit stamped on the Set or Entry over the Workout', () => {
    const workouts = [day('2026-11-01', [lift([{ ...work(200), unit: 'lb' }])], 'kg')]
    expect(best({ unit: 'kg', workouts }, 'bench')).toBe(90.7)
  })

  it('falls back to 0 for an exercise with no performed Work set', () => {
    expect(best({ unit: 'kg', workouts: [] }, 'bench')).toBe(0)
    expect(best({ unit: 'kg', workouts: [day('2026-11-01', [lift([work(50)])])] }, 'squat')).toBe(0)
  })

  it('drops the typo Workout from Best when it is deleted', () => {
    const typo = day('2026-11-08', [lift([work(250)])])
    const real = day('2026-11-01', [lift([work(100)])])
    expect(best({ unit: 'kg', workouts: [real, typo] }, 'bench')).toBe(250)
    expect(best({ unit: 'kg', workouts: [real] }, 'bench')).toBe(100)
  })

  it('ignores warm-up and unperformed Sets, and a legacy top weight beside a warm-up', () => {
    const S = { unit: 'kg', workouts: [day('2026-11-01', [lift([
      { phase: 'warmup', done: true, weight: 120 },
      { phase: 'warmup', done: true, weight: 130 },
      { phase: 'work', done: true, weight: 80 },
      { phase: 'work', done: false, weight: 100 },
    ], { topW: 120 })])] }
    expect(best(S, 'bench')).toBe(80)
    expect(best({ unit: 'kg', workouts: [day('2026-11-01', [lift([{ phase: 'warmup', done: true, weight: 120 }])])] }, 'bench')).toBe(0)
  })

  it('counts the legacy top weight of a Workout saved before ADR 0020, in its own unit', () => {
    const workouts = [day('2026-10-01', [lift([work(80)], { topW: 220, unit: 'lb', target: { mode: 'reps' } })])]
    expect(best({ unit: 'kg', workouts }, 'bench')).toBe(99.8)
    expect(best({ unit: 'kg', workouts: [day('2026-10-01', [lift([work(80)], { topW: 70 })])] }, 'bench')).toBe(80)
  })

  it('reads the same legacy top weight in either unit when it is above the performed Sets', () => {
    const workouts = [day('2026-10-01', [lift([work(95)], { topW: 100 })], 'kg')]
    expect(best({ unit: 'kg', workouts }, 'bench')).toBe(100)
    expect(best({ unit: 'lb', workouts }, 'bench')).toBe(220.5)
  })

  it('keeps the Best of a deleted custom exercise from the Workouts that used it', () => {
    const S = { unit: 'kg', customEx: [], workouts: [day('2026-11-01', [{ id: 'c_gone', sets: [work(60)] }])] }
    expect(best(S, 'c_gone')).toBe(60)
  })

  it('never reads the remembered heaviest-weight cache', () => {
    const S = { unit: 'kg', exWeights: { bench: { weight: 250, unit: 'kg' } }, workouts: [day('2026-11-01', [lift([work(100)])])] }
    expect(best(S, 'bench')).toBe(100)
  })

  it('sees a new Workouts array, not a stale answer', () => {
    const S = { unit: 'kg', workouts: [day('2026-11-01', [lift([work(100)])])] }
    expect(best(S, 'bench')).toBe(100)
    S.workouts = [...S.workouts, day('2026-11-08', [lift([work(110)])])]
    expect(best(S, 'bench')).toBe(110)
  })
})

describe('Training log: chart metric', () => {
  const score = (entry, unit = 'kg', workoutUnit) => {
    const workout = day('2026-11-01', [entry], workoutUnit)
    return metric({ unit }, workout, entry)
  }

  it('scores a reps Entry as the heaviest performed reps Work set, in the Profile unit', () => {
    const entry = lift([work(80), work(100.06), { weight: 120, r: 3, done: false }])
    expect(score(entry)).toBe(100.06)
    expect(score(lift([{ ...work(200), unit: 'lb' }]))).toBe(90.7)
    expect(score(lift([{ ...work(200), unit: 'lb' }]), 'lb')).toBe(200)
  })

  it('leaves the stored Set unchanged when the Profile unit changes', () => {
    const set = { ...work(200), unit: 'lb' }
    const entry = lift([set])
    expect(score(entry, 'kg')).toBe(90.7)
    expect(score(entry, 'lb')).toBe(200)
    expect(set).toEqual({ weight: 200, r: 5, done: true, unit: 'lb' })
  })

  it('leaves warm-ups and unchecked Sets out of a reps score', () => {
    const entry = lift([
      { phase: 'warmup', weight: 140, r: 5, done: true },
      { phase: 'warmup', weight: 130, r: 5, done: true },
      { weight: 120, r: 5, done: false },
      work(80),
      work(100),
    ])
    expect(score(entry)).toBe(100)
  })

  it('scores a hold as seconds and ignores a heavier bar and a legacy top weight', () => {
    const entry = {
      id: 'hold', target: { mode: 'time' }, topW: 200, sets: [
        { phase: 'warmup', sec: 30, weight: 30, done: true },
        { phase: 'work', sec: 60, weight: 20, done: true },
        { phase: 'work', sec: 75, weight: 25, done: true },
        { phase: 'work', sec: 90, weight: 40, done: false },
      ],
    }
    expect(score(entry)).toBe(75)
  })

  it('scores cardio as the greatest performed speed', () => {
    const entry = {
      id: 'run', target: { mode: 'cardio' }, sets: [
        { phase: 'warmup', min: 5, speed: 20, done: true },
        { min: 10, speed: 8, done: true },
        { min: 20, speed: 12.04, done: true },
        { min: 5, speed: 15, done: false },
      ],
    }
    expect(score(entry)).toBe(12)
  })

  it('lets a legacy top weight raise a plain reps Entry when it is heavier', () => {
    const entry = lift([work(80)], { topW: 220, unit: 'lb', target: { mode: 'reps' } })
    const set = { ...work(80), unit: 'kg' }
    const mixed = lift([set], { topW: 220, unit: 'lb', target: { mode: 'reps' } })
    expect(score(entry, 'kg', 'lb')).toBe(99.8)
    expect(score(mixed)).toBe(99.8)
    expect(score(lift([work(80)], { topW: 70, target: { mode: 'reps' } }))).toBe(80)
  })

  it('keeps a legacy top weight off a reps Entry that has a warm-up or a non-reps Work set', () => {
    const warmed = lift([
      { phase: 'warmup', weight: 40, r: 5, done: true },
      work(80),
    ], { topW: 200, target: { mode: 'reps' } })
    const mixed = lift([
      work(40, 8),
      { sec: 30, weight: 90, done: true },
    ], { topW: 200 })
    const held = lift([work(40, 8), { sec: 30, weight: 90, done: true }])
    expect(score(warmed)).toBe(80)
    expect(score(mixed)).toBe(40)
    expect(score(held)).toBe(40)
    expect(best({ unit: 'kg', workouts: [day('2026-11-01', [held])] }, 'bench')).toBe(90)
  })

  it('is 0 when the Entry performed nothing in its Mode, including a top weight with no Set', () => {
    expect(score(lift([{ weight: 100, r: 5, done: false }], { topW: 120, target: { mode: 'reps' } }))).toBe(0)
    expect(score(lift([{ phase: 'warmup', weight: 100, r: 5, done: true }], { topW: 120 }))).toBe(0)
    expect(score(lift([], { topW: 120, target: { mode: 'reps' } }))).toBe(0)
    expect(score({ id: 'hold', target: { mode: 'time' }, sets: [{ sec: 90, done: false }] })).toBe(0)
    expect(metric({ unit: 'kg' }, day('2026-11-01', []), null)).toBe(0)
  })
})

const seriesLog = {
  unit: 'kg',
  workouts: [
    { date: '2026-01-01', start: 1, entries: [{ id: 'bench', sets: [{ weight: 80, r: 5, done: true }] }] },
    { date: '2026-01-08', start: 2, entries: [{ id: 'squat', sets: [{ weight: 100, r: 5, done: true }] }] },
    { date: '2026-01-15', start: 3, entries: [{ id: 'bench', sets: [{ weight: 90, r: 5, done: true }, { weight: 90, r: 3, done: false }] }] },
    { date: '2026-01-22', start: 4, entries: [{ id: 'bench', sets: [{ weight: 85, r: 5, done: true }] }] },
    { date: '2026-01-29', start: 5, entries: [{ id: 'run', sets: [{ min: 30, speed: 10, done: true }] }] },
  ],
}

describe('Training log: Estimated 1RM series', () => {
  it('yields one point per Workout that produced an estimate, in Workout order', () => {
    const pts = e1rmSeries(seriesLog, 'bench')
    expect(pts).toEqual([
      { t: 1, date: '2026-01-01', y: 93.3, weight: 80, r: 5 },
      { t: 3, date: '2026-01-15', y: 105, weight: 90, r: 5 },
      { t: 4, date: '2026-01-22', y: 99.2, weight: 85, r: 5 },
    ])
    const later = { date: '2026-01-08', start: 2, entries: [lift([work(90)])] }
    const earlier = { date: '2026-01-01', start: 1, entries: [lift([work(80)])] }
    expect(e1rmSeries({ unit: 'kg', workouts: [later, earlier] }, 'bench').map(p => p.date))
      .toEqual(['2026-01-08', '2026-01-01'])
  })

  it('reports the standing best as the greatest estimate, and a tie keeps the earlier point', () => {
    expect(best1RM(seriesLog, 'bench')).toEqual({ est: 105, weight: 90, r: 5, date: '2026-01-15', t: 3 })
    const tied = {
      unit: 'kg',
      workouts: [
        { date: '2026-01-01', start: 1, entries: [lift([work(100)])] },
        { date: '2026-01-08', start: 2, entries: [lift([work(100)])] },
      ],
    }
    expect(best1RM(tied, 'bench')).toEqual({ est: 116.7, weight: 100, r: 5, date: '2026-01-01', t: 1 })
  })

  it('picks the Set with the highest estimate, not the heaviest Set', () => {
    const workout = {
      date: '2026-01-01', start: 1,
      entries: [lift([work(100, 5), work(110, 3), work(120, 1)])],
    }
    expect(e1rmSeries({ unit: 'kg', workouts: [workout] }, 'bench')).toEqual([
      { t: 1, date: '2026-01-01', y: 121, weight: 110, r: 3 },
    ])
  })

  it('ignores an unchecked Set, a warm-up, and a legacy top weight', () => {
    const workout = {
      date: '2026-01-01', start: 1,
      entries: [{
        id: 'bench', topW: 200, sets: [
          { weight: 20, r: 8, done: true, phase: 'warmup' },
          { weight: 100, r: 5, done: true },
          { weight: 200, r: 5, done: false },
        ],
      }],
    }
    expect(e1rmSeries({ unit: 'kg', workouts: [workout] }, 'bench')).toEqual([
      { t: 1, date: '2026-01-01', y: 116.7, weight: 100, r: 5 },
    ])
  })

  it('has nothing to say about a hold, cardio, or an exercise that was never estimated', () => {
    expect(e1rmSeries(seriesLog, 'run')).toEqual([])
    expect(best1RM(seriesLog, 'run')).toBeNull()
    const hold = { date: '2026-01-01', start: 1, entries: [{ id: 'plank', sets: [{ sec: 60, weight: 20, done: true }] }] }
    expect(e1rmSeries({ unit: 'kg', workouts: [hold] }, 'plank')).toEqual([])
    expect(best1RM(seriesLog, 'nope')).toBeNull()
    expect(best1RM({ workouts: [] }, 'bench')).toBeNull()
    expect(best1RM({}, 'bench')).toBeNull()
  })

  it('reads a kg/lb history in the Profile unit, and again after the Profile switches', () => {
    const workouts = [
      { date: '2025-10-01', start: 1, unit: 'lb', entries: [{ id: 'bench', sets: [{ weight: 150, r: 5, done: true }] }] },
      { date: '2026-01-15', start: 2, unit: 'kg', entries: [{ id: 'bench', sets: [{ weight: 100, r: 5, done: true }] }] },
    ]
    const kg = e1rmSeries({ unit: 'kg', workouts }, 'bench')
    expect(kg.map(p => p.y)).toEqual([79.3, 116.7])
    expect(best1RM({ unit: 'kg', workouts }, 'bench')).toEqual({ est: 116.7, weight: 100, r: 5, date: '2026-01-15', t: 2 })
    const lb = e1rmSeries({ unit: 'lb', workouts }, 'bench')
    expect(lb.map(p => p.y)).toEqual([175, 257.3])
    expect(best1RM({ unit: 'lb', workouts }, 'bench')).toEqual({ est: 257.3, weight: 220.5, r: 5, date: '2026-01-15', t: 2 })
    expect(workouts[0].entries[0].sets[0].weight).toBe(150)
  })

  it('picks the heavier physical Set when one is stored in pounds and one in kilograms', () => {
    const workout = {
      date: '2026-01-01', start: 1,
      entries: [lift([
        { weight: 200, r: 5, done: true, unit: 'lb' },
        { weight: 100, r: 5, done: true, unit: 'kg' },
      ])],
    }
    expect(best1RM({ unit: 'kg', workouts: [workout] }, 'bench')).toMatchObject({ est: 116.7, weight: 100, r: 5 })
    expect(best1RM({ unit: 'lb', workouts: [workout] }, 'bench')).toMatchObject({ est: 257.3, weight: 220.5, r: 5 })
  })

  it('keeps one point when a Workout logs the exercise twice, matching that Workout\'s Estimated 1RM Record', () => {
    const first = day('2026-11-01', [lift([work(100, 3)])])
    first.start = 1
    const second = day('2026-11-08', [lift([work(90, 5)]), lift([work(95, 8)])])
    second.start = 2
    const profile = { unit: 'kg', workouts: [first, second] }
    const pts = e1rmSeries(profile, 'bench')
    expect(pts).toHaveLength(2)
    expect(pts[1]).toEqual({ t: 2, date: '2026-11-08', y: 120.3, weight: 95, r: 8 })
    expect(e1rmRecords(profile, second)).toEqual([{ id: 'bench', est: 120.3, weight: 95, r: 8, prev: 110 }])
  })

  it('shows an estimate for a first performed session, which is not a Record', () => {
    const first = seriesLog.workouts[0]
    expect(e1rmSeries({ unit: 'kg', workouts: [first] }, 'bench')).toHaveLength(1)
    expect(loadRecords({ unit: 'kg', workouts: [first] }, first)).toEqual([])
    expect(e1rmRecords({ unit: 'kg', workouts: [first] }, first)).toEqual([])
  })

  it('gives each series point with the Workout it comes from', () => {
    const byWorkout = e1rmByWorkout(seriesLog, 'bench')
    expect(byWorkout.map(({ workout, ...point }) => point)).toEqual(e1rmSeries(seriesLog, 'bench'))
    expect(byWorkout.map(p => p.workout)).toEqual([0, 2, 3].map(i => seriesLog.workouts[i]))
    expect(byWorkout[0].workout).toBe(seriesLog.workouts[0])
    expect(e1rmByWorkout(seriesLog, 'run')).toEqual([])
  })

  it('drops a deleted Workout from the series and from the standing best', () => {
    const keep = seriesLog.workouts[0]
    const drop = seriesLog.workouts[2]
    expect(best1RM({ unit: 'kg', workouts: [keep, drop] }, 'bench').est).toBe(105)
    expect(e1rmSeries({ unit: 'kg', workouts: [keep] }, 'bench')).toEqual([
      { t: 1, date: '2026-01-01', y: 93.3, weight: 80, r: 5 },
    ])
    expect(best1RM({ unit: 'kg', workouts: [keep] }, 'bench').est).toBe(93.3)
  })
})

describe('Training log: Records', () => {
  const S = (workouts, unit = 'kg') => ({ unit, workouts })
  const allRecords = (S_, w) => [...loadRecords(S_, w), ...e1rmRecords(S_, w)]
  const ids = (S_, w, kind) => (kind === 'load' ? loadRecords(S_, w) : kind === 'e1rm' ? e1rmRecords(S_, w) : allRecords(S_, w)).map(r => r.id)

  it('does not read a first performed session as a Record', () => {
    const first = day('2026-11-01', [lift([work(100)])])
    expect(allRecords(S([first]), first)).toEqual([])
  })

  it('reads a Set that beats every earlier Set as a load Record, in the Profile unit', () => {
    const a = day('2026-11-01', [lift([work(100)])])
    const b = day('2026-11-08', [lift([work(105, 3)])])
    const [r] = loadRecords(S([a, b]), b)
    expect(r).toMatchObject({ id: 'bench', kind: 'load', weight: 105, r: 3, prev: 100 })
    expect(r.set).toBe(b.entries[0].sets[0])
  })

  it('does not read a Set equal to the earlier Best as a load Record', () => {
    const a = day('2026-11-01', [lift([work(100, 5)])])
    const b = day('2026-11-08', [lift([work(100, 5)])])
    expect(allRecords(S([a, b]), b)).toEqual([])
  })

  it('judges an exercise once per Workout, against everything before it', () => {
    const a = day('2026-11-01', [lift([work(100)])])
    const b = day('2026-11-08', [lift([work(105)]), lift([work(110)])])
    const out = loadRecords(S([a, b]), b)
    expect(out).toHaveLength(1)
    expect(out[0]).toMatchObject({ kind: 'load', weight: 110, prev: 100 })
  })

  it('orders two Workouts on one day by start time', () => {
    const early = { ...day('2026-11-08', [lift([work(100)])]), start: 1000 }
    const late = { ...day('2026-11-08', [lift([work(105)])]), start: 2000 }
    const log = S([late, early])
    expect(ids(log, early)).toEqual([])
    expect(ids(log, late)).toEqual(['bench'])
  })

  it('reads a Workout making both kinds as the load Record only', () => {
    const a = day('2026-11-01', [lift([work(100, 5)])])
    const b = day('2026-11-08', [lift([work(110, 5)])])
    expect(loadRecords(S([a, b]), b)).toHaveLength(1)
    expect(e1rmRecords(S([a, b]), b)).toEqual([])
  })

  it('reads an Estimated 1RM Record when only the estimate improves', () => {
    const a = day('2026-11-01', [lift([work(100, 3)])])
    const b = day('2026-11-08', [lift([work(90, 10)])])
    expect(loadRecords(S([a, b]), b)).toEqual([])
    const [r] = e1rmRecords(S([a, b]), b)
    expect(r).toMatchObject({ id: 'bench', est: 120, weight: 90, r: 10, prev: 110 })
  })

  it('makes no Estimated 1RM Record from a Set above 12 reps', () => {
    const a = day('2026-11-01', [lift([work(100, 3)])])
    const b = day('2026-11-08', [lift([work(90, 15)])])
    expect(allRecords(S([a, b]), b)).toEqual([])
  })

  it('never makes a Record from a warm-up or an unperformed Set', () => {
    const a = day('2026-11-01', [lift([work(100)])])
    const b = day('2026-11-08', [lift([{ phase: 'warmup', done: true, weight: 200, r: 5 }, { phase: 'work', done: false, weight: 150, r: 5 }, work(90)])])
    expect(allRecords(S([a, b]), b)).toEqual([])
  })

  it('judges a kg/lb mixed history in the Profile unit', () => {
    const a = day('2026-11-01', [lift([work(200)])], 'lb')
    const b = day('2026-11-08', [lift([work(95)])], 'kg')
    expect(ids(S([a, b], 'kg'), b)).toEqual(['bench'])
    expect(loadRecords(S([a, b], 'lb'), b)[0]).toMatchObject({ weight: 209.4, prev: 200 })
  })

  it('reads Records on imported history whose stamped list is empty', () => {
    const a = { ...day('2026-11-01', [lift([work(100)])]), prs: [] }
    const b = { ...day('2026-11-08', [lift([work(105)])]), prs: [] }
    expect(ids(S([a, b]), b)).toEqual(['bench'])
  })

  it('brings back later Records when the typo Workout is deleted', () => {
    const real = day('2026-11-01', [lift([work(100)])])
    const typo = day('2026-11-08', [lift([work(250)])])
    const later = day('2026-11-15', [lift([work(105)])])
    expect(allRecords(S([real, typo, later]), later)).toEqual([])
    expect(ids(S([real, later]), later)).toEqual(['bench'])
  })

  it('judges each exercise on its own and reads a Workout not yet in the log', () => {
    const a = day('2026-11-01', [lift([work(100)]), { id: 'squat', sets: [work(150)] }])
    const unsaved = day('2026-11-08', [lift([work(100)]), { id: 'squat', sets: [work(160)] }])
    expect(ids(S([a]), unsaved)).toEqual(['squat'])
  })
})

describe('Training log: Tonnage', () => {
  it('is load x reps of performed Work sets', () => {
    const w = day('2026-11-01', [lift([work(60, 10), { weight: 60, r: 10, done: false }])])
    expect(tonnage({ unit: 'kg', workouts: [w] }, w)).toBe(600)
  })

  it('leaves a performed warm-up Set out', () => {
    const w = day('2026-11-01', [lift([
      { phase: 'warmup', weight: 20, r: 5, done: true },
      { phase: 'warmup', weight: 30, r: 5, done: true },
      { phase: 'work', weight: 60, r: 5, done: true },
    ])])
    expect(tonnage({ unit: 'kg' }, w)).toBe(300)
  })

  it('answers a lb Workout in a kg Profile and the reverse', () => {
    const lb = day('2026-11-01', [lift([work(100, 5)])], 'lb')
    const kg = day('2026-11-02', [lift([work(50, 10)])], 'kg')
    expect(tonnage({ unit: 'kg' }, lb)).toBe(227)
    expect(tonnage({ unit: 'lb' }, kg)).toBe(1102)
    expect(tonnage({ unit: 'lb' }, lb)).toBe(500)
  })

  it('honours a unit stamped on the Set', () => {
    const w = day('2026-11-01', [lift([{ ...work(100, 5), unit: 'lb' }])], 'kg')
    expect(tonnage({ unit: 'kg' }, w)).toBe(227)
  })

  it('is 0 for nothing performed or no Workout', () => {
    expect(tonnage({ unit: 'kg' }, null)).toBe(0)
    expect(tonnage({ unit: 'kg' }, day('2026-11-01', []))).toBe(0)
  })
})

describe('Training log: last session', () => {
  const at = (d, entries, extra = {}) => ({ date: d, entries, ...extra })

  it('names the latest Workout holding the exercise, with its performed Work sets', () => {
    const S = { unit: 'kg', workouts: [
      at('2026-11-01', [lift([work(60)], { target: { reps: 5 } })]),
      at('2026-11-08', [lift([{ phase: 'warmup', done: true, weight: 20 }, work(70), { ...work(80), done: false }], { target: { reps: 8 } })]),
      at('2026-11-09', [{ id: 'squat', sets: [work(100)] }]),
    ] }
    expect(lastExerciseWorkout(S, 'bench')).toEqual({ date: '2026-11-08', sets: [work(70)], target: { reps: 8 } })
    expect(lastExerciseWorkout(S, 'curl')).toBe(null)
  })

  it('skips a Workout where the exercise has no performed Work set', () => {
    const S = { unit: 'kg', workouts: [
      at('2026-11-01', [lift([work(60)])]),
      at('2026-11-08', [lift([{ ...work(90), done: false }, { phase: 'warmup', done: true, weight: 40 }])]),
    ] }
    expect(lastExerciseWorkout(S, 'bench').date).toBe('2026-11-01')
  })

  it('names the latest Workout overall, whichever Routine it came from', () => {
    const S = { unit: 'kg', workouts: [
      at('2026-11-01', [lift([work(60)])], { routineId: 'push' }),
      at('2026-11-08', [lift([work(70)])], { routineId: 'pull' }),
    ] }
    expect(lastExerciseWorkout(S, 'bench').date).toBe('2026-11-08')
  })

  it('orders Workouts on the same day by start time, not array order', () => {
    const S = { unit: 'kg', workouts: [
      at('2026-11-08', [lift([work(80)])], { start: 2000 }),
      at('2026-11-08', [lift([work(60)])], { start: 1000 }),
    ] }
    expect(lastExerciseWorkout(S, 'bench').sets).toEqual([work(80)])
  })

  it('orders by date even when the array is not in date order', () => {
    const S = { unit: 'kg', workouts: [
      at('2026-11-08', [lift([work(80)])]),
      at('2026-11-01', [lift([work(60)])]),
    ] }
    expect(lastExerciseWorkout(S, 'bench').date).toBe('2026-11-08')
  })

  it('reads sets and the Target in the Profile unit after a switch (ADR 0031)', () => {
    const workouts = [at('2026-11-08', [lift([work(100), { ...work(135), unit: 'lb' }], { target: { reps: 5, weight: 100, inc: 2.5 } })], { unit: 'kg' })]
    expect(lastExerciseWorkout({ unit: 'lb', workouts }, 'bench')).toEqual({
      date: '2026-11-08',
      sets: [work(220.5), { ...work(135), unit: 'lb' }],
      target: { reps: 5, weight: 220, inc: 5 },
    })
  })

  it('returns the stored sets themselves when they are already in the Profile unit', () => {
    const sets = [work(100)]
    const S = { unit: 'kg', workouts: [at('2026-11-08', [lift(sets)], { unit: 'kg' })] }
    expect(lastExerciseWorkout(S, 'bench').sets[0]).toBe(sets[0])
  })
})

describe('Training log: latest Work set time', () => {
  it('is the time of the Workout with the latest performed Work set', () => {
    const S = { unit: 'kg', workouts: [
      { date: '2026-11-01', start: 1000, entries: [lift([work(60)])] },
      { date: '2026-11-08', start: 5000, entries: [lift([work(60)])] },
      { date: '2026-11-09', start: 9000, entries: [lift([{ phase: 'warmup', done: true, weight: 20 }, { ...work(60), done: false }])] },
    ] }
    expect(latestWorkSetAt(S, 'bench')).toBe(5000)
  })

  it('falls back to the date and answers null when never performed', () => {
    const origTZ = process.env.TZ
    try {
      process.env.TZ = 'America/Los_Angeles'
      const S = { unit: 'kg', workouts: [{ date: '2026-11-01', entries: [lift([work(60)])] }] }
      expect(latestWorkSetAt(S, 'bench')).toBe(new Date('2026-11-01T12:00:00').getTime())
      expect(latestWorkSetAt(S, 'bench')).not.toBe(Date.UTC(2026, 10, 1, 0, 0, 0))
      expect(latestWorkSetAt(S, 'squat')).toBe(null)
      expect(latestWorkSetAt({ unit: 'kg', workouts: [] }, 'bench')).toBe(null)
    } finally {
      if (origTZ === undefined) delete process.env.TZ
      else process.env.TZ = origTZ
    }
  })

  it('breaks a same-day tie by start time', () => {
    const S = { unit: 'kg', workouts: [
      { date: '2026-11-08', start: 2000, entries: [lift([work(60)])] },
      { date: '2026-11-08', start: 1000, entries: [lift([work(60)])] },
    ] }
    expect(latestWorkSetAt(S, 'bench')).toBe(2000)
  })
})

describe('Training log: counts a duplicate entry for the latest Work set time', () => {
  it('counts a Workout when a duplicate entry carries the performed Work set', () => {
    const S = { unit: 'kg', workouts: [{ date: '2026-11-01', start: 1000, entries: [lift([{ ...work(80), done: false }]), lift([work(80)])] }] }
    expect(latestWorkSetAt(S, 'bench')).toBe(1000)
  })
})

describe('Training log: last Workout of a Routine', () => {
  it('is the latest Workout run from the Routine, by date then start time', () => {
    const S = { unit: 'kg', workouts: [
      { date: '2026-11-08', start: 2000, routineId: 'push', entries: [lift([work(60)])] },
      { date: '2026-11-08', start: 1000, routineId: 'push', entries: [lift([work(60)])] },
      { date: '2026-11-09', routineId: 'pull', entries: [lift([work(60)])] },
    ] }
    expect(lastWorkoutInRoutine(S, 'push').start).toBe(2000)
    expect(lastWorkoutInRoutine(S, 'legs')).toBe(null)
  })

  it.each([false, true])('ranks the later date first even when its start stamp is earlier (log reversed: %s)', reversed => {
    const edited = { date: '2026-11-09', start: 1000, routineId: 'push', entries: [lift([work(70)])], note: 'date edited forward' }
    const earlier = { date: '2026-11-08', start: 2000, routineId: 'push', entries: [lift([work(60)])] }
    const S = { unit: 'kg', workouts: reversed ? [edited, earlier] : [earlier, edited] }
    expect(lastWorkoutInRoutine(S, 'push').note).toBe('date edited forward')
    expect(lastExerciseWorkout(S, 'bench').sets.map(s => s.weight)).toEqual([70])
  })
})

describe('Training log: an exercise in two Entries of one Workout', () => {
  const S = { unit: 'kg', workouts: [day('2026-11-01', [lift([work(60)]), lift([work(70, 3)])], 'kg')] }

  it('lastExerciseWorkout and latestWorkSetAt agree, collecting performed Work sets across every Entry', () => {
    S.workouts[0].start = 5000
    expect(lastExerciseWorkout(S, 'bench').sets.map(s => s.weight)).toEqual([60, 70])
    expect(latestWorkSetAt(S, 'bench')).toBe(5000)
  })

  it('answers from the second Entry when the first holds no performed Work set', () => {
    const T = { unit: 'kg', workouts: [day('2026-11-01', [lift([{ weight: 60, r: 5, done: false }]), lift([work(70)])])] }
    expect(lastExerciseWorkout(T, 'bench').sets.map(s => s.weight)).toEqual([70])
    expect(latestWorkSetAt(T, 'bench')).not.toBeNull()
  })
})

describe('Training log: Records of a cloned in-log Workout', () => {
  it('keeps the Records of a structurally equal clone of a Workout in the log', () => {
    const workouts = [
      { id: 'a', date: '2026-11-01', entries: [lift([work(100)])] },
      { id: 'b', date: '2026-11-01', entries: [lift([work(120)])] },
      { id: 'c', date: '2026-11-08', entries: [lift([work(90)])] },
    ]
    const S = { unit: 'kg', workouts }
    const expected = loadRecords(S, workouts[1])
    expect(expected.map(r => r.id)).toEqual(['bench'])
    expect(loadRecords(S, JSON.parse(JSON.stringify(workouts[1])))).toEqual(JSON.parse(JSON.stringify(expected)))
  })
})

describe('Training log: Records over a large history', () => {
  it('reads Records for every Workout of a 2000-Workout history quickly', () => {
    const workouts = Array.from({ length: 2000 }, (_, i) => ({
      id: `w${i}`, date: isoOf(new Date(2020, 0, 1 + i)), start: 1,
      entries: ['bench', 'squat', 'row'].map(id => ({ id, sets: [work(50 + (i % 7) * 5 + Math.floor(i / 100))] })),
    }))
    const S = { unit: 'kg', workouts }
    const t0 = performance.now()
    const total = workouts.reduce((n, w) => n + loadRecords(S, w).length, 0)
    expect(performance.now() - t0).toBeLessThan(1000)
    expect(total).toBeGreaterThan(0)
    expect(loadRecords(S, workouts[0])).toEqual([])
  })
})

describe('Training log: empty or missing logs', () => {
  const none = [undefined, null, {}, { workouts: 'nope' }]

  it('answers every read with its empty value when there is no Workouts array', () => {
    for (const S of none) {
      expect(best(S, 'bench')).toBe(0)
      expect(e1rmSeries(S, 'bench')).toEqual([])
      expect(best1RM(S, 'bench')).toBeNull()
      expect(lastExerciseWorkout(S, 'bench')).toBeNull()
      expect(latestWorkSetAt(S, 'bench')).toBeNull()
      expect(lastWorkoutInRoutine(S, 'push')).toBeNull()
      expect(loadRecords(S, { date: '2026-11-01', entries: [lift([work(100)])] })).toEqual([])
    }
  })

  it('answers a missing exercise or Routine with the empty value', () => {
    const S = { unit: 'kg', workouts: [{ date: '2026-11-01', entries: [lift([work(100)])] }] }
    expect(best(S, undefined)).toBe(0)
    expect(e1rmSeries(S, null)).toEqual([])
    expect(latestWorkSetAt(S, undefined)).toBeNull()
    expect(lastWorkoutInRoutine(S, undefined)).toBeNull()
    expect(lastWorkoutInRoutine(S, null)).toBeNull()
  })

  it('answers null for an exercise never performed', () => {
    const S = { unit: 'kg', workouts: [{ date: '2026-11-01', routineId: 'push', entries: [lift([work(100)])] }] }
    expect(lastExerciseWorkout(S, 'squat')).toBeNull()
    expect(latestWorkSetAt(S, 'squat')).toBeNull()
  })

  it('answers the last session of the exercise', () => {
    const S = { unit: 'kg', workouts: [{ date: '2026-11-01', entries: [lift([work(100)])] }] }
    expect(lastExerciseWorkout(S, 'bench').date).toBe('2026-11-01')
  })
})

describe('Training log: a log with gaps in it', () => {
  const good = { date: '2026-11-01', routineId: 'push', entries: [lift([work(100)])] }
  const gappy = [null, { date: '2026-10-01' }, { date: '2026-10-02', entries: [null, { id: 'bench' }, { id: 'bench', sets: [null, work(60)] }] }, good]
  const S = { unit: 'kg', workouts: gappy }

  it('reads past a missing Workout, Entry or Set', () => {
    expect(best(S, 'bench')).toBe(100)
    expect(lastExerciseWorkout(S, 'bench').date).toBe('2026-11-01')
    expect(lastWorkoutInRoutine(S, 'push')).toBe(good)
    expect(latestWorkSetAt(S, 'bench')).not.toBeNull()
    expect(e1rmSeries(S, 'bench')).toHaveLength(2)
    expect(tonnage(S, gappy[2])).toBe(300)
    expect(metric(S, gappy[2], gappy[2].entries[2])).toBe(60)
  })
})

describe('Training log: ordering and boundaries', () => {
  const S = workouts => ({ unit: 'kg', workouts })

  it('keeps the heaviest Best when a lighter Workout comes later', () => {
    const log = S([day('2026-11-01', [lift([work(120)])]), day('2026-11-08', [lift([work(100)])])])
    expect(best(log, 'bench')).toBe(120)
  })

  it('scores the heaviest Set of a reps Entry whatever order the Sets were logged in', () => {
    const entry = lift([work(100), work(80)])
    expect(metric({ unit: 'kg' }, day('2026-11-01', [entry]), entry)).toBe(100)
  })

  it('scores the longest hold and the fastest cardio whatever order the Sets were logged in', () => {
    const hold = { id: 'hold', target: { mode: 'time' }, sets: [{ sec: 75, done: true }, { sec: 60, done: true }] }
    const run = { id: 'run', target: { mode: 'cardio' }, sets: [{ min: 10, speed: 12, done: true }, { min: 10, speed: 8, done: true }] }
    expect(metric({ unit: 'kg' }, day('2026-11-01', [hold]), hold)).toBe(75)
    expect(metric({ unit: 'kg' }, day('2026-11-01', [run]), run)).toBe(12)
  })

  it('ignores a remembered top weight below the performed Sets', () => {
    expect(best(S([day('2026-11-01', [lift([work(100)], { topW: 60 })])]), 'bench')).toBe(100)
  })

  it('takes the later start on the same day, then the later position on an exact tie', () => {
    const early = { date: '2026-11-08', entries: [lift([work(60)])], start: 1000 }
    const late = { date: '2026-11-08', entries: [lift([work(80)])], start: 2000 }
    expect(lastExerciseWorkout(S([late, early]), 'bench').sets).toEqual([work(80)])
    const a = { date: '2026-11-08', entries: [lift([work(60)])], start: 1000 }
    const b = { date: '2026-11-08', entries: [lift([work(70)])], start: 1000 }
    expect(lastExerciseWorkout(S([a, b]), 'bench').sets).toEqual([work(70)])
    expect(lastExerciseWorkout(S([b, a]), 'bench').sets).toEqual([work(60)])
  })

  it('takes a same-day Workout with only t by that t against one with start', () => {
    const byStart = { date: '2026-11-08', entries: [lift([work(60)])], start: 1000 }
    const byT = { date: '2026-11-08', entries: [lift([work(80)])], t: 2000 }
    expect(lastExerciseWorkout(S([byT, byStart]), 'bench').sets).toEqual([work(80)])
    expect(lastExerciseWorkout(S([byStart, byT]), 'bench').sets).toEqual([work(80)])
  })

  it('takes the later date whatever order the Workouts were stored in', () => {
    const old = day('2026-11-01', [lift([work(60)])])
    const recent = day('2026-11-08', [lift([work(80)])])
    expect(lastExerciseWorkout(S([recent, old]), 'bench').date).toBe('2026-11-08')
    expect(lastWorkoutInRoutine(S([{ ...recent, routineId: 'r' }, { ...old, routineId: 'r' }]), 'r').date).toBe('2026-11-08')
  })

  it('hands back Sets in the Profile unit when the Workout was logged in the other', () => {
    const log = S([day('2026-11-01', [lift([work(220)])], 'lb')])
    expect(lastExerciseWorkout(log, 'bench').sets[0].weight).toBeCloseTo(99.79, 1)
    expect(lastExerciseWorkout({ ...log, unit: 'lb' }, 'bench').sets[0].weight).toBe(220)
  })

  it('does not read a Set after a session of bodyweight reps with no load as a Record', () => {
    const a = day('2026-11-01', [lift([work(0, 10)])])
    const b = day('2026-11-08', [lift([work(20, 5)])])
    expect(loadRecords(S([a, b]), b)).toEqual([])
  })

  it('counts a set with no reps as no tonnage', () => {
    const w = day('2026-11-01', [lift([{ weight: 100, done: true }, work(50, 2)])])
    expect(tonnage(S([w]), w)).toBe(100)
  })

  it('keeps the first Set when two Sets estimate the same 1RM', () => {
    const w = day('2026-11-01', [lift([work(120, 1), work(100, 6)])])
    w.start = 9
    expect(e1rmSeries({ unit: 'kg', workouts: [w] }, 'bench')).toEqual([
      { t: 9, date: '2026-11-01', y: 120, weight: 120, r: 1 },
    ])
  })

  it('keeps the first Entry set when a second Entry ties its load', () => {
    const a = day('2026-11-01', [lift([work(90)])])
    const firstSet = work(100, 5)
    const b = day('2026-11-08', [lift([firstSet]), lift([work(100, 3)])])
    const [r] = loadRecords({ unit: 'kg', workouts: [a, b] }, b)
    expect(r).toMatchObject({ weight: 100, r: 5, prev: 90 })
    expect(r.set).toBe(firstSet)
  })

  it('reports a legacy top weight Record with no Set behind it', () => {
    const a = day('2026-11-01', [lift([work(90)])])
    const b = day('2026-11-08', [lift([work(100, 5)], { topW: 120, target: { mode: 'reps' } })])
    const [r] = loadRecords({ unit: 'kg', workouts: [a, b] }, b)
    expect(r).toMatchObject({ weight: 120, r: 0, prev: 90 })
    expect(r.set).toBeNull()
  })

  it('does not count a legacy top weight on a timed Entry in Best', () => {
    const hold = { id: 'hold', target: { mode: 'time' }, topW: 200, sets: [{ sec: 60, weight: 20, done: true }] }
    expect(best({ unit: 'kg', workouts: [day('2026-11-01', [hold])] }, 'hold')).toBe(20)
  })

  it('scores a hold of infinite seconds as nothing', () => {
    const hold = { id: 'hold', target: { mode: 'time' }, sets: [{ sec: Infinity, done: true }] }
    expect(metric({ unit: 'kg' }, day('2026-11-01', [hold]), hold)).toBe(0)
  })

  it('reads a later Record after a loaded Set too full of reps to estimate', () => {
    const a = day('2026-11-01', [lift([work(20, 20)])])
    const b = day('2026-11-08', [lift([work(25, 5)])])
    const [r] = loadRecords({ unit: 'kg', workouts: [a, b] }, b)
    expect(r).toMatchObject({ weight: 25, prev: 20 })
  })

  it('judges a Record against the heaviest earlier load, not the last one', () => {
    const a = day('2026-11-01', [lift([work(100)])])
    const b = day('2026-11-08', [lift([work(90)])])
    const c = day('2026-11-15', [lift([work(110)])])
    const [r] = loadRecords({ unit: 'kg', workouts: [a, b, c] }, c)
    expect(r).toMatchObject({ weight: 110, prev: 100 })
  })

  it('judges an Estimated 1RM Record against the highest earlier estimate, not the last one', () => {
    const a = day('2026-11-01', [lift([work(100, 3)])])
    const b = day('2026-11-08', [lift([work(80, 5)])])
    const c = day('2026-11-15', [lift([work(90, 10)])])
    const [r] = e1rmRecords({ unit: 'kg', workouts: [a, b, c] }, c)
    expect(r).toMatchObject({ est: 120, prev: 110 })
  })

  it('reads a load Record Set past a missing Entry in the same Workout', () => {
    const a = day('2026-11-01', [lift([work(90)])])
    const b = day('2026-11-08', [null, lift([work(100)])])
    const [r] = loadRecords({ unit: 'kg', workouts: [a, b] }, b)
    expect(r).toMatchObject({ weight: 100, prev: 90 })
  })

  it('reads an undated Workout before a dated one on the Records timeline', () => {
    const undated = { start: 1, entries: [lift([work(90)])] }
    const dated = { date: '2026-11-08', start: 2, entries: [lift([work(100)])] }
    const [r] = loadRecords({ unit: 'kg', workouts: [undated, dated] }, dated)
    expect(r).toMatchObject({ weight: 100, prev: 90 })
  })

  it('reads a load Record Set in the unit of its own Entry', () => {
    const a = day('2026-11-01', [lift([work(100)])])
    const b = day('2026-11-08', [lift([work(60)]), lift([{ weight: 250, r: 2, done: true }], { unit: 'lb' })])
    const [r] = loadRecords(S([a, b]), b)
    expect(r).toMatchObject({ id: 'bench', weight: 113.4, r: 2, prev: 100 })
  })
})
