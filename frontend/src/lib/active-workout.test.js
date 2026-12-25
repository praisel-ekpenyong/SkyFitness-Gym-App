import { describe, it, expect } from 'vitest'
import { tonnage } from './training-log.ts'
import { isWarmupRow } from './set-row.ts'
import { EXDB } from './exercises.ts'
import { activeWorkoutView, activeEntriesView, act, pinOf } from './active-workout.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const clone = o => JSON.parse(JSON.stringify(o))

const blankProfile = () => ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg', sound: 'off', restSec: 90,
  routines: [], workouts: [], exWeights: {}, bodyweight: [], week: {}, dayPlan: {},
})

const withActive = (entries, extra = {}) => ({
  ...blankProfile(),
  active: { id: 'a1', date: '2026-08-24', start: 1000, routineId: null, name: 'Freestyle', bw: null, unit: 'kg', cur: 0, entries, ...extra },
})
const BW_EXERCISE = EXDB.find(e => e.eq === 'body weight').id
const types = res => res.effects.map(e => e.type)
const ids = S => S.active.entries.map(e => e.id)
const finished = (S) => act(S, { type: 'finish' }).result.workout

describe('beginning a workout', () => {
  it('freezes a copy of each Routine exercise as the Entry target', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }]
    act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    expect(S.active.routineId).toBe('r1')
    expect(S.active.name).toBe('Push')
    expect(S.active.bw).toBe(80)
    expect(S.active.entries).toHaveLength(1)
    expect(S.active.entries[0].target).toEqual({ id: '0025', sets: 3, reps: 8, weight: 50 })
    expect(S.active.entries[0].target).not.toBe(S.routines[0].ex[0])
    S.routines[0].ex[0].weight = 999
    expect(S.active.entries[0].target.weight).toBe(50)
  })

  it('deep-freezes the Entry target, nested values included', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50, probe: { a: 1 } }] }]
    act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    S.routines[0].ex[0].probe.a = 42
    expect(S.active.entries[0].target.probe.a).toBe(1)
  })

  it('seeds an Entry note from the Routine note, and none from a blank one', () => {
    const S = blankProfile()
    S.routines = [{
      id: 'r1', name: 'Push', ex: [
        { id: '0025', sets: 3, reps: 8, weight: 50, notes: 'Seat height 5, pin 8' },
        { id: '0026', sets: 3, reps: 10, weight: 40, notes: '   ' },
        { id: '0027', sets: 3, reps: 12, weight: 15 },
      ],
    }]
    act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    const [noted, blank, none] = S.active.entries
    expect(noted.notes).toBe('Seat height 5, pin 8')
    expect(noted.target.notes).toBe('Seat height 5, pin 8')
    for (const e of [blank, none]) {
      expect(e.notes).toBeUndefined()
      expect(e.target.notes).toBeUndefined()
    }
  })

  it('trims a Routine note and caps it at 500 characters', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50, notes: `  ${'B'.repeat(600)}  ` }] }]
    act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    expect(S.active.entries[0].notes).toBe('B'.repeat(500))
    expect(S.active.entries[0].target.notes).toBe('B'.repeat(500))
  })

  it('leaves the Routine untouched when the session reorders it', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Upper', ex: [{ id: '0025' }, { id: '0043' }] }]
    act(S, { type: 'begin', routineId: 'r1', bw: 75 })
    const routineSnapshot = clone(S.routines)
    expect(act(S, { type: 'moveExercise', entry: 0, dir: 1 }).ok).toBe(true)
    expect(ids(S)).toEqual(['0043', '0025'])
    expect(S.routines).toEqual(routineSnapshot)
  })
})

describe('adding an Exercise', () => {
  it('adds a catalogue exercise and a custom exercise from the Profile', () => {
    const customEx = [{ id: 'c-custom', name: 'Custom lift', custom: true }]
    const S = { ...withActive([]), customEx }
    expect(act(S, { type: 'addExercise', exId: '0025' }).ok).toBe(true)
    expect(act(S, { type: 'addExercise', exId: 'c-custom' }).ok).toBe(true)
    expect(ids(S)).toEqual(['0025', 'c-custom'])
  })

  it('returns a copy of the added Entry, never the node in the state', () => {
    const S = withActive([])
    const { result } = act(S, { type: 'addExercise', exId: '0025' })
    expect(result).toEqual(S.active.entries[0])
    expect(result).not.toBe(S.active.entries[0])
  })

  it('gives a body-weight exercise a target with no bodyweight flag that only repeats the catalogue', () => {
    const S = withActive([])
    const { result: entry } = act(S, { type: 'addExercise', exId: BW_EXERCISE })
    expect(entry.target).not.toHaveProperty('bodyweight')
  })

  it('seeds a Routine workout from its progression stream and a Freestyle one from history', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 }] }]
    S.workouts = [
      { date: '2026-08-10', entries: [{ id: '0025', sets: [{ weight: 50, r: 8, done: true }, { weight: 50, r: 8, done: true }, { weight: 50, r: 8, done: true }], target: { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 } }] },
    ]
    S.active = { id: 'a1', routineId: 'r1', entries: [], cur: 0 }
    const { result: entry } = act(S, { type: 'addExercise', exId: '0025', target: { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 } })
    expect(S.active.entries).toEqual([entry])
    expect(S.active.cur).toBe(0)
    expect(entry.sets[0].weight).toBe(52.5)

    const free = blankProfile()
    free.workouts = [{ date: '2026-08-10', entries: [{ id: '0025', sets: [{ weight: 60, r: 10, done: true }] }] }]
    free.active = { id: 'a2', routineId: null, entries: [], cur: 0 }
    const { result: freeEntry } = act(free, { type: 'addExercise', exId: '0025', target: { sets: 2 } })
    expect(freeEntry.sets[0].weight).toBe(60)
    expect(freeEntry.sets[0].r).toBe(10)
  })

  describe('the reps a new Workout starts at', () => {
    const trained = (cfg, ...sessions) => {
      const target = { id: '0025', sets: 3, reps: 8, weight: 60, prog: 'linear', inc: 2.5, ...cfg }
      /** @type {any} */
      const S = blankProfile()
      S.routines = [{ id: 'r1', name: 'Push', ex: [target] }]
      S.workouts = sessions.map((reps, i) => ({
        id: `w${i}`, date: `2026-11-0${i + 2}`, routineId: 'r1', unit: 'kg',
        entries: [{ id: '0025', target, sets: reps.map(r => ({ weight: 60, r, done: true })) }],
      }))
      return S
    }
    const begun = S => {
      act(S, { type: 'begin', routineId: 'r1' })
      return S.active.entries[0].sets.map(s => [s.weight, s.r])
    }

    it.each([
      ['missed reps', {}, [[8, 7, 6]], [60, 8]],
      ['a third miss lowered the weight', {}, [[7, 6, 5], [7, 6, 5], [7, 6, 5]], [55, 8]],
      ['extra reps raised the weight', {}, [[8, 8, 11]], [62.5, 8]],
      ['extra reps on the last Greyskull set', { reps: 5, prog: 'greyskull' }, [[5, 5, 9]], [62.5, 5]],
      ['a missed Greyskull set', { reps: 5, prog: 'greyskull' }, [[5, 5, 3]], [55, 5]],
    ])('are the target reps after %s', (_, cfg, sessions, row) => {
      expect(begun(trained(cfg, ...sessions))).toEqual([row, row, row])
    })

    it('are last time\'s reps without automatic progression', () => {
      expect(begun(trained({ prog: 'off' }, [8, 7, 6]))).toEqual([[60, 8], [60, 7], [60, 6]])
    })

    it('are last time\'s reps when the Target names none', () => {
      expect(begun(trained({ reps: undefined }, [8, 7, 6])).map(([, r]) => r)).toEqual([8, 7, 6])
    })

    it('are the target reps for an exercise added during the Workout', () => {
      const S = trained({}, [8, 7, 6])
      S.active = { id: 'a1', routineId: 'r1', entries: [], cur: 0 }
      act(S, { type: 'addExercise', exId: '0025', target: { sets: 3, reps: 8, weight: 60, prog: 'linear', inc: 2.5 } })
      expect(S.active.entries[0].sets.map(s => s.r)).toEqual([8, 8, 8])
    })
  })

  it('builds a Freestyle Entry from the target with no Prescription', () => {
    const S = withActive([])
    const { result: entry } = act(S, { type: 'addExercise', exId: '0025', target: { sets: 3, reps: 10, weight: 60 } })
    expect(entry.id).toBe('0025')
    expect(entry.target).toEqual({ sets: 3, reps: 10, weight: 60 })
    expect(entry.plan).toBeNull()
    expect(entry.sets).toHaveLength(3)
    expect(entry.sets[0]).toMatchObject({ weight: 60, r: 10 })
  })

  it('always starts an added Exercise with no note', () => {
    const S = blankProfile()
    act(S, { type: 'begin', routineId: null, bw: 80 })
    expect(S.active.entries).toHaveLength(0)
    for (const target of [undefined, { notes: 'old cue from somewhere' }]) {
      const { result: entry } = act(S, { type: 'addExercise', exId: '0025', target })
      expect(entry.notes).toBeUndefined()
      expect(entry.target.notes).toBeUndefined()
    }
  })
})

