import { describe, expect, it } from 'vitest'
import { act } from './active-workout.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

/** @type {any} */
const PLANK = { id: '3544', mode: 'time', sets: 3, sec: 45, weight: 0, bodyweight: true, prog: 'time' }
const PUSH_UP = { id: '0259', mode: 'reps', sets: 3, reps: 10, repsMax: 12, weight: 0, bodyweight: true }

/** @param {Record<string, any>} target */
const profileFor = target => /** @type {any} */ ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg',
  workouts: [],
  active: null,
  routines: [{ id: 'r1', name: 'Core', icon: '', ex: [target] }],
})

/** @param {any} p */
const shown = ({ kind, sec, reps, sets, why }) => ({ kind, sec, reps, sets, why })

/**
 * @param {any} S
 * @param {number} day
 * @param {(set: any, i: number) => void} [perform]
 * @param {string | null} [routineId]
 */
const train = (S, day, perform = () => {}, routineId = 'r1') => {
  act(S, { type: 'begin', routineId })
  if (!routineId) act(S, { type: 'addExercise', exId: S.routines[0].ex[0].id, target: S.routines[0].ex[0] })
  S.active.id = `w${day}`
  S.active.date = `2026-01-${String(day).padStart(2, '0')}`
  S.active.start = day
  S.active.entries[0].sets.forEach((/** @type {any} */ set, /** @type {number} */ i) => {
    set.done = true
    perform(set, i)
  })
  const during = shown(readProspectivePrescription(S.active, S).items[0].prescription)
  const { workout } = /** @type {any} */ (act(S, { type: 'finish' })).result
  const summary = readProspectivePrescription(workout, S).progressionItems()[0]
  act(S, { type: 'begin', routineId: 'r1' })
  const start = shown(S.active.entries[0].plan)
  act(S, { type: 'discard' })
  return { during, summary, start }
}

/** @param {any} S */
const asLoggedBefore = S => {
  S.workouts = structuredClone(S.workouts)
  for (const w of S.workouts) for (const e of w.entries) delete e.prescribed
  return S
}

/** @param {any} S */
const nextStart = S => {
  act(S, { type: 'begin', routineId: 'r1' })
  const { plan } = S.active.entries[0]
  act(S, { type: 'discard' })
  return shown(plan)
}

/** @param {any} S @param {number} days */
const trainDays = (S, days) => Array.from({ length: days }, (_, i) => train(S, i + 1))

describe('a completed session reads the same before and after Finish', () => {
  it('raises a timed hold after every full session', () => {
    const rounds = trainDays(profileFor(PLANK), 6)

    expect(rounds.map(r => [r.during.kind, r.during.sec])).toEqual([['up', 50], ['up', 55], ['up', 60], ['up', 65], ['up', 70], ['up', 75]])
    for (const { during, summary, start } of rounds) {
      expect(during.why).toEqual(['Held every set for the full time — target up by {0}s.', 5])
      expect(shown(summary)).toEqual(during)
      expect(start).toEqual(during)
    }
  })

  it('counts the raise in the summary from the hold the session asked for', () => {
    expect(trainDays(profileFor(PLANK), 3).map(r => r.summary.text)).toEqual(['45s → 50s (+5s)', '50s → 55s (+5s)', '55s → 60s (+5s)'])
  })

  it.each(['linear', 'greyskull', 'double'])('climbs unloaded bodyweight reps and then sets under %s', prog => {
    const rounds = trainDays(profileFor({ ...PUSH_UP, prog }), 5)

    expect(rounds.map(r => [r.during.kind, r.during.reps, r.during.sets])).toEqual([
      ['up', 11, undefined], ['up', 12, undefined], ['up', 10, 4], ['up', 11, 4], ['up', 12, 4],
    ])
    for (const { during, summary, start } of rounds) {
      expect(shown(summary)).toEqual(during)
      expect(start).toEqual(during)
    }
    expect(rounds[2].summary.text).toBe('4 sets (+1 set)')
  })

  it('still says a hold fell short of what the session asked for', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    const { during, summary, start } = train(S, 2, (set, i) => { if (i === 2) set.sec = 45 })

    expect(during).toMatchObject({ kind: 'hold', sec: 50, why: ['Last time came up short — aim for {0}s and build from there.', 50] })
    expect(shown(summary)).toEqual(during)
    expect(start).toEqual(during)
  })

  it('still says bodyweight reps fell short of what the session asked for', () => {
    const S = profileFor({ ...PUSH_UP, prog: 'linear' })
    train(S, 1)
    const { during, summary, start } = train(S, 2, (set, i) => { if (i === 2) set.r = 10 })

    expect(during).toMatchObject({ kind: 'hold', reps: 11, why: ['Bodyweight — same target again until every set is clean.'] })
    expect(shown(summary)).toEqual(during)
    expect(start).toEqual(during)
  })

  it('judges a Freestyle hold against its own Target, since nothing was prescribed', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    const { during, summary, start } = train(S, 2, set => { set.sec = 45 }, null)

    expect(during).toMatchObject({ kind: 'up', sec: 50 })
    expect(shown(summary)).toEqual(during)
    expect(start).toEqual(during)
  })

  it('keeps what the session asked for when the step is edited afterwards', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    S.routines[0].ex[0] = { ...PLANK, inc: 10 }
    const { during, summary, start } = train(S, 2)

    expect(during).toMatchObject({ kind: 'up', sec: 65 })
    expect(shown(summary)).toEqual(during)
    expect(start).toEqual(during)
  })
})

