import { describe, expect, it } from 'vitest'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { act } from './active-workout.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

/**
 * @param {Array<any>} entries
 * @param {Record<string, any>} [overrides]
 */
const activeOf = (entries, overrides = {}) => ({
  id: 'a-1',
  date: '2026-06-15',
  start: 1000,
  routineId: 'r-1',
  name: 'Push day',
  bw: null,
  unit: 'kg',
  cur: 0,
  entries,
  ...overrides,
})

/** @param {Record<string, any>} [overrides] */
const profileOf = (overrides = {}) => ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg',
  workouts: [],
  routines: [{ id: 'r-1', name: 'Push', prog: 'linear', ex: [] }],
  ...overrides,
})

/** @param {any} S */
const finishActive = S => act(S, { type: 'finish' }).result.workout

const bench = (sets, overrides = {}) => ({
  id: 'barbell-bench-press',
  target: { mode: 'reps', reps: 5, weight: 60, prog: 'linear', sets: 3 },
  sets,
  ...overrides,
})

const hits = (n, w = 60) => Array.from({ length: n }, () => ({ r: 5, weight: w, done: true }))

describe('readProspectivePrescription', () => {
  it('returns one immutable reading whose canonical Workout comes from the Active workout', () => {
    const entry = bench(hits(2), { plan: { kind: 'first', policy: 'linear' } })
    const curl = { id: 'dumbbell-curl', target: { mode: 'reps', reps: 10, weight: 14, prog: 'linear', sets: 2 }, sets: [{ r: 10, weight: 14, done: true }] }
    const active = activeOf([entry, curl], { unit: 'lb', date: '2026-06-15' })
    const result = readProspectivePrescription(active, profileOf())

    expect(Object.isFrozen(result)).toBe(true)
    expect(Object.isFrozen(result.items)).toBe(true)

    expect(result.workout.id).toBe('a-1')
    expect(result.workout.date).toBe('2026-06-15')
    expect(result.workout.routineId).toBe('r-1')
    expect(result.workout.unit).toBe('lb')
    expect(result.workout.entries).toHaveLength(2)
    expect(result.workout.end).toBeNull()
    expect(result.workout.entries[0].plan).toEqual({ kind: 'first' })
  })

  it('keeps only the canonical Prescription-record fields in the Workout', () => {
    const plan = {
      kind: 'up',
      policy: 'double',
      weight: 40,
      reps: 11,
      sec: 0,
      sets: 3,
      why: ['hit'],
      by: 5,
    }
    const entry = bench([], { plan })

    expect(readProspectivePrescription(activeOf([entry]), profileOf()).workout.entries[0].plan).toEqual({
      kind: 'up',
      weight: 40,
      reps: 11,
      sec: 0,
      sets: 3,
    })
  })

  it('omits absent resolution fields and invalid or missing records', () => {
    const partial = bench([], { plan: { kind: 'hold', weight: null, reps: undefined, sec: null, sets: undefined } })
    const invalid = bench([], { plan: 0 })
    const readPlan = plan => readProspectivePrescription(activeOf([bench([], { plan })]), profileOf()).workout.entries[0].plan
    const noPlan = readProspectivePrescription(activeOf([bench([])]), profileOf()).workout.entries[0]

    expect(readProspectivePrescription(activeOf([partial]), profileOf()).workout.entries[0].plan).toEqual({ kind: 'hold' })
    expect(noPlan).not.toHaveProperty('plan')
    expect(readPlan(null)).toBeUndefined()
    expect(readPlan(undefined)).toBeUndefined()
    expect(readPlan(0)).toBeUndefined()
    expect(readPlan('up')).toBeUndefined()
  })

  it('reads the Progression judgement, its step and the record for an Entry', () => {
    const result = readProspectivePrescription(activeOf([bench(hits(3))]), profileOf())
    const reading = result.items[0]

    expect(reading.prescription.kind).toBe('up')
    expect(reading.prescription.weight).toBe(62.5)
    expect(reading.prescriptionRecord).toEqual({ kind: 'up', weight: 62.5 })
    expect(reading.step).toBe(2.5)
  })

  it('reads the logged Workout instead of appending a stand-in when the Active id is in the Training log', () => {
    const loggedEntry = bench(hits(3))
    const logged = {
      id: 'a-1', date: '2026-06-15', start: 0, end: 1, routineId: 'r-1', name: '', bw: null,
      unit: 'kg', entries: [loggedEntry]
    }
    const activeEntry = bench([{ r: 3, weight: 100, done: true }])
    const result = readProspectivePrescription(activeOf([activeEntry]), profileOf({ workouts: [logged] }))

    expect(result.workout).toEqual(logged)
    expect(result.items[0].entry).toBe(loggedEntry)
    expect(result.items[0].prescription.kind).toBe('up')
    expect(result.items[0].prescription.weight).toBe(62.5)
  })

  it('judges every Entry against the same canonical Workout', () => {
    const curl = { id: 'dumbbell-curl', target: { mode: 'reps', reps: 10, weight: 14, prog: 'linear', sets: 2 }, sets: [{ r: 10, weight: 14, done: true }] }
    const result = readProspectivePrescription(activeOf([bench(hits(2)), curl]), profileOf())

    expect(result.items.map(i => i.id)).toEqual(['barbell-bench-press', 'dumbbell-curl'])
    expect(result.items).toHaveLength(2)
    expect(result.items[0].entry).toBe(result.workout.entries[0])
    expect(result.items[1].entry).toBe(result.workout.entries[1])
  })

  it('reads the Active unit consistently when it differs from the Profile unit', () => {
    const entry = bench([{ r: 5, weight: 135, done: true }], {
      target: { mode: 'reps', reps: 5, weight: 135, prog: 'linear', sets: 1, inc: 5 }
    })
    const result = readProspectivePrescription(activeOf([entry], { unit: 'lb' }), profileOf({ unit: 'kg' }))
    const reading = result.items[0]

    expect(result.workout.unit).toBe('lb')
    expect(reading.unit).toBe('lb')
    expect(reading.prescription.weight).toBe(140)
  })

  it('does not mutate the Active workout or the Profile', () => {
    const active = activeOf([bench(hits(2))])
    const profile = profileOf()
    const activeSnapshot = JSON.stringify(active)
    const profileSnapshot = JSON.stringify(profile)

    readProspectivePrescription(active, profile)

    expect(JSON.stringify(active)).toBe(activeSnapshot)
    expect(JSON.stringify(profile)).toBe(profileSnapshot)
  })
})