describe('each duplicate slot is pre-filled from its own past sets (#283)', () => {
  const ID = '0025'
  const target = (weight, reps, more) => ({ id: ID, sets: 1, reps, weight, prog: 'off', ...more })
  const logged = (weight, reps, more) => ({ id: ID, target: target(weight, reps, more), sets: [{ weight: weight, r: reps, done: true }] })
  const workoutOf = (entries, i = 0) => ({
    id: 'w' + i, date: '2026-06-0' + (i + 1), start: 0, end: 1, routineId: 'r1', name: 'Push', bw: null, unit: 'kg', entries,
  })
  const routineOf = (targets, ...log) => ({
    ...blankProfile(),
    routines: [{ id: 'r1', name: 'Push', ex: targets }],
    workouts: log.map(workoutOf),
  })
  const rows = entries => entries.map(e => e.sets.map(s => [s.weight, s.r]))
  const begun = S => {
    act(S, { type: 'begin', routineId: 'r1' })
    return rows(S.active.entries)
  }

  it('pre-fills slots of different shapes from their own Entries', () => {
    const S = routineOf([target(100, 5), target(60, 10)], [logged(100, 5), logged(60, 10)])
    expect(begun(S)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('carries a slot\'s own weight onto its new stream\'s baseline', () => {
    const S = routineOf(
      [target(100, 5, { prog: 'linear' }), target(55, 12, { prog: 'linear' })],
      [logged(100, 5), logged(60, 10)],
    )
    expect(begun(S)).toEqual([[[102.5, 5]], [[60, 12]]])
    expect(S.active.entries[1].plan.kind).toBe('first')
  })

  it('tells slots of one shape apart by Target weight, whatever their order', () => {
    const S = routineOf([target(60, 5), target(100, 5)], [logged(100, 5), logged(60, 5)])
    expect(begun(S)).toEqual([[[60, 5]], [[100, 5]]])
  })

  it('starts a never-trained slot from its plan, not from the other slot', () => {
    expect(begun(routineOf([target(100, 5), target(60, 5)], [logged(100, 5)])))
      .toEqual([[[100, 5]], [[60, 5]]])
    expect(begun(routineOf([target(100, 5), target(60, 10)], [logged(100, 5)])))
      .toEqual([[[100, 5]], [[60, 10]]])
  })

  it('passes over a Workout that skipped the slot', () => {
    const S = routineOf([target(100, 5), target(60, 10)], [logged(100, 5), logged(65, 10)], [logged(105, 5)])
    expect(begun(S)).toEqual([[[105, 5]], [[65, 10]]])
  })

  it('prefers the slot\'s own older Entry to a newer one of no slot\'s shape', () => {
    const S = routineOf(
      [target(100, 5), target(60, 10)],
      [logged(100, 5), logged(60, 10)],
      [logged(100, 5), logged(140, 3)],
    )
    expect(begun(S)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('looks for the slot\'s own Entry within its Routine only', () => {
    const S = routineOf([target(100, 5), target(60, 12)], [logged(100, 5), logged(60, 10)])
    S.workouts.unshift({ ...workoutOf([logged(40, 12)]), id: 'other', routineId: 'r2' })
    expect(begun(S)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('keeps each slot its own Entry when one slot\'s shape was edited', () => {
    const S = routineOf([target(90, 3), target(55, 10)], [logged(100, 5), logged(60, 10)])
    expect(begun(S)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('keeps each slot its own Entry when both shapes were edited', () => {
    const S = routineOf([target(100, 3), target(60, 12)], [logged(100, 5), logged(60, 10)])
    expect(begun(S)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('lets a lone slot with no Entry of its shape carry every set of the exercise', () => {
    const S = routineOf([target(60, 8, { sets: 2 })], [logged(100, 5), logged(60, 10)])
    expect(begun(S)).toEqual([[[100, 5], [60, 10]]])
  })

  it('lets a lone slot carry the other Work sets when its own Entry holds only warm-ups', () => {
    const warmedUp = { ...logged(60, 10), sets: [{ weight: 20, r: 10, done: true, phase: 'warmup' }] }
    expect(begun(routineOf([target(60, 10)], [warmedUp, logged(100, 5)]))).toEqual([[[100, 5]]])
  })

  it('lets a lone slot follow the latest Workout, whatever its shape', () => {
    expect(begun(routineOf([target(60, 10)], [logged(60, 10)], [logged(80, 8)]))).toEqual([[[80, 8]]])
  })

  it('gives a lone slot the Entry progression reads for it', () => {
    expect(begun(routineOf([target(60, 10)], [logged(100, 5), logged(65, 10)]))).toEqual([[[65, 10]]])
  })

  it('pre-fills an exercise added mid-session as the next slot', () => {
    const S = routineOf([target(100, 5)], [logged(100, 5), logged(60, 10)])
    begun(S)
    const added = act(S, { type: 'addExercise', exId: ID, target: target(50, 10) }).result
    expect(rows([added])).toEqual([[[60, 10]]])
  })

  it('pre-fills a replaced Entry from the slot it takes', () => {
    const missed = { ...logged(100, 5), sets: [{ weight: 100, r: 4, done: true }] }
    const S = routineOf([target(100, 5), target(100, 5)], [logged(100, 5), missed])
    begun(S)
    act(S, { type: 'replaceExercise', entry: 1, exId: ID, target: target(100, 5) })
    expect(rows(S.active.entries)[1]).toEqual([[100, 4]])
  })

  it('pre-fills each Freestyle slot from its own Entry', () => {
    const S = routineOf([], [logged(100, 5), logged(60, 10)])
    act(S, { type: 'begin', routineId: null })
    act(S, { type: 'addExercise', exId: ID, target: target(100, 5) })
    act(S, { type: 'addExercise', exId: ID, target: target(60, 10) })
    expect(rows(S.active.entries)).toEqual([[[100, 5]], [[60, 10]]])
  })

  it('gives a never-trained Freestyle slot its own Target, not the exercise\'s Best', () => {
    const S = routineOf([], [logged(100, 5)])
    act(S, { type: 'begin', routineId: null })
    act(S, { type: 'addExercise', exId: ID, target: target(100, 5) })
    act(S, { type: 'addExercise', exId: ID, target: target(40, 10) })
    expect(rows(S.active.entries)).toEqual([[[100, 5]], [[40, 10]]])
  })
})

describe('editing sets', () => {
  it('cascades a weight change forward, never back', () => {
    const S = withActive([{ id: 'ex1', sets: [{ weight: 50, r: 8, done: true }, { weight: 50, r: 8, done: false }, { weight: 50, r: 8, done: false }] }])
    expect(act(S, { type: 'editSet', entry: 0, set: 1, field: 'weight', value: 55 }).ok).toBe(true)
    expect(S.active.entries[0].sets.map(s => s.weight)).toEqual([50, 55, 55])
  })

  it('adds a set like the last, puts a warm-up first, and keeps one set at least', () => {
    const S = withActive([{ id: 'ex1', target: { reps: 8, weight: 60 }, sets: [{ weight: 60, r: 8, done: false }] }])
    act(S, { type: 'addSet', entry: 0 })
    expect(S.active.entries[0].sets[1].weight).toBe(60)
    act(S, { type: 'addWarmup', entry: 0 })
    expect(S.active.entries[0].sets).toHaveLength(3)
    expect(S.active.entries[0].sets[0]).toMatchObject({ phase: 'warmup' })
    expect(act(S, { type: 'removeSet', entry: 0 }).ok).toBe(true)
    expect(act(S, { type: 'removeSet', entry: 0 }).ok).toBe(true)
    expect(act(S, { type: 'removeSet', entry: 0 }).ok).toBe(false)
    expect(S.active.entries[0].sets).toHaveLength(1)
  })
})

describe('toggling a set', () => {
  const work = (done = false, w = 80) => ({ weight: w, r: 5, done })
  const warm = () => ({ weight: 40, r: 5, done: false, phase: 'warmup' })
  const loaded = (id, sets, extra = {}) => ({ id, target: { reps: 5, weight: 80 }, sets, ...extra })
  const cardio = id => ({ id, target: { mode: 'cardio', min: 20, speed: 8 }, sets: [{ min: 20, speed: 8, done: false }] })
  const timed = id => ({ id, target: { mode: 'time', sec: 45 }, sets: [{ sec: 45, done: false }] })
  const bodyweight = id => ({ id, target: { mode: 'reps', reps: 10, bodyweight: true }, sets: [{ weight: 0, r: 10, done: false }] })
  const toggle = (S, entry, set) => types(act(S, { type: 'toggle', entry, set }))

  it('rests after every set but the last, and on the last asks for the finish sheet and stops the rest', () => {
    const S = withActive([loaded('ex1', [work(), work(), work()])])
    expect(toggle(S, 0, 0)).toEqual(['sound:set', 'rest:start'])
    expect(toggle(S, 0, 1)).toEqual(['sound:set', 'rest:start'])
    expect(toggle(S, 0, 2)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })

  it('rests after a set added in place of a removed done set', () => {
    for (const remove of [{ set: 2 }, {}]) {
      const S = withActive([loaded('ex1', [work(), work(), work()]), loaded('ex2', [work()])])
      for (const i of [0, 1, 2]) toggle(S, 0, i)
      act(S, { type: 'removeSet', entry: 0, ...remove })
      act(S, { type: 'addSet', entry: 0 })
      expect(toggle(S, 0, 2)).toEqual(['sound:set', 'rest:stop', 'rest:start'])
    }
  })

  it('starts no second rest for a re-ticked set after an unticked set is removed', () => {
    const S = withActive([loaded('ex1', [work(), work(), work()]), loaded('ex2', [work()])])
    toggle(S, 0, 0)
    toggle(S, 0, 1)
    toggle(S, 0, 1)
    act(S, { type: 'removeSet', entry: 0, set: 2 })
    expect(toggle(S, 0, 1)).toEqual(['sound:set'])
  })

  it('does not ask for the finish sheet when a warm-up is ticked on a last Step with no Work sets', () => {
    const S = withActive([loaded('ex1', [work(true)]), loaded('ex2', [warm()])], { cur: 1 })
    expect(activeWorkoutView(S.active).step.total).toBe(0)
    expect(toggle(S, 1, 0)).toEqual(['sound:set'])
  })

  it('asks for the finish sheet, with no rest, when a lone cardio exercise is logged', () => {
    const S = withActive([cardio('ex-cardio')])
    expect(toggle(S, 0, 0)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })

  it('asks for the finish sheet when the workout ends on a cardio exercise', () => {
    const S = withActive([loaded('ex1', [work(true), work(true)]), cardio('ex-cardio')], { cur: 1 })
    expect(toggle(S, 1, 0)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })

  it('rests between exercises and stays on the finished one, for every kind of exercise', () => {
    for (const [first, notice] of [
      [loaded('ex1', [work()]), null],
      [bodyweight('ex-bw'), null],
      [timed('ex-timed'), 'timed'],
      [cardio('ex-cardio'), 'cardio'],
    ]) {
      const S = withActive([first, loaded('ex2', [work(false, 60)])])
      const res = act(S, { type: 'toggle', entry: 0, set: 0 })
      expect(res.effects.filter(e => e.type !== 'notice').map(e => e.type), first.id).toEqual(['sound:set', 'rest:stop', 'rest:start'])
      expect(res.effects.find(e => e.type === 'notice')?.notice ?? null, first.id).toBe(notice)
      expect(S.active.cur, first.id).toBe(0)
    }
  })

  it('rests after the last set of an exercise when another follows, and not again on a re-check', () => {
    const S = withActive([loaded('ex1', [work(true), work()]), loaded('ex2', [work(false, 60)])])
    expect(toggle(S, 0, 1)).toEqual(['sound:set', 'rest:stop', 'rest:start'])
    expect(S.active.cur).toBe(0)
    expect(toggle(S, 0, 1)).toEqual([])
    expect(toggle(S, 0, 1)).toEqual(['sound:set'])
  })

  it('never rests again for work already counted, even on an Entry resumed without a high-water mark', () => {
    const S = withActive([loaded('ex1', [work(true), work(true)])])
    expect(toggle(S, 0, 0)).toEqual([])
    expect(toggle(S, 0, 0)).toEqual(['sound:set', 'open-finish'])
  })

  it('treats an unticked warm-up as prep, so it never holds back rest or the finish sheet', () => {
    const S = withActive([loaded('ex1', [warm(), work(), work()])])
    expect(toggle(S, 0, 1)).toEqual(['sound:set', 'rest:start'])
    expect(toggle(S, 0, 2)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })

  it('does not ask for the finish sheet when an all-warm-up Entry is logged, since warm-ups never finish a Step', () => {
    const S = withActive([loaded('ex1', [warm()])])
    expect(toggle(S, 0, 0)).toEqual(['sound:set'])
  })

  it('moves to the Superset partner mid-round, without resting', () => {
    const S = withActive([loaded('ex1', [work(), work()], { group: 's1' }), loaded('ex2', [work()], { group: 's1' })])
    expect(toggle(S, 0, 0)).toEqual(['sound:set'])
    expect(S.active.cur).toBe(1)
  })

  it('ends a Superset round on the last member with work left, skipping a spent short one', () => {
    const S = withActive([loaded('a', [work(true), work(), work()], { group: 's1' }), loaded('b', [work(true)], { group: 's1' })])
    expect(toggle(S, 0, 1)).toEqual(['sound:set', 'rest:start'])
    expect(S.active.cur).toBe(0)
  })

  it('wraps a Superset round back to the first member with work left', () => {
    const S = withActive([loaded('a', [work(true), work(), work()], { group: 's1' }), loaded('b', [work()], { group: 's1' })], { cur: 1 })
    expect(toggle(S, 1, 0)).toEqual(['sound:set', 'rest:start'])
    expect(S.active.cur).toBe(0)
  })

  it('rests after a finished Superset and stays on it when another exercise follows', () => {
    const S = withActive([
      loaded('a', [work(true), work(true), work(true)], { group: 's1' }),
      loaded('b', [work(true), work(true), work()], { group: 's1' }),
      loaded('c', [work(), work(), work()]),
    ], { cur: 1 })
    expect(toggle(S, 1, 2)).toEqual(['sound:set', 'rest:stop', 'rest:start'])
    expect(S.active.cur).toBe(1)
    expect(activeWorkoutView(S.active).nextEntry).toBe(2)
  })

  it('asks for the finish sheet, with no rest, when the last Step is a Superset', () => {
    const S = withActive([loaded('a', [work(true)], { group: 's1' }), loaded('b', [work()], { group: 's1' })], { cur: 1 })
    expect(toggle(S, 1, 0)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
    expect(S.active.cur).toBe(1)
  })

  it('keeps the Superset flow right after an exercise before it is removed', () => {
    const S = withActive([
      loaded('warm', [work(true), work(true)]),
      loaded('bench', [work(), work()], { group: 'g1' }),
      loaded('row', [work(), work()], { group: 'g1' }),
    ], { cur: 1 })
    act(S, { type: 'removeExercise', entry: 0 })
    expect(S.active.cur).toBe(0)
    expect(toggle(S, 0, 0)).toEqual(['sound:set'])
    expect(S.active.cur).toBe(1)
    expect(toggle(S, 1, 0)).toEqual(['sound:set', 'rest:start'])
  })

  it('logs no weight cache and no top weight on the way', () => {
    const S = withActive([loaded('ex1', [work()]), loaded('ex2', [work()])])
    act(S, { type: 'toggle', entry: 0, set: 0 })
    act(S, { type: 'toggle', entry: 1, set: 0 })
    expect(S.exWeights).toEqual({})
    expect(S.active.entries.every(e => e.topW === undefined)).toBe(true)
  })
})

describe('the Rest duration after a set', () => {
  const work = (done = false) => ({ weight: 80, r: 5, done })
  const lift = (id, sets, rest, extra = {}) => ({ id, target: { reps: 5, weight: 80, ...(rest ? { rest } : {}) }, sets, ...extra })
  const restOf = res => res.effects.find(e => e.type === 'rest:start')
  const tick = (S, entry, set) => restOf(act(S, { type: 'toggle', entry, set }))

  it('rests for the Entry\'s own Rest duration, and names none without one so the Profile\'s applies', () => {
    const own = withActive([lift('ex1', [work(), work()], 180)])
    expect(tick(own, 0, 0)).toEqual({ type: 'rest:start', sec: 180 })
    const none = withActive([lift('ex1', [work(), work()])])
    expect(tick(none, 0, 0)).toEqual({ type: 'rest:start' })
  })

  it('rests between exercises for the finished Entry\'s own Rest duration', () => {
    const S = withActive([lift('ex1', [work(true), work()], 150), lift('ex2', [work()], 60)])
    expect(tick(S, 0, 1)).toEqual({ type: 'rest:start', sec: 150 })
  })

  it('ignores a Rest duration that is not a positive number of seconds', () => {
    for (const rest of [0, -30, 'abc', null]) {
      const S = withActive([{ id: 'ex1', target: { reps: 5, rest }, sets: [work(), work()] }])
      expect(tick(S, 0, 0), String(rest)).toEqual({ type: 'rest:start' })
    }
  })

  it('rests after a Superset round for the longest Rest duration in it, an Entry on Default counting as the Profile\'s', () => {
    for (const [a, b, sec] of [
      [180, null, 180],
      [60, null, 90],
      [60, 120, 120],
      [null, 45, 90],
      [null, null, undefined],
    ]) {
      const S = withActive([lift('a', [work(), work()], a, { group: 's1' }), lift('b', [work(), work()], b, { group: 's1' })], { cur: 1 })
      act(S, { type: 'toggle', entry: 0, set: 0 })
      expect(tick(S, 1, 0)?.sec, `${a}+${b}`).toBe(sec)
    }
  })

  it('keeps the same Superset rest whichever member ends the round', () => {
    const S = withActive([lift('a', [work(true), work(), work()], 150, { group: 's1' }), lift('b', [work(true)], 60, { group: 's1' })])
    expect(tick(S, 0, 1)).toEqual({ type: 'rest:start', sec: 150 })
  })

  it('carries the Routine exercise\'s Rest duration into the Entry and rests for it', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 2, reps: 8, weight: 50, rest: 150 }, { id: '0026', sets: 2, reps: 10, weight: 40 }] }]
    act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    expect(S.active.entries[0].target.rest).toBe(150)
    expect(S.active.entries[1].target.rest).toBeUndefined()
    expect(tick(S, 0, 0)).toEqual({ type: 'rest:start', sec: 150 })
    expect(tick(S, 1, 0)).toEqual({ type: 'rest:start' })
  })

  it('carries a Rest duration on an added Exercise\'s target', () => {
    const S = withActive([])
    const { result: entry } = act(S, { type: 'addExercise', exId: '0025', target: { sets: 2, reps: 8, weight: 60, rest: 120 } })
    expect(entry.target.rest).toBe(120)
    expect(tick(S, 0, 0)).toEqual({ type: 'rest:start', sec: 120 })
  })
})

describe('the next Entry (the Next key)', () => {
  const work = (done = false) => ({ weight: 80, r: 5, done })
  const warm = () => ({ weight: 40, r: 5, done: false, phase: 'warmup' })
  const loaded = (id, sets, extra = {}) => ({ id, target: { reps: 5, weight: 80 }, sets, ...extra })
  const open = (id, extra) => loaded(id, [work()], extra)
  const done = (id, extra) => loaded(id, [work(true)], extra)
  const pair = { group: 's1' }
  const nextOf = (entries, cur) => activeWorkoutView({ entries, cur }).nextEntry
  const log = (entries, entry) => types(act(withActive(entries, { cur: entry }), { type: 'toggle', entry, set: 0 }))

  it('is the nearest later Entry with a Work set left, passing over finished ones', () => {
    expect(nextOf([done('a'), open('b'), open('c')], 0)).toBe(1)
    expect(nextOf([open('a'), done('b'), done('c'), open('d'), open('e')], 1)).toBe(3)
  })

  it('goes back to the first skipped Entry once nothing later is left', () => {
    expect(nextOf([done('a'), open('b'), open('c'), done('d'), done('e')], 3)).toBe(1)
  })

  it('is absent once no other Entry has a Work set left', () => {
    expect(nextOf([done('a'), done('b'), done('c')], 1)).toBe(null)
    expect(nextOf([done('a'), open('b')], 1)).toBe(null)
  })

  it('passes over an Entry with only warm-ups left, or with no sets', () => {
    expect(nextOf([done('a'), loaded('b', [warm(), work(true)]), loaded('c', []), open('d')], 0)).toBe(3)
    expect(nextOf([done('a'), loaded('b', [warm()])], 0)).toBe(null)
  })

  it('leads to the Superset partner first, then out of the Superset', () => {
    expect(nextOf([open('a'), open('b', pair), done('c', pair), open('d')], 2)).toBe(1)
    expect(nextOf([open('a'), done('b', pair), open('c', pair), open('d')], 1)).toBe(2)
    expect(nextOf([open('a'), done('b', pair), done('c', pair), open('d')], 1)).toBe(3)
  })

  it('enters a Superset at its first member with a Work set left', () => {
    expect(nextOf([done('a'), open('b', pair), open('c', pair)], 0)).toBe(1)
    expect(nextOf([done('a'), done('b', pair), open('c', pair)], 0)).toBe(2)
    expect(nextOf([done('a', pair), open('b', pair), done('c')], 2)).toBe(1)
  })

  it('reads the same after a bodyweight, timed or cardio Entry', () => {
    for (const first of [
      { id: 'ex-bw', target: { mode: 'reps', reps: 10, bodyweight: true }, sets: [{ weight: 0, r: 10, done: true }] },
      { id: 'ex-timed', target: { mode: 'time', sec: 45 }, sets: [{ sec: 45, done: true }] },
      { id: 'ex-cardio', target: { mode: 'cardio', min: 20, speed: 8 }, sets: [{ min: 20, speed: 8, done: true }] },
    ]) expect(nextOf([first, open('ex2')], 0), first.id).toBe(1)
  })

  it('rests, and holds the finish sheet back, while a skipped Entry has a Work set left', () => {
    expect(log([open('a'), open('b')], 1)).toEqual(['sound:set', 'rest:stop', 'rest:start'])
    expect(log([open('a'), done('b', pair), open('c', pair)], 2)).toEqual(['sound:set', 'rest:stop', 'rest:start'])
    expect(log([open('a'), { id: 'b', target: { mode: 'cardio', min: 20, speed: 8 }, sets: [{ min: 20, speed: 8, done: false }] }], 1))
      .toEqual(['sound:set', 'notice', 'rest:stop', 'rest:start'])
  })

  it('asks for the finish sheet, with no rest, after the last Work set of the workout, wherever it is', () => {
    expect(log([done('a'), open('b')], 1)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
    expect(log([open('a'), done('b')], 0)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
    expect(log([done('a', pair), open('b', pair), done('c')], 1)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
    expect(log([open('a'), loaded('b', [warm(), work(true)])], 0)).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })
})

describe('moving around', () => {
  it('goes to an Entry, and stays put on an index outside the workout', () => {
    const S = withActive([{ id: 'ex1' }, { id: 'ex2' }, { id: 'ex3' }])
    act(S, { type: 'goTo', entry: 2 })
    expect(S.active.cur).toBe(2)
    act(S, { type: 'goTo', entry: 10 })
    expect(S.active.cur).toBe(2)
    act(S, { type: 'goTo', entry: -5 })
    expect(S.active.cur).toBe(2)
    act(S, { type: 'goTo', entry: 0 })
    expect(S.active.cur).toBe(0)
  })
})

describe('removing an Exercise', () => {
  const plain = id => ({ id, sets: [{ weight: 0, r: 1, done: false }] })

  it('dissolves a Superset left with one member and keeps the cursor in range', () => {
    const S = withActive([{ ...plain('ex1'), group: 'sg-1' }, { ...plain('ex2'), group: 'sg-1' }, plain('ex3')], { cur: 2 })
    expect(act(S, { type: 'removeExercise', entry: 0 }).ok).toBe(true)
    expect(ids(S)).toEqual(['ex2', 'ex3'])
    expect(S.active.entries[0].group).toBeUndefined()
    expect(S.active.cur).toBe(1)
  })

  it('keeps the cursor on the current exercise when an earlier one goes', () => {
    const S = withActive([{ ...plain('a'), group: 'g1' }, { ...plain('b'), group: 'g1' }, plain('c')], { cur: 1 })
    act(S, { type: 'removeExercise', entry: 0 })
    expect(ids(S)).toEqual(['b', 'c'])
    expect(S.active.cur).toBe(0)
    expect(S.active.entries[0].group).toBeUndefined()

    const T = withActive([plain('a'), plain('b'), plain('c')], { cur: 2 })
    act(T, { type: 'removeExercise', entry: 0 })
    expect(T.active.entries[T.active.cur].id).toBe('c')
  })

  it('dissolves the Superset when its later member goes', () => {
    const S = withActive([{ ...plain('a'), group: 'g1' }, { ...plain('b'), group: 'g1' }, plain('c')])
    act(S, { type: 'removeExercise', entry: 1 })
    expect(ids(S)).toEqual(['a', 'c'])
    expect(S.active.entries[0].group).toBeUndefined()
  })

  it('preserves valid superset groups while dissolving a lone sg tag on removeExercise', () => {
    const S = withActive([
      { ...plain('a'), group: 'g1' },
      { ...plain('b'), group: 'g1' },
      { ...plain('c'), group: 'g2' },
      { ...plain('d'), group: 'g2' },
    ])
    expect(act(S, { type: 'removeExercise', entry: 0 }).ok).toBe(true)
    expect(S.active.entries.map(e => [e.id, e.group])).toEqual([
      ['b', undefined],
      ['c', 'g2'],
      ['d', 'g2'],
    ])
  })

  it('leaves an empty, coherent workout when the last exercise goes', () => {
    const S = withActive([plain('a')])
    act(S, { type: 'removeExercise', entry: 0 })
    expect(S.active.entries).toHaveLength(0)
    expect(S.active.cur).toBe(0)
  })
})

describe('replacing an Exercise', () => {
  const replace = (S, entry, exId, target) => act(S, { type: 'replaceExercise', entry, exId, target })

  it('replaces in place and moves the cursor to it', () => {
    const S = withActive([
      { id: 'ex0', sets: [{ weight: 40, r: 10, done: true }] },
      { id: 'ex1', sets: [{ weight: 50, r: 8, done: true }] },
      { id: 'ex2', sets: [{ weight: 60, r: 6, done: false }] },
    ])
    expect(replace(S, 1, '0025', { sets: 3, reps: 8, weight: 70 }).ok).toBe(true)
    expect(ids(S)).toEqual(['ex0', '0025', 'ex2'])
    expect(S.active.cur).toBe(1)
  })

  it('takes over the outgoing Superset group, and has none when the outgoing had none', () => {
    const S = withActive([{ id: 'ex0', group: 'sg-pair-1', sets: [] }, { id: 'ex1', group: 'sg-pair-1', sets: [] }, { id: 'ex2', sets: [] }])
    replace(S, 0, '0025', { sets: 2 })
    expect(S.active.entries[0].group).toBe('sg-pair-1')
    replace(S, 2, '0026', { sets: 2 })
    expect(S.active.entries[2].group).toBeUndefined()
  })

  it('dissolves an orphaned Superset tag on the replaced Entry', () => {
    const S = withActive([{ id: 'ex0', group: 'sg-lone', sets: [] }, { id: 'ex1', sets: [] }])
    replace(S, 0, '0025', { sets: 2 })
    expect(S.active.entries[0].group).toBeUndefined()
  })

  it('carries none of the outgoing Entry\'s progress flags', () => {
    const S = withActive([{ id: 'ex0', asked: true, hw: 3, topW: 85, sets: [{ weight: 85, r: 5, done: true }] }])
    replace(S, 0, '0025', { sets: 3, reps: 10, weight: 60 })
    expect(S.active.entries[0].asked).toBeUndefined()
    expect(S.active.entries[0].hw).toBeUndefined()
    expect(S.active.entries[0].topW).toBeUndefined()
  })

  it('seeds a Routine workout\'s replacement from its progression stream and leaves the Routine alone', () => {
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: 'old-lift', sets: 3, reps: 8, weight: 40 }, { id: '0025', sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 }] }]
    S.workouts = [{
      date: '2026-08-10', routineId: 'r1',
      entries: [{ id: '0025', sets: [{ weight: 50, r: 8, done: true }, { weight: 50, r: 8, done: true }, { weight: 50, r: 8, done: true }], target: { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 } }],
    }]
    S.active = { id: 'a1', routineId: 'r1', cur: 0, entries: [{ id: 'old-lift', sets: [{ weight: 40, r: 8, done: true }] }] }
    const routineSnapshot = clone(S.routines)
    replace(S, 0, '0025', { sets: 3, reps: 8, weight: 50, prog: 'linear', inc: 2.5 })
    const replaced = S.active.entries[0]
    expect(replaced.id).toBe('0025')
    expect(replaced.plan.kind).toBe('up')
    expect(replaced.sets[0].weight).toBe(52.5)
    expect(S.routines).toEqual(routineSnapshot)
  })

  it('seeds a Freestyle workout\'s replacement from history, with no Prescription', () => {
    const S = blankProfile()
    S.workouts = [{ date: '2026-08-10', entries: [{ id: '0025', sets: [{ weight: 65, r: 10, done: true }, { weight: 65, r: 10, done: true }] }] }]
    S.active = { id: 'a2', routineId: null, cur: 0, entries: [{ id: 'other', sets: [{ weight: 20, r: 12, done: false }] }] }
    replace(S, 0, '0025', { sets: 2 })
    expect(S.active.entries[0].plan).toBeNull()
    expect(S.active.entries[0].sets[0]).toMatchObject({ weight: 65, r: 10 })
  })

  it('refuses a missing Entry, a missing exercise or a missing Active workout', () => {
    const S = withActive([{ id: 'ex0', sets: [] }])
    for (const [entry, exId] of [[-1, '0025'], [5, '0025'], [0, ''], [0, null]]) {
      expect(replace(S, entry, exId).ok).toBe(false)
    }
    expect(replace({ schemaVersion: SCHEMA_VERSION, active: null }, 0, '0025').ok).toBe(false)
    expect(replace({ schemaVersion: SCHEMA_VERSION, active: { entries: 'not-array' } }, 0, '0025').ok).toBe(false)
    expect(ids(S)).toEqual(['ex0'])
  })

  it('drops the outgoing note, and keeps a note typed for the replacement', () => {
    const noted = () => withActive([{ id: '0025', notes: 'Old note', target: { sets: 3, reps: 8, weight: 80, notes: 'Old note' }, sets: [{ weight: 80, r: 8, done: true }] }])
    const S = noted()
    replace(S, 0, '0027', { sets: 3, reps: 12, weight: 20 })
    expect(S.active.entries[0].notes).toBeUndefined()
    expect(S.active.entries[0].target.notes).toBeUndefined()

    const T = noted()
    replace(T, 0, '0027', { sets: 3, reps: 12, weight: 20, notes: 'Newly typed cue in exConfigSheet' })
    expect(T.active.entries[0].notes).toBe('Newly typed cue in exConfigSheet')
    expect(T.active.entries[0].target.notes).toBe('Newly typed cue in exConfigSheet')

    const U = noted()
    replace(U, 0, '0027', { sets: 3, notes: '   ' })
    expect(U.active.entries[0].notes).toBeUndefined()
    expect(U.active.entries[0].target.notes).toBeUndefined()
  })
})

describe('reordering Exercises', () => {
  const move = (S, entry, dir) => act(S, { type: 'moveExercise', entry, dir }).ok

  it('moves up and down within bounds, and the cursor follows the moved Entry', () => {
    const S = withActive([{ id: 'ex0' }, { id: 'ex1' }, { id: 'ex2' }], { cur: 1 })
    expect(move(S, 0, -1)).toBe(false)
    expect(move(S, 2, 1)).toBe(false)
    expect(move(S, 1, -1)).toBe(true)
    expect(ids(S)).toEqual(['ex1', 'ex0', 'ex2'])
    expect(S.active.cur).toBe(0)
    expect(move(S, 0, 1)).toBe(true)
    expect(ids(S)).toEqual(['ex0', 'ex1', 'ex2'])
    expect(S.active.cur).toBe(1)
  })

  it('puts the cursor on the moved Entry wherever it was before', () => {
    const S = withActive([{ id: 'a' }, { id: 'b' }, { id: 'c' }], { cur: 2 })
    move(S, 0, 1)
    expect(ids(S)).toEqual(['b', 'a', 'c'])
    expect(S.active.cur).toBe(1)
    move(S, 2, -1)
    expect(ids(S)).toEqual(['b', 'c', 'a'])
    expect(S.active.cur).toBe(1)
  })

  it('refuses a bad index or direction, or no Active workout', () => {
    const S = withActive([{ id: 'a' }])
    expect(move({ schemaVersion: SCHEMA_VERSION }, 0, 1)).toBe(false)
    expect(move({ schemaVersion: SCHEMA_VERSION, active: null }, 0, 1)).toBe(false)
    for (const [entry, dir] of [[-1, 1], [5, 1], [0, 0], [0, 2], ['0', 1], [0, '1']]) {
      expect(move(S, entry, dir), `${entry},${dir}`).toBe(false)
    }
  })

  it('keeps a Superset through a swap inside it, and dissolves it when a move splits it', () => {
    const S = withActive([{ id: 'bench', group: 'sg-pair' }, { id: 'row', group: 'sg-pair' }, { id: 'squat' }])
    move(S, 0, 1)
    expect(S.active.entries.map(e => [e.id, e.group])).toEqual([['row', 'sg-pair'], ['bench', 'sg-pair'], ['squat', undefined]])
    move(S, 1, 1)
    expect(S.active.entries.map(e => [e.id, e.group])).toEqual([['row', undefined], ['squat', undefined], ['bench', undefined]])
  })

  it('preserves adjacent superset groups while dissolving split sg tags on moveExercise', () => {
    const S = withActive([
      { id: 'a', group: 'g1' },
      { id: 'b', group: 'g1' },
      { id: 'x' },
      { id: 'c', group: 'g2' },
      { id: 'd', group: 'g2' },
    ])
    expect(act(S, { type: 'moveExercise', entry: 3, dir: 1 }).ok).toBe(true)
    expect(S.active.entries.map(e => [e.id, e.group])).toEqual([
      ['a', 'g1'],
      ['b', 'g1'],
      ['x', undefined],
      ['d', 'g2'],
      ['c', 'g2'],
    ])
    expect(act(S, { type: 'moveExercise', entry: 1, dir: 1 }).ok).toBe(true)
    expect(S.active.entries.map(e => [e.id, e.group])).toEqual([
      ['a', undefined],
      ['x', undefined],
      ['b', undefined],
      ['d', 'g2'],
      ['c', 'g2'],
    ])
  })

  it('carries performed sets and every Entry field along unchanged', () => {
    const entry0 = {
      id: '0025', asked: true, hw: 2, topW: 80, target: { sets: 3, reps: 8, weight: 80 },
      sets: [{ weight: 80, r: 8, done: true, phase: 'work', rir: 2 }, { weight: 80, r: 8, done: true, phase: 'work', rir: 1 }, { weight: 80, r: 6, done: false, phase: 'work' }],
    }
    const entry1 = { id: '0043', target: { sets: 2, reps: 10, weight: 100 }, sets: [{ weight: 100, r: 10, done: false, phase: 'work' }, { weight: 100, r: 10, done: false, phase: 'work' }] }
    const S = withActive([clone(entry0), clone(entry1)])
    move(S, 0, 1)
    expect(S.active.entries).toEqual([entry1, entry0])
  })
})

describe('exercise notes', () => {
  it('edits the session note without touching the Routine note it started from', () => {
    const S = withActive([{ id: '0025', notes: 'Initial note', target: { sets: 3, reps: 8, weight: 80, notes: 'Baseline routine note' }, sets: [{ weight: 80, r: 8, done: false }] }])
    expect(act(S, { type: 'note', entry: 0, text: '  Adjusted seat to pin 6  ' }).ok).toBe(true)
    expect(S.active.entries[0].notes).toBe('Adjusted seat to pin 6')
    expect(S.active.entries[0].target.notes).toBe('Baseline routine note')
    act(S, { type: 'note', entry: 0, text: '   ' })
    expect('notes' in S.active.entries[0]).toBe(false)
    expect(S.active.entries[0].target.notes).toBe('Baseline routine note')
    expect(act(S, { type: 'note', entry: 99, text: 'note' }).ok).toBe(false)
    expect(act({ schemaVersion: SCHEMA_VERSION, active: null }, { type: 'note', entry: 0, text: 'note' }).ok).toBe(false)
  })
})

describe('finishing a workout', () => {
  it('logs the Workout, finds Records (a first session is none), writes no Records list or weight cache, and ends the Active workout', () => {
    const S = withActive([
      { id: 'ex1', sets: [{ weight: 90, r: 5, done: true }], target: { sets: 1, reps: 5 }, topW: 90 },
      { id: 'ex2', sets: [{ weight: 40, r: 10, done: true }], target: { sets: 1, reps: 10 } },
    ])
    S.workouts = [{ date: '2026-08-10', start: 1, entries: [{ id: 'ex1', sets: [{ weight: 80, r: 5, done: true }] }] }]
    S.exWeights = { old: { weight: 5, date: '2026-01-01' } }
    const { result } = act(S, { type: 'finish' })
    expect(result.prs).toEqual(['ex1'])
    expect(S.workouts).toHaveLength(2)
    expect(S.active).toBeNull()
    expect(result.workout.unit).toBe('kg')
    expect(S.exWeights).toEqual({ old: { weight: 5, date: '2026-01-01' } })
    expect('prs' in result.workout).toBe(false)
    expect(result.workout.vol).toBeUndefined()
    expect(tonnage({ unit: 'kg' }, result.workout)).toBe(90 * 5 + 40 * 10)
  })

  it('returns a copy of the finished Workout, never the node in the Training log', () => {
    const S = withActive([
      { id: 'ex1', sets: [{ weight: 90, r: 5, done: true }], target: { sets: 1, reps: 5 } },
    ])
    const workout = finished(S)
    expect(workout).toEqual(S.workouts[0])
    expect(workout).not.toBe(S.workouts[0])
    workout.name = 'Edited'
    workout.entries[0].target.reps = 99
    workout.entries[0].sets[0].weight = 999
    expect(S.workouts[0]).toMatchObject({
      name: 'Freestyle',
      entries: [{ target: { reps: 5 }, sets: [{ weight: 90 }] }],
    })
  })

  it('lands the finished Workout in the Training log order: date, then start', () => {
    const S = withActive([{ id: 'ex1', sets: [{ weight: 90, r: 5, done: true }], target: { sets: 1, reps: 5 } }], {
      id: 'active-early', date: '2026-08-10', start: 500,
    })
    S.workouts = [
      { id: 'next-day', date: '2026-08-11', start: 1, entries: [] },
      { id: 'same-day-late', date: '2026-08-10', start: 900, entries: [] },
      { id: 'previous-day', date: '2026-08-09', start: 1, entries: [] },
    ]
    act(S, { type: 'finish' })
    expect(S.workouts.map(w => w.id)).toEqual(['previous-day', 'active-early', 'same-day-late', 'next-day'])
  })

  it('logs the Workout record and leaves out Entries with nothing performed', () => {
    const S = withActive([
      { id: '0025', sets: [{ done: true, weight: 60, r: 8 }], topW: 60, target: { sets: 1, reps: 8 } },
      { id: 'empty', sets: [{ done: false, weight: 0, r: 0 }] },
    ], { id: 'active-1', date: '2026-08-08', routineId: 'routine-1', name: 'Push', bw: 80 })
    const w = finished(S)
    expect(w).toEqual({
      id: 'active-1', date: '2026-08-08', start: 1000, end: w.end, routineId: 'routine-1', name: 'Push', bw: 80,
      unit: 'kg',
      entries: [{ id: '0025', prescribed: null, plan: { kind: 'up', weight: 62.5 }, sets: [{ done: true, weight: 60, r: 8 }], target: { sets: 1, reps: 8 } }],
    })
    expect(typeof w.end).toBe('number')
  })

  it('writes no topW, even for a resumed Entry that carries one', () => {
    const w = finished(withActive([
      { id: 'new', sets: [{ done: true, weight: 60, r: 8 }] },
      { id: 'legacy', sets: [{ done: true, weight: 60, r: 8 }], topW: 65 },
    ]))
    expect('topW' in w.entries[0]).toBe(false)
    expect('topW' in w.entries[1]).toBe(false)
  })

  it('keeps a muscle snapshot of a custom exercise, and none of a catalogue one', () => {
    const w = finished({ ...withActive([
      { id: '0025', sets: [{ done: true, weight: 60, r: 8 }] },
      { id: 'c-custom', sets: [{ done: true, weight: 20, r: 8 }] },
    ]), customEx: [{ id: 'c-custom', name: 'Custom lift', custom: true }] })
    expect(w.entries[0]).not.toHaveProperty('muscleSnapshot')
    expect(w.entries[1].muscleSnapshot).toMatchObject({ name: 'Custom lift' })
  })

  it('keeps each Entry note, trimmed, and none for a blank one', () => {
    const w = finished(withActive([
      { id: '0025', notes: '  Right shoulder felt tight on set 2  ', sets: [{ done: true, weight: 80, r: 8 }] },
      { id: '0026', notes: '   ', sets: [{ done: true, weight: 50, r: 10 }] },
      { id: '0027', sets: [{ done: true, weight: 20, r: 12 }] },
    ]))
    expect(w.entries[0].notes).toBe('Right shoulder felt tight on set 2')
    expect(w.entries[1]).not.toHaveProperty('notes')
    expect(w.entries[2]).not.toHaveProperty('notes')
  })

  describe('Routine sync', () => {
    const pushDay = ex => [{ id: 'routine-push', name: 'Push Day', ex }]
    const fromRoutine = (routineId, entries) => withActive(entries, { id: 'active-1', date: '2026-10-29', routineId, name: 'Push Day' })
    const fiveSets = n => Array.from({ length: n }, () => ({ weight: 80, r: 5, done: true }))

    it('carries the diff when the session changed its Routine', () => {
      const S = fromRoutine('routine-push', [
        { id: '0025', sets: fiveSets(4), target: { sets: 3, reps: 5 } },
        { id: '0026', sets: [{ weight: 30, r: 10, done: true }], target: { sets: 1, reps: 10 } },
      ])
      S.routines = pushDay([{ id: '0025', sets: 3 }])
      const { routineSync } = act(S, { type: 'finish' }).result
      expect(routineSync).toMatchObject({ hasDiff: true, routineId: 'routine-push', routineName: 'Push Day', workoutId: 'active-1' })
      expect(routineSync.changes.length).toBeGreaterThan(0)
      expect(routineSync).not.toHaveProperty('syncedEx')
      expect(S.active).toBeNull()
    })

    it('reports a replacement and a reorder as change items naming exercise ids, not English text', () => {
      const S = fromRoutine('routine-push', [
        { id: '0027', sets: fiveSets(3), target: { sets: 3 } },
        { id: '0099', sets: fiveSets(3), target: { sets: 3 } },
        { id: '0025', sets: fiveSets(3), target: { sets: 3 } },
      ])
      S.routines = pushDay([{ id: '0025', sets: 3 }, { id: '0026', sets: 3 }, { id: '0027', sets: 3 }])
      expect(act(S, { type: 'finish' }).result.routineSync.changes).toEqual([
        { kind: 'replaced', ids: ['0026', '0099'] },
        { kind: 'reordered', ids: [] },
      ])
    })

    it('reports a new Superset and an unlinked one as change items naming their members', () => {
      const S = fromRoutine('routine-push', [
        { id: '0025', group: 'a', sets: fiveSets(3), target: { sets: 3 } },
        { id: '0026', group: 'a', sets: fiveSets(3), target: { sets: 3 } },
        { id: '0027', sets: fiveSets(3), target: { sets: 3 } },
        { id: '0028', sets: fiveSets(3), target: { sets: 3 } },
      ])
      S.routines = pushDay([{ id: '0025', sets: 3 }, { id: '0026', sets: 3 }, { id: '0027', group: 'b', sets: 3 }, { id: '0028', group: 'b', sets: 3 }])
      expect(act(S, { type: 'finish' }).result.routineSync.changes).toEqual([
        { kind: 'superset', ids: ['0025', '0026'] },
        { kind: 'unlinkedSuperset', ids: ['0027', '0028'] },
      ])
    })

    it('carries none when the session matched its Routine exactly', () => {
      const S = fromRoutine('routine-push', [{ id: '0025', sets: fiveSets(3), target: { sets: 3, reps: 5 } }])
      S.routines = pushDay([{ id: '0025', sets: 3, reps: 5 }])
      expect(act(S, { type: 'finish' }).result.routineSync).toBeNull()
    })

    it('carries none for a Freestyle workout', () => {
      const S = fromRoutine(null, [{ id: '0025', sets: fiveSets(1), target: { sets: 1, reps: 5 } }])
      S.routines = pushDay([{ id: '0025', sets: 3 }])
      expect(act(S, { type: 'finish' }).result.routineSync).toBeNull()
    })

    it('carries none when the Routine has since been deleted', () => {
      const S = fromRoutine('deleted-routine', [{ id: '0025', sets: fiveSets(1), target: { sets: 1, reps: 5 } }])
      expect(act(S, { type: 'finish' }).result.routineSync).toBeNull()
    })
  })
})

describe('activeWorkoutView', () => {
  const work = (done = false) => ({ weight: 50, r: 8, done })
  const warm = (done = false) => ({ weight: 20, r: 8, done, phase: 'warmup' })
  const entry = (id, sets, extra = {}) => ({ id, target: { reps: 8, weight: 50 }, sets, ...extra })

  it('reads a Superset as one Step', () => {
    const view = activeWorkoutView({
      cur: 1,
      entries: [entry('a', [work()]), entry('b', [work()], { group: 's1' }), entry('c', [work()], { group: 's1' }), entry('d', [work()])],
    })
    expect(view.steps.map(s => s.entries)).toEqual([[0], [1, 2], [3]])
    expect(view.stepIdx).toBe(1)
    expect(view.step.entries).toEqual([1, 2])
  })

  it('counts Work sets only, per Step and for the Session', () => {
    const view = activeWorkoutView({
      cur: 0,
      entries: [entry('a', [warm(true), work(true), work()]), entry('b', [warm(true), work(true)])],
    })
    expect(view.steps.map(({ done, total }) => ({ done, total }))).toEqual([{ done: 1, total: 2 }, { done: 1, total: 1 }])
    expect(view.progress).toEqual({ done: 2, total: 3, remaining: 1, exDone: 1, exTotal: 2, allDone: false })
  })

  it('marks each Entry that has any performed set, warm-ups included', () => {
    const view = activeWorkoutView({ cur: 0, entries: [entry('a', [work()]), entry('b', [warm(true), work()]), entry('c', [work(true)])] })
    expect(view.hasPerformed).toEqual([false, true, true])
  })

  it('gates Finish: empty, warm-ups only, early, complete', () => {
    const gate = entries => activeWorkoutView({ cur: 0, entries }).finishGate
    expect(gate([entry('a', [warm(), work()])])).toBe('empty')
    expect(gate([entry('a', [warm(true), work()])])).toBe('warmups-only')
    expect(gate([entry('a', [work(true), work()]), entry('b', [work()])])).toBe('early')
    expect(gate([entry('a', [warm(), work(true)])])).toBe('complete')
  })

  it('reads a Freestyle workout with no Entries as an empty view', () => {
    const view = activeWorkoutView({ cur: 0, entries: [] })
    expect(view.steps).toEqual([])
    expect(view.step).toBe(null)
    expect(view.nextEntry).toBe(null)
    expect(view.progress).toEqual({ done: 0, total: 0, remaining: 0, exDone: 0, exTotal: 0, allDone: false })
    expect(view.finishGate).toBe('empty')
  })

  it('counts done/total Work sets per Entry for the reorder list', () => {
    const view = activeWorkoutView({ cur: 0, entries: [entry('a', [warm(true), work(true), work()]), entry('b', [])] })
    expect(view.entryProgress).toEqual([{ done: 1, total: 2 }, { done: 0, total: 0 }])
  })
})

describe('act', () => {
  const work = (done = false) => ({ weight: 50, r: 8, done })
  const entry = (id, sets, extra = {}) => ({ id, target: { reps: 8, weight: 50 }, sets, ...extra })
  const profile = (entries, cur = 0) => ({ schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], workouts: [], active: { id: 'a1', date: '2026-11-16', start: 1, name: 'Push', cur, entries } })
  const types = res => res.effects.map(e => e.type)

  it('rests after a lone set while Work sets are left, and plays the set sound', () => {
    const S = profile([entry('a', [work(), work()])])
    const res = act(S, { type: 'toggle', entry: 0, set: 0 })
    expect(res.ok).toBe(true)
    expect(types(res)).toEqual(['sound:set', 'rest:start'])
    expect(S.active.entries[0].sets[0].done).toBe(true)
  })

  it('rests after a Superset round, moving to the first Entry again', () => {
    const S = profile([entry('a', [work(), work()], { group: 's1' }), entry('b', [work(), work()], { group: 's1' }), entry('c', [work()])])
    expect(types(act(S, { type: 'toggle', entry: 0, set: 0 }))).toEqual(['sound:set'])
    expect(S.active.cur).toBe(1)
    expect(types(act(S, { type: 'toggle', entry: 1, set: 0 }))).toEqual(['sound:set', 'rest:start'])
  })

  it('does not rest after the last set, and asks to open the finish sheet', () => {
    const S = profile([entry('a', [work(true), work()])])
    expect(types(act(S, { type: 'toggle', entry: 0, set: 1 }))).toEqual(['sound:set', 'open-finish', 'rest:stop'])
  })

  it('unchecking a set plays nothing and starts no rest', () => {
    const S = profile([entry('a', [work(true), work()])])
    expect(act(S, { type: 'toggle', entry: 0, set: 0 }).effects).toEqual([])
  })

  it('notices a logged cardio or timed exercise when another follows', () => {
    const cardio = profile([{ id: 'x', target: { mode: 'cardio', min: 20 }, sets: [{ min: 20, done: false }] }, entry('a', [work()])])
    expect(act(cardio, { type: 'toggle', entry: 0, set: 0 }).effects).toContainEqual({ type: 'notice', notice: 'cardio' })
    const timed = profile([{ id: 'y', target: { mode: 'time', sec: 45 }, sets: [{ sec: 45, done: false }] }, entry('a', [work()])])
    expect(act(timed, { type: 'toggle', entry: 0, set: 0 }).effects).toContainEqual({ type: 'notice', notice: 'timed' })
  })

  it('begins a workout and stops any rest or hold left running', () => {
    const S = { schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 2, reps: 8, weight: 50 }] }], workouts: [], active: null }
    const res = act(S, { type: 'begin', routineId: 'r1', bw: 80 })
    expect(res.ok).toBe(true)
    expect(types(res)).toEqual(['rest:stop', 'hold:stop'])
    expect(S.active.name).toBe('Push')
    expect(S.active.bw).toBe(80)
    expect(S.active.entries).toHaveLength(1)
  })

  it('refuses to begin over an Active workout with performed sets, and leaves it alone', () => {
    const S = profile([entry('a', [work(true)])])
    const before = JSON.parse(JSON.stringify(S.active))
    const res = act(S, { type: 'begin', routineId: null })
    expect(res).toEqual({ ok: false, effects: [] })
    expect(S.active).toEqual(before)
  })

  it('begins over an Active workout with nothing performed', () => {
    const S = profile([entry('a', [work()])])
    expect(act(S, { type: 'begin', routineId: null }).ok).toBe(true)
    expect(S.active.entries).toEqual([])
  })

  it('discards the Active workout and stops the timers', () => {
    const S = profile([entry('a', [work(true)])])
    const res = act(S, { type: 'discard' })
    expect(res.ok).toBe(true)
    expect(types(res)).toEqual(['rest:stop', 'hold:stop'])
    expect(S.active).toBe(null)
  })

  it('finishes into a logged Workout, stops the timers and plays the finish sound', () => {
    const S = profile([entry('a', [work(true), work()]), entry('b', [work()])])
    const res = act(S, { type: 'finish' })
    expect(res.ok).toBe(true)
    expect(types(res)).toEqual(['rest:stop', 'hold:stop', 'sound:finish'])
    expect(S.active).toBe(null)
    expect(S.workouts).toHaveLength(1)
    expect(res.result.workout.entries.map(e => e.id)).toEqual(['a'])
    expect(res.result.prs).toEqual([])
    expect(res.result.routineSync).toBe(null)
  })

  it('carries the Routine sync diff when the session changed its Routine', () => {
    const S = profile([entry('0025', [work(true), work(true), work(true)], { target: { id: '0025', sets: 2, reps: 8, weight: 50 } })])
    S.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 2, reps: 8, weight: 50 }] }]
    S.active.routineId = 'r1'
    const { result } = act(S, { type: 'finish' })
    expect(result.routineSync).toMatchObject({ routineId: 'r1', routineName: 'Push', hasDiff: true })
  })

  it('cannot finish or discard without an Active workout', () => {
    const S = { schemaVersion: SCHEMA_VERSION, routines: [], workouts: [], active: null }
    expect(act(S, { type: 'finish' })).toEqual({ ok: false, effects: [] })
    expect(act(S, { type: 'discard' })).toEqual({ ok: false, effects: [] })
  })

  it('goes to an Entry, kept within the workout, with no effects', () => {
    const S = profile([entry('a', [work()]), entry('b', [work()])])
    expect(act(S, { type: 'goTo', entry: 1 })).toEqual({ ok: true, effects: [] })
    expect(S.active.cur).toBe(1)
    act(S, { type: 'goTo', entry: 9 })
    expect(S.active.cur).toBe(1)
  })

  it('edits sets: a field, adding and removing a set, adding a warm-up', () => {
    const S = profile([entry('a', [work(), work()])])
    expect(act(S, { type: 'editSet', entry: 0, set: 0, field: 'r', value: 6 })).toEqual({ ok: true, effects: [] })
    expect(S.active.entries[0].sets[0].r).toBe(6)
    expect(act(S, { type: 'addSet', entry: 0 }).ok).toBe(true)
    expect(S.active.entries[0].sets).toHaveLength(3)
    expect(act(S, { type: 'removeSet', entry: 0, set: 0 }).ok).toBe(true)
    expect(S.active.entries[0].sets).toHaveLength(2)
    expect(act(S, { type: 'removeSet', entry: 0 }).ok).toBe(true)
    expect(act(S, { type: 'removeSet', entry: 0 }).ok).toBe(false)
    expect(act(S, { type: 'addWarmup', entry: 0 }).ok).toBe(true)
    expect(S.active.entries[0].sets[0].phase).toBe('warmup')
    expect(act(S, { type: 'editSet', entry: 5, set: 0, field: 'r', value: 1 }).ok).toBe(false)
  })

  it('adds an Exercise, returns its Entry and goes to it', () => {
    const S = profile([entry('a', [work()])])
    S.active.routineId = null
    const res = act(S, { type: 'addExercise', exId: '0025', target: { sets: 2 } })
    expect(res.ok).toBe(true)
    expect(res.result).toEqual(S.active.entries[1])
    expect(res.result.id).toBe('0025')
    expect(S.active.cur).toBe(1)
  })

  it('removes an Exercise without asking, and stops a running hold', () => {
    const S = profile([entry('a', [work(true)]), entry('b', [work()])], 1)
    const res = act(S, { type: 'removeExercise', entry: 0 })
    expect(res).toEqual({ ok: true, effects: [{ type: 'hold:stop' }] })
    expect(S.active.entries.map(e => e.id)).toEqual(['b'])
    expect(S.active.cur).toBe(0)
  })

  it('stops a running hold through the hold:stop effect, and refuses with no Active workout', () => {
    const S = profile([entry('a', [work(true)])])
    expect(act(S, { type: 'stopHold' })).toEqual({ ok: true, effects: [{ type: 'hold:stop' }] })
    expect(S.active.entries[0].sets[0].done).toBe(true)
    expect(act({ ...S, active: null }, { type: 'stopHold' })).toEqual({ ok: false, effects: [] })
  })

  it('replaces and moves an Exercise without asking', () => {
    const S = profile([entry('a', [work(true)]), entry('b', [work()])])
    expect(act(S, { type: 'replaceExercise', entry: 0, exId: '0025', target: { sets: 1 } }).ok).toBe(true)
    expect(S.active.entries[0].id).toBe('0025')
    expect(act(S, { type: 'moveExercise', entry: 0, dir: 1 }).ok).toBe(true)
    expect(S.active.entries.map(e => e.id)).toEqual(['b', '0025'])
    expect(act(S, { type: 'moveExercise', entry: 1, dir: 1 }).ok).toBe(false)
  })

  it('writes and clears an exercise note', () => {
    const S = profile([entry('a', [work()])])
    act(S, { type: 'note', entry: 0, text: '  grip wide ' })
    expect(S.active.entries[0].notes).toBe('grip wide')
    act(S, { type: 'note', entry: 0, text: '' })
    expect(S.active.entries[0]).not.toHaveProperty('notes')
  })

  it('pairs two Entries into one Step and unpairs them', () => {
    const S = profile([entry('a', [work()]), entry('b', [work()])])
    expect(act(S, { type: 'pair', first: 0, second: 1 }).ok).toBe(true)
    expect(activeWorkoutView(S.active).steps.map(s => s.entries)).toEqual([[0, 1]])
    expect(act(S, { type: 'unpair', entry: 0 }).ok).toBe(true)
    expect(activeWorkoutView(S.active).steps.map(s => s.entries)).toEqual([[0], [1]])
  })
  describe('timed holds', () => {
    const hold = (sec = 30) => ({ id: '0001', target: { mode: 'time', sec, sets: 2 }, sets: [{ sec, done: false }, { sec, done: false }] })
    const holdRefOf = res => res.effects.find(e => e.type === 'hold:start').ref

    it('starts a hold on a set with its seconds and the exercise name', () => {
      const S = profile([hold(30)])
      const res = act(S, { type: 'startHold', entry: 0, set: 1 })
      expect(res.ok).toBe(true)
      expect(res.effects).toEqual([{ type: 'hold:start', sec: 30, label: '3/4 sit-up', ref: expect.anything() }])
    })

    it('completes a hold by logging its time on the set and checking it, with the toggle\'s effects', () => {
      const S = profile([hold(30)])
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
      const res = act(S, { type: 'completeHold', ref, elapsed: 28 })
      expect(res.ok).toBe(true)
      expect(S.active.entries[0].sets.map(s => [s.sec, !!s.done])).toEqual([[28, true], [30, false]])
      expect(types(res)).toEqual(['sound:set', 'rest:start'])
    })

    it('logs the time on a set already performed without unchecking it', () => {
      const S = profile([hold(30)])
      S.active.entries[0].sets[0].done = true
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
      const res = act(S, { type: 'completeHold', ref, elapsed: 40 })
      expect(res).toEqual({ ok: true, effects: [] })
      expect(S.active.entries[0].sets[0]).toMatchObject({ sec: 40, done: true })
    })

    it('lands on the held set when a warm-up is added mid-hold', () => {
      const S = profile([hold(30)])
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
      act(S, { type: 'addWarmup', entry: 0 })
      act(S, { type: 'completeHold', ref, elapsed: 30 })
      expect(S.active.entries[0].sets.map(s => [isWarmupRow(s), !!s.done])).toEqual([
        [true, false],
        [false, true],
        [false, false],
      ])
    })

    it('never writes a hold left over from a discarded workout into the next one', () => {
      const S = profile([hold(30)])
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
      act(S, { type: 'discard' })
      S.routines = [{ id: 'core', name: 'Core', ex: [{ id: '0001', mode: 'time', sec: 60, sets: 2, prog: 'off' }] }]
      act(S, { type: 'begin', routineId: 'core' })
      expect(act(S, { type: 'completeHold', ref, elapsed: 30 })).toEqual({ ok: false, effects: [] })
      expect(S.active.entries[0].sets.map(s => [s.sec, !!s.done])).toEqual([[60, false], [60, false]])
    })

    it('logs nothing when the held set is removed mid-hold', () => {
      const S = profile([hold(30)])
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 1 }))
      act(S, { type: 'removeSet', entry: 0, set: 1 })
      expect(act(S, { type: 'completeHold', ref, elapsed: 30 })).toEqual({ ok: false, effects: [] })
      expect(S.active.entries[0].sets.map(s => [s.sec, !!s.done])).toEqual([[30, false]])
    })

    it('logs nothing when the held Entry is gone', () => {
      const S = profile([hold(30), { ...hold(20), id: '0002' }])
      const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
      act(S, { type: 'removeExercise', entry: 0 })
      expect(act(S, { type: 'completeHold', ref, elapsed: 30 })).toEqual({ ok: false, effects: [] })
      expect(S.active.entries[0].sets.every(s => !s.done)).toBe(true)
    })

    describe('when Entries shift mid-hold', () => {
      const lift = id => ({ id, target: { sets: 1, reps: 5 }, sets: [{ weight: 50, r: 5, done: false }] })
      const untouched = S => S.active.entries.every(e => e.sets.every(s => !s.done))

      it('logs nothing when the held Entry is moved', () => {
        const S = profile([lift('0025'), hold(30)])
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 1, set: 0 }))
        expect(act(S, { type: 'moveExercise', entry: 1, dir: -1 }).effects).toEqual([{ type: 'hold:stop' }])
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 })).toEqual({ ok: false, effects: [] })
        expect(S.active.entries[0].sets.map(s => s.sec)).toEqual([30, 30])
        expect(untouched(S)).toBe(true)
      })

      it('never lands on another Entry of the same exercise swapped into its place', () => {
        const S = profile([hold(30), hold(60)])
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
        act(S, { type: 'moveExercise', entry: 0, dir: 1 })
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 })).toEqual({ ok: false, effects: [] })
        expect(S.active.entries.map(e => e.sets[0].sec)).toEqual([60, 30])
        expect(untouched(S)).toBe(true)
      })

      it('never lands on another Entry of the same exercise when an earlier one is removed', () => {
        const S = profile([lift('0025'), hold(30), hold(60)])
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 1, set: 0 }))
        act(S, { type: 'removeExercise', entry: 0 })
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 })).toEqual({ ok: false, effects: [] })
        expect(S.active.entries.map(e => e.sets[0].sec)).toEqual([30, 60])
        expect(untouched(S)).toBe(true)
      })

      it('logs nothing and stops the hold when an Entry is replaced', () => {
        const S = profile([lift('0025'), hold(30)])
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 1, set: 0 }))
        expect(act(S, { type: 'replaceExercise', entry: 0, exId: '0043' }).effects).toEqual([{ type: 'hold:stop' }])
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 })).toEqual({ ok: false, effects: [] })
        expect(untouched(S)).toBe(true)
      })

      it('still lands the time when an exercise is added mid-hold', () => {
        const S = profile([hold(30)])
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
        act(S, { type: 'addExercise', exId: '0025' })
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 }).ok).toBe(true)
        expect(S.active.entries[0].sets.map(s => [s.sec, !!s.done])).toEqual([[22, true], [30, false]])
      })

      it('completes a hold on an Active workout saved before layouts were counted', () => {
        const S = profile([hold(30)])
        delete S.active.layout
        const ref = holdRefOf(act(S, { type: 'startHold', entry: 0, set: 0 }))
        expect(act(S, { type: 'completeHold', ref, elapsed: 22 }).ok).toBe(true)
      })
    })

    it('stops the hold when the workout is discarded', () => {
      const S = profile([hold(30)])
      act(S, { type: 'startHold', entry: 0, set: 0 })
      expect(types(act(S, { type: 'discard' }))).toContain('hold:stop')
    })

    it('holds 45 seconds when the set has none', () => {
      const S = profile([{ id: '0001', target: { mode: 'time' }, sets: [{ done: false }] }])
      expect(act(S, { type: 'startHold', entry: 0, set: 0 }).effects.find(e => e.type === 'hold:start').sec).toBe(45)
    })
  })
})