describe('Workouts logged before Entries kept what they were prescribed', () => {
  it.each([
    ['a timed hold', PLANK],
    ['bodyweight reps', { ...PUSH_UP, prog: 'linear' }],
  ])('reads every full session of %s as full', (_, target) => {
    const S = profileFor(target)
    for (let day = 1; day <= 5; day++) {
      const { during } = train(S, day)
      asLoggedBefore(S)
      expect(nextStart(S)).toEqual(during)
      expect(shown(readProspectivePrescription(S.workouts.at(-1), S).progressionItems()[0])).toEqual(during)
    }
  })

  it('still reads a short hold as short', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    train(S, 2, set => { set.sec = 45 })

    expect(nextStart(asLoggedBefore(S))).toMatchObject({ kind: 'hold', sec: 50 })
  })

  it('reads a Freestyle hold against its own Target', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    train(S, 2, set => { set.sec = 45 }, null)

    expect(nextStart(asLoggedBefore(S))).toMatchObject({ kind: 'up', sec: 50 })
  })

  it('sums up a full hold from what it was asked, not from the Target', () => {
    const S = profileFor(PLANK)
    trainDays(S, 3)
    asLoggedBefore(S)
    expect(readProspectivePrescription(S.workouts[2], S).progressionItems()[0].text).toBe('55s → 60s (+5s)')
  })

  it('reads a short hold as short when the old start had raised the hold instead of deloading', () => {
    const S = profileFor(PLANK)
    const short = (/** @type {any} */ set, /** @type {number} */ i) => { set.sec = i === 2 ? 40 : 45 }
    for (let day = 1; day <= 5; day++) train(S, day, short)
    asLoggedBefore(S)
    expect(S.workouts[3].entries[0].plan).toEqual({ kind: 'deload', sec: 35 })
    S.workouts[4].entries[0].plan = { kind: 'hold', sec: 45 }

    expect(nextStart(S)).toMatchObject({ kind: 'deload', sec: 35, why: ['No progress in {0} Workouts — back off to {1}s and build up again.', 4, 35] })
  })

  it.each([
    ['missed its raised hold', {}, [[[45, 45, 45], 50], [[50, 50, 30], 50], [[40, 40, 40], 50]], { kind: 'hold', sec: 45 }],
    ['fell short of a custom step', { inc: 10 }, [[[45, 45, 40], 35], [[45, 45, 45], 50]], { kind: 'hold', sec: 50 }],
    ['followed one with a planned set missing', {}, [[[45, 45], 35], [[35, 35, 35], 40]], { kind: 'up', sec: 40 }],
    ['fell short after one that held exactly its next hold', {}, [[[45, 45, 45], 45], [[45, 45, 45], 50]], { kind: 'hold', sec: 50 }],
    ['followed one with a Target of 0 seconds', { sec: 0 }, [[[30, 30, 30], 5], [[30, 30, 30], 5]], { kind: 'hold', sec: 5 }],
  ])('reads a hold that %s', (_, change, log, next) => {
    const target = { ...PLANK, ...change }
    const S = profileFor(target)
    S.workouts = log.map((/** @type {any} */ [held, sec], i) => ({
      id: `w${i}`, date: `2026-01-0${i + 1}`, start: i, routineId: 'r1',
      entries: [{ id: PLANK.id, target, plan: { kind: 'hold', sec }, sets: held.map((/** @type {number} */ s) => ({ sec: s, weight: 0, done: true })) }],
    }))
    expect(nextStart(S)).toMatchObject(next)
  })

  it('judges an Entry with no record at all by its Target', () => {
    const S = profileFor(PLANK)
    train(S, 1)
    train(S, 2, set => { set.sec = 45 })
    asLoggedBefore(S)
    delete S.workouts[1].entries[0].plan

    expect(nextStart(S)).toMatchObject({ kind: 'up', sec: 50 })
  })

  it('holds a lift nobody performed at the load it was asked for, in the unit in use now', () => {
    const cfg = { id: '0025', mode: 'reps', sets: 1, reps: 5, weight: 132.3, prog: 'linear' }
    const entry = (/** @type {any} */ plan, /** @type {any} */ set) => ({ id: '0025', target: { ...cfg, weight: 60 }, plan, sets: [set] })
    const S = /** @type {any} */ ({ ...profileFor(cfg), unit: 'lb', workouts: [
      { id: 'a', date: '2026-01-01', start: 1, routineId: 'r1', unit: 'kg', entries: [entry({ kind: 'up', weight: 62.5 }, { weight: 60, r: 5, done: true })] },
      { id: 'b', date: '2026-01-02', start: 2, routineId: 'r1', unit: 'kg', entries: [entry({ kind: 'hold', weight: 62.5 }, { weight: 62.5, r: 5, done: false })] },
    ] })

    expect(nextStart(S)).toMatchObject({ kind: 'hold' })
    act(S, { type: 'begin', routineId: 'r1' })
    expect(S.active.entries[0].plan.weight).toBe(137.8)
  })

  it('ignores the confirm-weight flag old Entries carry as asked', () => {
    const S = profileFor(PLANK)
    trainDays(S, 2)
    asLoggedBefore(S)
    for (const w of S.workouts) w.entries[0].asked = true
    train(S, 3, (set, i) => { if (i === 2) set.sec = 50 })

    expect(nextStart(S)).toMatchObject({ kind: 'hold', sec: 55 })
    expect(S.workouts[2].entries[0].prescribed).toEqual({ kind: 'up', sec: 55 })
  })

  it('counts a set an earlier session added as asked for, not as new', () => {
    const S = profileFor({ ...PUSH_UP, prog: 'linear' })
    trainDays(S, 4)
    asLoggedBefore(S)
    expect(readProspectivePrescription(S.workouts[3], S).progressionItems()[0].text).toBe('Aim for 11 reps')
  })
})