describe('the Session boundary and the summary read the one Prospective Prescription', () => {
  it('records the Prescription the reading guarantees on the finished Entry', () => {
    const active = activeOf([bench(hits(3), { plan: { kind: 'hold', weight: 60 } })])
    const S = { ...profileOf(), active }
    const reading = readProspectivePrescription(active, S)

    const workout = finishActive(S)

    expect(reading.prescriptionRecord(0)).toEqual({ kind: 'up', weight: 62.5 })
    expect(workout.entries[0].plan).toEqual(reading.prescriptionRecord(0))
  })

  it('records a Deload consistently with the reading', () => {
    const misses = Array.from({ length: 3 }, (_, i) => ({
      id: 'w-miss-' + i, date: '2026-06-1' + i, start: 0, end: 1, routineId: 'r-1', name: '',
      bw: null, unit: 'kg',
      entries: [bench([{ r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }])],
    }))
    const active = activeOf([bench([{ r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }])])
    const S = { ...profileOf({ workouts: misses }), active }
    const reading = readProspectivePrescription(active, S)

    const workout = finishActive(S)

    expect(reading.prescriptionRecord(0).kind).toBe('deload')
    expect(workout.entries[0].plan).toEqual(reading.prescriptionRecord(0))
  })

  it('reads the finished Workout by id and the Active unit for the summary', () => {
    const entry = bench([{ r: 5, weight: 135, done: true }, { r: 5, weight: 135, done: true }, { r: 5, weight: 135, done: true }], {
      target: { mode: 'reps', reps: 5, weight: 135, prog: 'linear', sets: 3, inc: 5 },
    })
    const logged = {
      id: 'a-1', date: '2026-06-15', start: 1000, end: 2000, routineId: 'r-1', name: 'Push day',
      bw: null, unit: 'lb', entries: [entry],
    }
    const S = profileOf({ unit: 'kg', workouts: [logged] })
    const reading = readProspectivePrescription(logged, S)

    expect(reading.workout).toEqual(logged)

    const items = reading.progressionItems()
    expect(items).toHaveLength(1)
    expect(items[0].text).toBe('135 lb → 140 lb (+5 lb)')

    const workout = finishActive({ ...S, workouts: [], active: { ...logged, end: undefined } })
    expect(workout.entries[0].plan).toEqual({ kind: 'up', weight: 140 })
  })

  it('lists the same next Prescription in the summary as the cue and the record', () => {
    const curl = { id: 'dumbbell-curl', target: { mode: 'reps', reps: 10, weight: 14, prog: 'linear', sets: 2 }, sets: [{ r: 10, weight: 14, done: true }, { r: 10, weight: 14, done: true }] }
    const active = activeOf([bench(hits(3)), curl])
    const S = { ...profileOf(), active }
    const reading = readProspectivePrescription(active, S)
    const summary = reading.progressionItems()

    expect(summary.map(i => i.id)).toEqual(['barbell-bench-press', 'dumbbell-curl'])
    expect(summary.map(i => i.text)).toEqual([
      '60 kg → 62.5 kg (+2.5 kg)',
      '14 kg → 16.5 kg (+2.5 kg)',
    ])

    const workout = finishActive(S)
    expect(workout.entries.map(e => e.plan)).toEqual([
      { kind: 'up', weight: 62.5 },
      { kind: 'up', weight: 16.5 },
    ])
  })

  it('answers the Milestone cue for each Set of each Entry', () => {
    const curl = { id: 'dumbbell-curl', target: { mode: 'reps', reps: 10, weight: 14, prog: 'linear', sets: 2 }, sets: [{ r: 10, weight: 14, done: true }, { r: 10, weight: 14, done: true }] }
    const active = activeOf([bench([...hits(2), { r: 5, weight: 60, done: false }]), curl])
    const reading = readProspectivePrescription(active, { ...profileOf(), active })

    expect(reading.milestone(1, 1)).toMatchObject({ kind: 'unlocked', inc: 2.5, unit: 'kg' })
    expect(reading.milestone(0, 0)).toMatchObject({ kind: 'hit', label: '5/5 reps' })
    expect(reading.milestone(0, 2)).toBeNull()
  })

  it('does not count the finished Workout twice in the Training log reading', () => {
    const logged = {
      id: 'a-1', date: '2026-06-15', start: 1000, end: 2000, routineId: 'r-1', name: '',
      bw: null, unit: 'kg', entries: [bench(hits(3))],
    }
    const S = profileOf({ workouts: [logged] })
    const before = readProspectivePrescription({ ...logged, end: null }, S)
    const after = readProspectivePrescription(logged, S)

    expect(after.workout).toEqual(logged)
    expect(after.items[0].prescription)
      .toEqual(before.items[0].prescription)
    expect(before.items[0].prescription)
      .toMatchObject({ kind: 'up', weight: 62.5 })
    expect(after.progressionItems()[0].text)
      .toBe('60 kg → 62.5 kg (+2.5 kg)')
  })

  it('describes a Hold, a Drop and a Deload the same way across the three readers', () => {
    const drop = bench([
      { r: 6, weight: 24, done: true }, { r: 6, weight: 24, done: true }, { r: 5, weight: 24, done: true },
    ], { target: { mode: 'reps', reps: 12, repsMin: 8, weight: 24, prog: 'double', sets: 3, inc: 2 } })
    const cases = [
      { entry: bench([{ r: 4, weight: 60, done: true }, { r: 4, weight: 60, done: true }, { r: 4, weight: 60, done: true }]), kind: 'hold', text: 'Hold at 60 kg to solidify volume' },
      { entry: drop, kind: 'down', text: 'Drop 2 kg, back to 8 reps' },
      { entry: bench([{ r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }, { r: 2, weight: 60, done: true }]), kind: 'deload', stalls: 3, text: 'Deload to 55 kg' },
    ]
    for (const { entry, kind, text, stalls = 0 } of cases) {
      const history = Array.from({ length: stalls }, (_, i) => ({
        id: 'w-' + i, date: '2026-06-1' + i, start: 0, end: 1, routineId: 'r-1', name: '',
        bw: null, unit: 'kg',
        entries: [bench(Array.from({ length: 3 }, () => ({ r: 2, weight: 60, done: true })))],
      }))
      const active = activeOf([entry])
      const S = { ...profileOf({ workouts: history }), active }
      const reading = readProspectivePrescription(active, S)
      const summary = reading.progressionItems()[0]

      expect(reading.items[0].prescription.kind).toBe(kind)
      expect(summary.kind).toBe(kind)
      const workout = finishActive(S)
      expect(workout.entries[0].plan.kind).toBe(kind)
      expect(summary.text).toBe(text)
    }
  })
})