const workSet = (done = false) => ({ weight: 50, r: 8, done })
const liftEntry = (id, sets, target = {}) => ({ id, target: { reps: 8, weight: 50, ...target }, sets })

describe('a refused command', () => {
  const live = () => withActive([liftEntry('0025', [workSet(true)]), liftEntry('0026', [workSet()])], { cur: 1 })
  const three = () => withActive([liftEntry('0025', [workSet()]), liftEntry('0026', [workSet()]), liftEntry('0027', [workSet()])])
  const staleRef = { workout: 'a1', layout: 0, entryId: '0025', set: 9 }

  it.each([
    ['begin over logged sets', live, { type: 'begin', routineId: null, bw: 80 }],
    ['discard with no workout', blankProfile, { type: 'discard' }],
    ['finish with no workout', blankProfile, { type: 'finish' }],
    ['toggle a missing set', live, { type: 'toggle', entry: 0, set: 9 }],
    ['editSet on a missing set', live, { type: 'editSet', entry: 0, set: 9, field: 'weight', value: 60 }],
    ['addSet to a missing Entry', live, { type: 'addSet', entry: 9 }],
    ['removeSet of the only set', live, { type: 'removeSet', entry: 1 }],
    ['addWarmup to a missing Entry', live, { type: 'addWarmup', entry: 9 }],
    ['addExercise with no workout', blankProfile, { type: 'addExercise', exId: '0027' }],
    ['removeExercise out of range', live, { type: 'removeExercise', entry: 9 }],
    ['replaceExercise out of range', live, { type: 'replaceExercise', entry: 9, exId: '0027' }],
    ['moveExercise past the end', live, { type: 'moveExercise', entry: 1, dir: 1 }],
    ['note on a missing Entry', live, { type: 'note', entry: 9, text: 'cue' }],
    ['pair with no workout', blankProfile, { type: 'pair', first: 0, second: 1 }],
    ['unpair with no workout', blankProfile, { type: 'unpair', entry: 0 }],
    ['goTo with no workout', blankProfile, { type: 'goTo', entry: 0 }],
    ['startHold on a missing set', live, { type: 'startHold', entry: 0, set: 9 }],
    ['completeHold on a stale ref', live, { type: 'completeHold', ref: staleRef, elapsed: 30 }],
    ['addExercise with no exercise id', live, { type: 'addExercise' }],
    ['addExercise of an unknown exercise', live, { type: 'addExercise', exId: 'no-such-exercise' }],
    ['addExercise of an id the exercise index only inherits', live, { type: 'addExercise', exId: 'constructor' }],
    ['goTo a negative index', live, { type: 'goTo', entry: -1 }],
    ['goTo past the end', live, { type: 'goTo', entry: 2 }],
    ['goTo NaN', live, { type: 'goTo', entry: NaN }],
    ['goTo a non-integer index', live, { type: 'goTo', entry: 0.5 }],
    ['pair with a non-integer index', three, { type: 'pair', first: 'a', second: 1 }],
    ['pair past the end', three, { type: 'pair', first: 2, second: 3 }],
    ['pair before the start', three, { type: 'pair', first: -1, second: 0 }],
    ['pair of non-adjacent Entries', three, { type: 'pair', first: 0, second: 2 }],
    ['pair of an Entry with itself', three, { type: 'pair', first: 1, second: 1 }],
    ['unpair with a non-integer index', three, { type: 'unpair', entry: 0.5 }],
    ['unpair with a non-integer string', three, { type: 'unpair', entry: 'a' }],
    ['unpair a negative index', three, { type: 'unpair', entry: -1 }],
    ['unpair past the end', three, { type: 'unpair', entry: 3 }],
  ])('%s leaves the Profile unchanged and asks for no effects', (_, make, command) => {
    const S = make()
    const before = structuredClone(S)
    expect(act(S, command)).toStrictEqual({ ok: false, effects: [] })
    expect(S).toStrictEqual(before)
  })
})

describe('act checks the Entry and Set a command names, once', () => {
  const live = () => withActive([liftEntry('0025', [workSet(true), workSet()]), liftEntry('0026', [workSet(), workSet()])])
  const commands = {
    goTo: { type: 'goTo', entry: 0 },
    toggle: { type: 'toggle', entry: 0, set: 0 },
    startHold: { type: 'startHold', entry: 0, set: 0 },
    editSet: { type: 'editSet', entry: 0, set: 0, field: 'weight', value: 60 },
    addSet: { type: 'addSet', entry: 0 },
    removeSet: { type: 'removeSet', entry: 0, set: 0 },
    addWarmup: { type: 'addWarmup', entry: 0 },
    removeExercise: { type: 'removeExercise', entry: 0 },
    replaceExercise: { type: 'replaceExercise', entry: 0, exId: '0027' },
    moveExercise: { type: 'moveExercise', entry: 0, dir: 1 },
    note: { type: 'note', entry: 0, text: 'cue' },
    unpair: { type: 'unpair', entry: 0 },
    pair: { type: 'pair', first: 0, second: 1 },
  }
  const refusals = (make, ...cmds) => cmds.map(command => {
    const S = make()
    return { S, before: structuredClone(S), res: act(S, command) }
  })

  it.each(Object.entries(commands))('%s with no Active workout is refused', (_, command) => {
    for (const r of refusals(blankProfile, command)) expect([r.res, r.S]).toStrictEqual([{ ok: false, effects: [] }, r.before])
  })

  it.each(Object.entries(commands).filter(([type]) => type !== 'pair'))('%s on an out-of-range Entry is refused', (_, command) => {
    for (const r of refusals(live, { ...command, entry: 2 }, { ...command, entry: -1 }, { ...command, entry: undefined })) {
      expect([r.res, r.S]).toStrictEqual([{ ok: false, effects: [] }, r.before])
    }
  })

  it('pair with an out-of-range Entry is refused', () => {
    for (const r of refusals(live, { ...commands.pair, second: 2 }, { ...commands.pair, first: -1, second: 0 })) {
      expect([r.res, r.S]).toStrictEqual([{ ok: false, effects: [] }, r.before])
    }
  })

  it.each(['toggle', 'startHold', 'editSet'])('%s on an out-of-range Set is refused', type => {
    for (const r of refusals(live, { ...commands[type], set: 2 }, { ...commands[type], set: -1 }, { ...commands[type], set: undefined })) {
      expect([r.res, r.S]).toStrictEqual([{ ok: false, effects: [] }, r.before])
    }
  })

  it.each(['discard', 'finish', 'addExercise'])('%s with no Active workout is refused', type => {
    for (const r of refusals(blankProfile, { type, exId: '0027' })) expect([r.res, r.S]).toStrictEqual([{ ok: false, effects: [] }, r.before])
  })
})