describe('the same exercise twice in one workout (#273)', () => {
  const heavy = () => bench([{ r: 4, weight: 100, done: true }, { r: 4, weight: 100, done: true }, { r: 4, weight: 100, done: true }], {
    target: { mode: 'reps', reps: 5, weight: 100, prog: 'linear', sets: 3 },
  })
  const volume = () => bench([{ r: 10, weight: 60, done: true }, { r: 10, weight: 60, done: true }, { r: 10, weight: 60, done: true }], {
    target: { mode: 'reps', reps: 10, weight: 60, prog: 'linear', sets: 3 },
  })
  const profileWithBoth = () => {
    const history = {
      id: 'w-0', date: '2026-06-08', start: 0, end: 1, routineId: 'r-1', name: 'Push day',
      bw: null, unit: 'kg', entries: [heavy()],
    }
    return { ...profileOf({ workouts: [history] }), active: activeOf([heavy(), volume()]) }
  }

  it('saves each finished Entry with its own Prescription record', () => {
    const workout = finishActive(profileWithBoth())

    expect(workout.entries.map(e => e.plan)).toEqual([
      { kind: 'hold', weight: 100 },
      { kind: 'up', weight: 62.5 },
    ])
  })
  it('summarises each Entry from its own Prescription', () => {
    const S = profileWithBoth()
    const logged = finishActive(S)

    const items = readProspectivePrescription(logged, S).progressionItems()

    expect(items.map(i => i.text)).toEqual([
      'Hold at 100 kg to solidify volume',
      '60 kg → 62.5 kg (+2.5 kg)',
    ])
  })
  it('keeps each reading on its own Entry when the first slot was never trained', () => {
    const untrained = () => ({ ...heavy(), sets: heavy().sets.map(set => ({ ...set, done: false })) })
    const S = { ...profileWithBoth(), active: activeOf([untrained(), volume()]) }
    const reading = readProspectivePrescription(S.active, S)

    expect(reading.progressionItems().map(i => i.text)).toEqual(['60 kg → 62.5 kg (+2.5 kg)'])
    expect(finishActive(S).entries.map(e => e.plan)).toEqual([{ kind: 'up', weight: 62.5 }])
  })
})

describe('each duplicate Entry follows its own logged sets (#282)', () => {
  const ID = '0025'
  const target = (weight, reps = 5) => ({ mode: 'reps', reps, weight, prog: 'linear', sets: 1 })
  const slot = (weight, { reps = 5, done = reps, w = weight } = {}) =>
    bench([{ r: done, weight: w, done: true }], { id: ID, target: target(weight, reps) })
  const workoutOf = (entries, i = 0) => ({
    id: 'w-' + i, date: '2026-06-0' + (i + 1), start: 0, end: 1, routineId: 'r-1', name: 'Push day',
    bw: null, unit: 'kg', entries,
  })
  const routineOf = (targets, ...log) => profileOf({
    workouts: log.map(workoutOf),
    routines: [{ id: 'r-1', name: 'Push', prog: 'linear', ex: targets.map(x => ({ id: ID, ...x })) }],
  })
  const started = S => {
    act(S, { type: 'begin', routineId: 'r-1' })
    return S.active.entries.map(e => [e.plan.kind, e.plan.weight])
  }
  const finished = (log, entries) => finishActive({ ...profileOf({ workouts: log.map(workoutOf) }), active: activeOf(entries) })
    .entries.map(e => [e.plan.kind, e.plan.weight])

  it('separates slots of different shapes', () => {
    const session = () => [slot(100, { reps: 1 }), slot(60, { reps: 10 })]
    expect(finished([session()], session())).toEqual([['up', 102.5], ['up', 62.5]])
  })

  it('separates slots of one shape by their Target weight', () => {
    expect(finished([[slot(100), slot(60)]], [slot(100), slot(60, { done: 3 })]))
      .toEqual([['up', 102.5], ['hold', 60]])
  })

  it('never hands a slot the Entry of a slot that was skipped', () => {
    const S = routineOf([target(100), target(60)], [slot(100), slot(60)], [slot(60)])
    expect(started(S)).toEqual([['up', 102.5], ['up', 62.5]])
  })

  it('keeps each history with its weight when the slots are reordered', () => {
    const S = routineOf([target(60), target(100)], [slot(100), slot(60, { done: 3 })])
    expect(started(S)).toEqual([['hold', 60], ['up', 102.5]])
  })

  it('follows order when a slot weight was edited, leaving the other slot its Entry', () => {
    const S = routineOf([target(60), target(105)], [slot(100), slot(60)])
    expect(started(S)).toEqual([['up', 62.5], ['up', 102.5]])
  })

  it('tells identical slots apart by order', () => {
    const S = routineOf([target(60), target(60)], [slot(60), slot(60, { done: 3 })])
    expect(started(S)).toEqual([['up', 62.5], ['hold', 60]])
  })

  it('starts a newly added slot of the same shape at a baseline', () => {
    const S = routineOf([target(100), target(60)], [slot(100)])
    expect(started(S)).toEqual([['up', 102.5], ['first', undefined]])
  })

  it('gives a single slot the Entry at its weight when a Workout held two', () => {
    expect(started(routineOf([target(60)], [slot(100), slot(60, { done: 3 })]))).toEqual([['hold', 60]])
  })

  it('gives a single slot the one Entry whatever its weight', () => {
    expect(started(routineOf([target(60)], [slot(100)]))).toEqual([['up', 102.5]])
  })

  it('reads an exercise added mid-session as the next slot', () => {
    const S = routineOf([target(100)], [slot(100), slot(60, { done: 3 })])
    act(S, { type: 'begin', routineId: 'r-1' })
    const added = act(S, { type: 'addExercise', exId: ID, target: target(60) }).result
    expect(added.plan).toMatchObject({ kind: 'hold', weight: 60 })
  })

  it('keeps the slot when an Entry is replaced', () => {
    const S = routineOf([target(100), target(100)], [slot(100), slot(100, { done: 3 })])
    act(S, { type: 'begin', routineId: 'r-1' })
    act(S, { type: 'replaceExercise', entry: 0, exId: ID, target: target(100) })
    expect(S.active.entries[0].plan).toMatchObject({ kind: 'up', weight: 102.5 })
  })
})