describe('effects stay small and plain', () => {
  const hold = { id: '0001', target: { mode: 'time', sec: 30, sets: 2 }, sets: [{ sec: 30, done: false }, { sec: 30, done: false }] }
  const live = () => withActive([liftEntry('0025', [workSet(true), workSet()], { rest: 180 }), hold, liftEntry('0026', [workSet()])])
  const holdRef = S => act(S, { type: 'startHold', entry: 1, set: 0 }).effects.find(e => e.type === 'hold:start').ref

  it.each([
    ['begin', () => ({ ...blankProfile(), routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 2, reps: 8, weight: 50 }] }] }), { type: 'begin', routineId: 'r1', bw: 80 }],
    ['discard', live, { type: 'discard' }],
    ['finish', live, { type: 'finish' }],
    ['toggle', live, { type: 'toggle', entry: 0, set: 1 }],
    ['editSet', live, { type: 'editSet', entry: 0, set: 1, field: 'weight', value: 60 }],
    ['addSet', live, { type: 'addSet', entry: 0 }],
    ['removeSet', live, { type: 'removeSet', entry: 0 }],
    ['addWarmup', live, { type: 'addWarmup', entry: 0 }],
    ['addExercise', live, { type: 'addExercise', exId: '0027' }],
    ['removeExercise', live, { type: 'removeExercise', entry: 2 }],
    ['replaceExercise', live, { type: 'replaceExercise', entry: 2, exId: '0027' }],
    ['moveExercise', live, { type: 'moveExercise', entry: 2, dir: -1 }],
    ['note', live, { type: 'note', entry: 0, text: 'cue' }],
    ['pair', live, { type: 'pair', first: 1, second: 2 }],
    ['unpair', live, { type: 'unpair', entry: 0 }],
    ['goTo', live, { type: 'goTo', entry: 2 }],
    ['startHold', live, { type: 'startHold', entry: 1, set: 0 }],
    ['completeHold', live, S => ({ type: 'completeHold', ref: holdRef(S), elapsed: 28 })],
  ])('%s returns effects that survive a JSON round trip', (_, make, command) => {
    const S = make()
    const res = act(S, typeof command === 'function' ? command(S) : command)
    expect(res.ok).toBe(true)
    expect(JSON.parse(JSON.stringify(res.effects))).toStrictEqual(res.effects)
  })
})

describe('a pinned command', () => {
  const two = () => withActive([liftEntry('0025', [workSet(true)]), liftEntry('0026', [workSet()])])

  it('is refused, changing nothing, once the layout has moved', () => {
    const S = two()
    const pin = pinOf(S.active, 0)
    act(S, { type: 'moveExercise', entry: 0, dir: 1 })
    const before = clone(S)
    const commands = [
      { type: 'replaceExercise', entry: 0, exId: '0027' },
      { type: 'note', entry: 0, text: 'x' },
      { type: 'removeExercise', entry: 0 },
      { type: 'pair', first: 0, second: 1 },
      { type: 'unpair', entry: 0 },
    ]
    for (const command of commands) expect(act(S, { ...command, pin }).ok, command.type).toBe(false)
    expect(S).toEqual(before)
  })

  it('is refused when it names another workout', () => {
    const S = two()
    const pin = { ...pinOf(S.active, 0), workout: 'other' }
    expect(act(S, { type: 'note', entry: 0, text: 'x', pin }).ok).toBe(false)
  })

  it('applies as usual while the layout holds, and without a pin', () => {
    const S = two()
    expect(act(S, { type: 'note', entry: 0, text: 'a', pin: pinOf(S.active, 0) }).ok).toBe(true)
    expect(act(S, { type: 'replaceExercise', entry: 1, exId: '0027', pin: pinOf(S.active, 1) }).ok).toBe(true)
    expect(act(S, { type: 'note', entry: 0, text: 'b' }).ok).toBe(true)
    expect(S.active.entries[0].notes).toBe('b')
  })
})