describe('readProspectivePrescription edge inputs', () => {
  it('freezes the stand-in Workout, its Entries list and each Entry', () => {
    const result = readProspectivePrescription(activeOf([bench(hits(2))]), profileOf())
    expect(Object.isFrozen(result.workout)).toBe(true)
    expect(Object.isFrozen(result.workout.entries)).toBe(true)
    expect(Object.isFrozen(result.workout.entries[0])).toBe(true)
  })

  it('leaves a logged Workout unfrozen when it reads it back', () => {
    const logged = {
      id: 'a-1', date: '2026-06-15', start: 0, end: 1, routineId: 'r-1', name: '', bw: null,
      unit: 'kg', entries: [bench(hits(3))],
    }
    const result = readProspectivePrescription(activeOf([bench(hits(1))]), profileOf({ workouts: [logged] }))
    expect(result.workout).toEqual(logged)
    expect(Object.isFrozen(logged)).toBe(false)
    expect(Object.isFrozen(logged.entries)).toBe(false)
    expect(Object.isFrozen(logged.entries[0])).toBe(false)
  })

  it('answers null for a Prescription record or cue past the last Entry', () => {
    const result = readProspectivePrescription(activeOf([bench(hits(2))]), profileOf())
    expect(result.prescriptionRecord(99)).toBeNull()
    expect(result.milestone(99, 0)).toBeNull()
  })

  it('reads no Active workout and no Profile as an empty reading', () => {
    const result = readProspectivePrescription(null, null)
    expect(result.items).toEqual([])
    expect(result.workout.id).toBe('prospective-prescription')
    expect(result.progressionItems()).toEqual([])
    expect(result.prescriptionRecord(0)).toBeNull()
  })

  it('summarises a legacy Entry with no Target and no Prescription record', () => {
    const legacy = { id: 'barbell-bench-press', sets: [{ weight: 0, r: 10, done: true }] }
    const result = readProspectivePrescription(activeOf([legacy]), profileOf())
    expect(result.progressionItems()[0].text).toBe('Hold at 10 reps to solidify volume')
  })
})