describe('activeEntriesView', () => {
  it('returns [] when there is no Active workout', () => {
    expect(activeEntriesView(null)).toEqual([])
    expect(activeEntriesView(blankProfile())).toEqual([])
  })

  it('returns per-Entry exercise, mode, columns, last workout, best and prospective reading for a reps Entry', () => {
    const S = blankProfile()
    S.workouts = [{
      date: '2026-08-10',
      entries: [{
        id: '0025',
        sets: [{ weight: 60, r: 8, done: true }, { weight: 60, r: 8, done: true }],
        target: { sets: 2, reps: 8, weight: 60 },
      }],
    }]
    S.active = {
      id: 'a1', date: '2026-08-24', start: 1000, routineId: null, name: 'Freestyle', bw: null, unit: 'kg', cur: 0,
      entries: [{
        id: '0025',
        target: { id: '0025', sets: 2, reps: 8, weight: 60, prog: 'linear', inc: 2.5 },
        sets: [{ id: 1, weight: 60, r: 8, done: true }, { id: 2, weight: 60, r: 8, done: true }],
      }],
    }
    const views = activeEntriesView(S)
    expect(views).toHaveLength(1)
    const [v] = views
    expect(v.entry).toBe(S.active.entries[0])
    expect(v.ex.id).toBe('0025')
    expect(v.mode).toBe('reps')
    expect(v.columns.col1.f).toBe('weight')
    expect(v.columns.col2?.f).toBe('r')
    expect(v.last?.date).toBe('2026-08-10')
    expect(v.best).toBe(60)
    expect(v.unit).toBe('kg')
    expect(v.reading?.id).toBe('0025')
    expect(typeof v.milestone).toBe('function')
    expect(v.milestone(0)).toEqual({
      kind: 'hit',
      label: '8/8 reps',
      reps: 8,
      targetReps: 8,
    })
    expect(v.milestone(1)).toEqual({
      kind: 'unlocked',
      label: 'All sets done. 62.5 kg next time.',
      reps: 8,
      targetReps: 8,
      inc: 2.5,
      unit: 'kg',
    })
  })

  it('handles timed and cardio Entries, forcing cardio best to 0', () => {
    const S = withActive([
      { id: '0001', target: { id: '0001', mode: 'time', sec: 45, sets: 1, prog: 'time', inc: 5 }, sets: [{ id: 1, weight: 0, sec: 45, done: true }] },
      { id: 'ex-cardio', target: { id: 'ex-cardio', mode: 'cardio', min: 20, speed: 8 }, sets: [{ id: 2, min: 20, speed: 8, done: false }] },
    ])
    S.workouts = [
      {
        date: '2026-08-10',
        entries: [
          { id: '0001', target: { mode: 'time', sec: 45 }, sets: [{ weight: 10, sec: 45, done: true }] },
          { id: 'ex-cardio', target: { mode: 'cardio', min: 20, speed: 8 }, sets: [{ weight: 15, min: 20, speed: 8, done: true }] },
        ],
      },
    ]
    const [timed, cardio] = activeEntriesView(S)
    expect(timed.mode).toBe('time')
    expect(timed.columns.col1.f).toBe('sec')
    expect(timed.columns.col2).toBeNull()
    expect(timed.last?.date).toBe('2026-08-10')
    expect(timed.reading?.id).toBe('0001')

    expect(cardio.mode).toBe('cardio')
    expect(cardio.columns.col1.f).toBe('min')
    expect(cardio.columns.col2?.f).toBe('speed')
    expect(cardio.best).toBe(0)
    expect(cardio.last?.date).toBe('2026-08-10')
    expect(cardio.reading?.id).toBe('ex-cardio')
  })

  it('shows the Previous session in the slot stream for Run A, with no Routine label', () => {
    const bench = '0025'
    const slot = { id: bench, sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }
    const S = blankProfile()
    S.routines = [
      { id: 'push', name: 'Push Day', ex: [slot] },
      { id: 'pull', name: 'Pull Day', ex: [{ id: bench, sets: 3, reps: 5, weight: 60 }] },
    ]
    const rows = (w, r, n) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
    S.workouts = [
      { id: 'w2', date: '2026-11-02', routineId: 'push', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 95 }, sets: rows(95, 8, 4) }] },
      { id: 'w4', date: '2026-11-04', routineId: 'pull', unit: 'kg', entries: [{ id: bench, target: { sets: 3, reps: 5, weight: 60 }, sets: rows(60, 5, 3) }] },
    ]
    S.active = {
      id: 'a1', date: '2026-11-09', start: 1000, routineId: 'push', name: 'Push Day', bw: null, unit: 'kg', cur: 0,
      entries: [{ id: bench, target: { ...slot }, sets: [{ id: 1, weight: 97.5, r: 8, done: false }] }],
    }
    const [v] = activeEntriesView(S)
    expect(v.last?.date).toBe('2026-11-02')
    expect(v.last?.sets.map(s => [s.weight, s.r])).toEqual([[95, 8], [95, 8], [95, 8], [95, 8]])
    expect(v.last?.otherRoutineName).toBeNull()
  })

  it('shows the Previous session from another Routine for Run B, labelled with that Routine', () => {
    const bench = '0025'
    const slot = { id: bench, sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }
    const S = blankProfile()
    S.routines = [
      { id: 'push', name: 'Push Day', ex: [slot] },
      { id: 'pull', name: 'Pull Day', ex: [{ id: bench, sets: 4, reps: 8, weight: 60 }] },
    ]
    const rows = (w, r, n) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
    S.workouts = [
      { id: 'w2', date: '2026-11-02', routineId: 'push', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 95 }, sets: rows(95, 8, 4) }] },
      { id: 'w4', date: '2026-11-04', routineId: 'pull', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 60 }, sets: rows(60, 5, 4) }] },
    ]
    S.active = {
      id: 'a1', date: '2026-11-09', start: 1000, routineId: 'push', name: 'Push Day', bw: null, unit: 'kg', cur: 0,
      entries: [{ id: bench, target: { ...slot }, sets: [{ id: 1, weight: 60, r: 8, done: false }] }],
    }
    const [v] = activeEntriesView(S)
    expect(v.last?.date).toBe('2026-11-04')
    expect(v.last?.sets.map(s => s.weight)).toEqual([60, 60, 60, 60])
    expect(v.last?.otherRoutineName).toBe('Pull Day')
  })

  it('shows each duplicate slot only its own Entry sets in the Previous session', () => {
    const bench = '0025'
    const top = { id: bench, sets: 3, reps: 5, weight: 100, prog: 'off' }
    const volume = { id: bench, sets: 3, reps: 10, weight: 60, prog: 'off' }
    const S = blankProfile()
    S.routines = [{ id: 'push', name: 'Push Day', ex: [top, volume] }]
    const rows = (w, r) => Array.from({ length: 3 }, () => ({ weight: w, r, done: true }))
    S.workouts = [{
      id: 'w1', date: '2026-11-02', routineId: 'push', unit: 'kg',
      entries: [
        { id: bench, target: { sets: 3, reps: 5, weight: 100 }, sets: rows(100, 5) },
        { id: bench, target: { sets: 3, reps: 10, weight: 60 }, sets: rows(60, 10) },
      ],
    }]
    S.active = {
      id: 'a1', date: '2026-11-09', start: 1000, routineId: 'push', name: 'Push Day', bw: null, unit: 'kg', cur: 0,
      entries: [
        { id: bench, target: { ...top }, sets: [{ id: 1, weight: 100, r: 5, done: false }] },
        { id: bench, target: { ...volume }, sets: [{ id: 2, weight: 60, r: 10, done: false }] },
      ],
    }
    const views = activeEntriesView(S)
    expect(views[0].last?.sets.map(s => s.weight)).toEqual([100, 100, 100])
    expect(views[1].last?.sets.map(s => s.weight)).toEqual([60, 60, 60])
  })

  it('Run A end to end: the rows, the Prescription reason and the line all name the 2 Nov Push session', () => {
    const bench = '0025'
    const rows = (w, r, n) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
    const S = blankProfile()
    S.routines = [
      { id: 'push', name: 'Push Day', ex: [{ id: bench, sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }] },
      { id: 'pull', name: 'Pull Day', ex: [{ id: bench, sets: 3, reps: 5, weight: 60 }] },
    ]
    S.workouts = [
      { id: 'w2', date: '2026-11-02', routineId: 'push', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }, sets: rows(95, 8, 4) }] },
      { id: 'w4', date: '2026-11-04', routineId: 'pull', unit: 'kg', entries: [{ id: bench, target: { sets: 3, reps: 5, weight: 60 }, sets: rows(60, 5, 3) }] },
    ]
    act(S, { type: 'begin', routineId: 'push' })
    expect(S.active.entries[0].sets[0]).toMatchObject({ weight: 97.5, r: 8 })
    expect(S.active.entries[0].plan?.why?.join(' ')).toMatch(/every rep last time/)
    const [v] = activeEntriesView(S)
    expect(v.last?.date).toBe('2026-11-02')
    expect(v.last?.otherRoutineName).toBeNull()
  })

  it('Run B end to end: the rows, the Prescription reason and the labelled line all name the 4 Nov Pull session', () => {
    const bench = '0025'
    const rows = (w, r, n) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
    const S = blankProfile()
    S.routines = [
      { id: 'push', name: 'Push Day', ex: [{ id: bench, sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }] },
      { id: 'pull', name: 'Pull Day', ex: [{ id: bench, sets: 4, reps: 8, weight: 60 }] },
    ]
    S.workouts = [
      { id: 'w2', date: '2026-11-02', routineId: 'push', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 95, prog: 'linear', inc: 2.5 }, sets: rows(95, 8, 4) }] },
      { id: 'w4', date: '2026-11-04', routineId: 'pull', unit: 'kg', entries: [{ id: bench, target: { sets: 4, reps: 8, weight: 60 }, sets: rows(60, 5, 4) }] },
    ]
    act(S, { type: 'begin', routineId: 'push' })
    expect(S.active.entries[0].sets[0]).toMatchObject({ weight: 60, r: 8 })
    expect(S.active.entries[0].plan?.why?.join(' ')).toMatch(/Stay at .*every rep this time/)
    const [v] = activeEntriesView(S)
    expect(v.last?.date).toBe('2026-11-04')
    expect(v.last?.otherRoutineName).toBe('Pull Day')
  })

  it('returns one slice per Entry in order for a superset and an exercise with no history', () => {
    const S = withActive([
      { id: '0025', group: 1, target: { id: '0025', sets: 2, reps: 8, weight: 50 }, sets: [{ id: 1, weight: 50, r: 8, done: false }] },
      { id: '0043', group: 1, target: { id: '0043', sets: 2, reps: 10, weight: 30 }, sets: [{ id: 2, weight: 30, r: 10, done: false }] },
    ])
    const views = activeEntriesView(S)
    expect(views).toHaveLength(2)
    expect(views.map(v => v.ex.id)).toEqual(['0025', '0043'])
    expect(views[0].last).toBeNull()
    expect(views[0].best).toBe(0)
    expect(views[0].reading?.id).toBe('0025')
    expect(views[1].last).toBeNull()
    expect(views[1].best).toBe(0)
    expect(views[1].reading?.id).toBe('0043')
  })
})

describe('beginning and adding through the seam', () => {
  it('names a workout begun with no Routine, or an unknown one, Freestyle', () => {
    const S = blankProfile()
    act(S, { type: 'begin', routineId: null, bw: 80 })
    expect(S.active.name).toBe('Freestyle')
    expect(S.active.routineId).toBeNull()
    expect(S.active.entries).toEqual([])

    const T = blankProfile()
    T.routines = [{ id: 'r1', name: 'Push', ex: [{ id: '0025', sets: 1, reps: 8, weight: 50 }] }]
    act(T, { type: 'begin', routineId: 'missing', bw: 80 })
    expect(T.active.name).toBe('Freestyle')
    expect(T.active.routineId).toBeNull()
    expect(T.active.entries).toEqual([])
  })

  it('prescribes an added Exercise by its own Routine progression when the target names none', () => {
    const S = {
      ...blankProfile(),
      routines: [
        { id: 'other', name: 'Pull', prog: 'linear', ex: [] },
        { id: 'r1', name: 'Push', prog: 'double', ex: [] },
      ],
      active: { id: 'a1', routineId: 'r1', entries: [], cur: 0 },
    }
    const res = act(S, { type: 'addExercise', exId: '0025', target: { sets: 3, reps: 5, weight: 60 } })
    expect(res.effects).toEqual([])
    expect(res.result.plan.policy).toBe('double')
    expect(res.result.sets.map(s => s.weight)).toEqual([60, 60, 60])
  })

  it('copies a Freestyle added Exercise\'s per-set weights from the last session, not the best ever', () => {
    const S = blankProfile()
    S.workouts = [
      { id: 'w-best', date: '2026-08-01', entries: [{ id: '0025', sets: [{ weight: 80, r: 5, done: true }] }] },
      {
        id: 'w-last', date: '2026-08-10',
        entries: [{ id: '0025', sets: [{ weight: 60, r: 10, done: true }, { weight: 50, r: 8, done: true }] }],
      },
    ]
    S.active = { id: 'a1', routineId: null, entries: [], cur: 0 }
    const { result: entry } = act(S, { type: 'addExercise', exId: '0025', target: { sets: 2 } })
    expect(entry.sets.map(s => [s.weight, s.r])).toEqual([[60, 10], [50, 8]])
  })

  it('adds a set and a warm-up from the Target on an Entry with no rows', () => {
    const S = withActive([{ id: 'a', target: { reps: 8, weight: 60 }, sets: [] }])
    act(S, { type: 'addSet', entry: 0 })
    expect(S.active.entries[0].sets[0]).toMatchObject({ weight: 60, r: 8, done: false })

    const T = withActive([{ id: 'a', target: { reps: 8, weight: 60 }, sets: [] }])
    act(T, { type: 'addWarmup', entry: 0 })
    expect(T.active.entries[0].sets[0]).toMatchObject({ weight: 60, r: 8, done: false, phase: 'warmup' })
  })
})

describe('act checks the Profile after every command', () => {
  /** @returns {any} */
  const live = sets => withActive([{ id: BW_EXERCISE, target: {}, sets }])

  it('throws when a command reaches a finished Workout through a shared Entry', () => {
    const S = live([{ id: 's1', weight: 50, r: 8, done: false }])
    S.workouts = [{ id: 'w1', date: '2026-01-01', start: 1, end: 2, entries: S.active.entries }]
    expect(() => act(S, { type: 'editSet', entry: 0, set: 0, field: 'r', value: 9 })).toThrow('Profile invariant broken: finished-workouts-untouched')
  })

  it('checks on a refused command too', () => {
    const S = { ...live([{ id: 's1', weight: 50, r: 8, done: false }]), schemaVersion: 0 }
    expect(() => act(S, { type: 'toggle', entry: 9, set: 0 })).toThrow('Profile invariant broken: schema-version')
  })
})

describe('act refusals and layout pins', () => {
  const plain = id => ({ id, sets: [{ weight: 0, r: 1, done: false }] })

  it('throws a named error for an unknown or missing command', () => {
    const S = withActive([plain('a')])
    expect(() => act(S, { type: 'bogus' })).toThrow('Unknown Active workout command: bogus')
    expect(() => act(S, null)).toThrow('Unknown Active workout command: undefined')
    expect(() => act(S, {})).toThrow('Unknown Active workout command: undefined')
  })

  it('counts each layout change once in the pin a sheet carries', () => {
    const S = withActive([plain('a'), plain('b'), plain('c')])
    expect(pinOf(S.active, 0).layout).toBe(0)
    act(S, { type: 'removeExercise', entry: 2 })
    expect(pinOf(S.active, 0).layout).toBe(1)
    act(S, { type: 'removeExercise', entry: 0 })
    expect(pinOf(S.active, 0).layout).toBe(2)
  })

  it('refuses an edit naming no field and changes nothing', () => {
    const S = withActive([{ id: 'a', sets: [{ weight: 50, r: 5, done: false }] }])
    const before = clone(S)
    expect(act(S, { type: 'editSet', entry: 0, set: 0, value: 60 })).toEqual({ ok: false, effects: [] })
    expect(S).toEqual(before)
  })

  it('removes the named middle set, not the last one', () => {
    const S = withActive([{ id: 'a', sets: [{ weight: 50, r: 5, done: false }, { weight: 60, r: 5, done: false }, { weight: 70, r: 5, done: false }] }])
    expect(act(S, { type: 'removeSet', entry: 0, set: 1 }).ok).toBe(true)
    expect(S.active.entries[0].sets.map(s => s.weight)).toEqual([50, 70])
  })

  it('clears an Entry note when a note command carries no text', () => {
    const S = withActive([{ id: 'a', notes: 'old cue', sets: [{ weight: 50, r: 5, done: false }] }])
    expect(act(S, { type: 'note', entry: 0 }).ok).toBe(true)
    expect('notes' in S.active.entries[0]).toBe(false)
  })
})

describe('toggling edge cases', () => {
  const work = (done = false, w = 80) => ({ weight: w, r: 5, done })

  it('notices a timed Exercise reached under a warm-up', () => {
    const S = withActive([
      { id: 'ex-timed', target: { mode: 'time', sec: 45 }, sets: [{ sec: 20, done: false, phase: 'warmup' }, { sec: 45, done: false }] },
      { id: 'ex2', target: { reps: 5, weight: 80 }, sets: [work()] },
    ])
    const res = act(S, { type: 'toggle', entry: 0, set: 1 })
    expect(res.effects).toContainEqual({ type: 'notice', notice: 'timed' })
  })

  it('opens no finish sheet when a performed warm-up is unticked on a completed last Step', () => {
    const S = withActive([{ id: 'ex1', target: { reps: 5, weight: 80 }, sets: [work(true), { weight: 40, r: 5, done: true, phase: 'warmup' }] }])
    expect(act(S, { type: 'toggle', entry: 0, set: 1 }).effects).toEqual([])
    expect(S.active.entries[0].sets[1].done).toBe(false)
  })

  it('starts no rest and keeps the high-water mark when a set is unticked above it', () => {
    const S = withActive([{ id: 'ex1', target: { reps: 5, weight: 80 }, hw: 1, sets: [work(true), work(true), work(true), work(false)] }])
    expect(act(S, { type: 'toggle', entry: 0, set: 0 }).effects).toEqual([])
    expect(S.active.entries[0].hw).toBe(1)
    expect(S.active.entries[0].sets.map(s => s.done)).toEqual([false, true, true, false])
  })

  it('rests a Superset round for its own duration when the Profile names no Rest duration', () => {
    const lift = (id, rest) => ({
      id, group: 's1',
      target: { reps: 5, weight: 80, ...(rest ? { rest } : {}) },
      sets: [work(), work()],
    })
    const S = withActive([lift('a', 180), lift('b', null)], { cur: 1 })
    delete S.restSec
    act(S, { type: 'toggle', entry: 0, set: 0 })
    expect(act(S, { type: 'toggle', entry: 1, set: 0 }).effects)
      .toContainEqual({ type: 'rest:start', sec: 180 })
  })
})

describe('finishing edge cases', () => {
  const done = { weight: 60, r: 8, done: true }

  it('keeps a Superset group on the finished Entry and no group key without one', () => {
    const S = withActive([
      { id: 'a', group: 'g1', sets: [done] },
      { id: 'b', sets: [done] },
    ])
    const w = finished(S)
    expect(w.entries[0].group).toBe('g1')
    expect('group' in w.entries[1]).toBe(false)
  })

  it('stamps the Active workout unit, else the Profile unit, on the finished Workout', () => {
    const inLb = withActive([{ id: 'a', sets: [done] }], { unit: 'lb' })
    expect(finished(inLb).unit).toBe('lb')

    const noUnit = withActive([{ id: 'a', sets: [done] }])
    delete noUnit.active.unit
    noUnit.unit = 'lb'
    expect(finished(noUnit).unit).toBe('lb')
  })

  it('finishes when the Profile carries no Routine list or no Training log', () => {
    const noRoutines = withActive([{ id: '0025', sets: [done], target: { sets: 1, reps: 8 } }], { routineId: 'r1' })
    delete noRoutines.routines
    const res = act(noRoutines, { type: 'finish' })
    expect(res.ok).toBe(true)
    expect(res.result.routineSync).toBeNull()
    expect(res.result.workout.entries).toHaveLength(1)

    const noLog = withActive([{ id: 'a', sets: [done] }])
    delete noLog.workouts
    act(noLog, { type: 'finish' })
    expect(noLog.workouts.map(w => w.id)).toEqual(['a1'])
  })

  it('finishes a Routine workout whose Routine names no exercises', () => {
    const S = withActive([{ id: '0025', sets: [done], target: { sets: 1, reps: 8 } }], { routineId: 'r1' })
    S.routines = [{ id: 'r1', name: 'Push' }]
    const res = act(S, { type: 'finish' })
    expect(res.ok).toBe(true)
    expect(res.result.routineSync).toBeNull()
    expect(res.result.workout.entries).toHaveLength(1)
  })

  it('diffs the finished workout against the Routine it names, among others', () => {
    const sets = Array.from({ length: 4 }, () => ({ weight: 80, r: 5, done: true }))
    const S = withActive([{ id: '0026', sets, target: { sets: 3, reps: 5 } }], { routineId: 'r2', name: 'Push' })
    S.routines = [
      { id: 'r1', name: 'Pull day', ex: [{ id: '0026', sets: 3 }] },
      { id: 'r2', name: 'Push', ex: [{ id: '0026', sets: 3 }] },
    ]
    const { routineSync } = act(S, { type: 'finish' }).result
    expect(routineSync).toMatchObject({ routineId: 'r2', routineName: 'Push', hasDiff: true })
  })
})

describe('activeWorkoutView edge inputs', () => {
  const entry = id => ({ id, target: { reps: 8, weight: 50 }, sets: [{ weight: 50, r: 8, done: false }] })

  it('reads a missing Active workout as an empty view', () => {
    expect(activeWorkoutView(null)).toMatchObject({
      steps: [], cur: 0, stepIdx: -1, step: null, nextEntry: null, finishGate: 'empty',
    })
    expect(activeWorkoutView({ cur: 0 }).steps).toEqual([])
  })

  it('clamps a cursor past the last Entry and reads no Step before the first', () => {
    expect(activeWorkoutView({ cur: 99, entries: [entry('a'), entry('b')] }).cur).toBe(1)
    expect(activeWorkoutView({ cur: -1, entries: [entry('a'), entry('b')] }).step).toBeNull()
  })
})

describe('activeEntriesView edge inputs', () => {
  it('names the Profile unit and the reps unit in the columns', () => {
    const S = withActive([{ id: '0025', target: { sets: 2, reps: 8, weight: 60 }, sets: [{ id: 1, weight: 60, r: 8, done: false }] }])
    const [v] = activeEntriesView(S)
    expect(v.columns.col1.hd).toBe('Weight (kg)')
    expect(v.columns.col2.unit).toBe('reps')
  })

  it('shows identical duplicate slots their own Entries, in order', () => {
    const bench = '0025'
    const slot = { id: bench, sets: 1, reps: 5, weight: 100, prog: 'off' }
    const S = blankProfile()
    S.routines = [{ id: 'r1', name: 'Push', ex: [slot, slot] }]
    S.workouts = [{
      id: 'w1', date: '2026-11-02', routineId: 'r1', unit: 'kg',
      entries: [
        { id: bench, target: { sets: 1, reps: 5, weight: 100 }, sets: [{ weight: 100, r: 5, done: true }] },
        { id: bench, target: { sets: 1, reps: 5, weight: 100 }, sets: [{ weight: 90, r: 5, done: true }] },
      ],
    }]
    S.active = {
      id: 'a1', date: '2026-11-09', start: 1000, routineId: 'r1', name: 'Push', bw: null, unit: 'kg', cur: 0,
      entries: [
        { id: bench, target: { ...slot }, sets: [{ id: 1, weight: 100, r: 5, done: false }] },
        { id: bench, target: { ...slot }, sets: [{ id: 2, weight: 100, r: 5, done: false }] },
      ],
    }
    const views = activeEntriesView(S)
    expect(views[0].last?.sets.map(s => s.weight)).toEqual([100])
    expect(views[1].last?.sets.map(s => s.weight)).toEqual([90])
  })
})
