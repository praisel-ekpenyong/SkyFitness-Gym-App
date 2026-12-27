import { isDeepStrictEqual } from 'node:util'
import { describe, expect, it } from 'vitest'
import { actProfile } from './profile-commands.ts'
import { DEF } from './profile/index.ts'

const NOW = new Date('2026-11-20T12:00:00Z').getTime()
const workout = { id: 'w0', date: '2026-11-01', name: 'Push', entries: [] }
const routine = { id: 'r1', name: 'Push', ex: [] }

let profile
const S = () => profile
const seed = extra => { profile = structuredClone({ ...DEF, ...extra }) }
const run = command => actProfile(profile, command, NOW)

function attempt(command) {
  const before = structuredClone(profile)
  const res = run(command)
  return { ...res, untouched: isDeepStrictEqual(profile, before) }
}
const REFUSED = { ok: false, untouched: true }

describe('actProfile setField', () => {
  it('writes an accepted value', () => {
    seed()
    expect(run({ type: 'setField', field: 'restSec', value: 120 })).toEqual({ ok: true })
    expect(S().restSec).toBe(120)
  })

  it.each([
    ['restSec', 0], ['restSec', '120'], ['keepAwake', 'yes'], ['askWeighIn', 'no'], ['sound', 1], ['effort', 'rpm'], ['theme', 'blue'],
    ['body', 'other'], ['accent', 'red'], ['gifSize', 'tiny'], ['displayName', '  Sky  '], ['sex', 'x'],
    ['birthYear', 3000], ['targetW', -1], ['lastExport', 'yesterday'],
  ])('refuses %s = %j, which loading would change', (field, value) => {
    seed()
    expect(attempt({ type: 'setField', field, value })).toEqual(REFUSED)
  })

  it.each([
    ['workouts', []], ['unit', 'lb'], ['trainingStyle', 'high'], ['toString', '[object Object]'],
  ])('refuses the field %s', (field, value) => {
    seed({ workouts: [workout] })
    expect(attempt({ type: 'setField', field, value })).toEqual(REFUSED)
  })

  it('throws on an unknown command type', () => {
    seed()
    expect(() => run({ type: 'nope' })).toThrow(/Unknown Profile command: nope/)
  })
})

describe('actProfile switchUnit', () => {
  it('switches the unit', () => {
    seed({ targetW: 80 })
    expect(run({ type: 'switchUnit', unit: 'lb' }).ok).toBe(true)
    expect(S().unit).toBe('lb')
    expect(S().targetW).toBe(176.4)
  })

  it('is refused during an Active workout', () => {
    seed({ active: { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [] } })
    expect(attempt({ type: 'switchUnit', unit: 'lb' })).toEqual(REFUSED)
  })

  it('refuses a unit that loading would change', () => {
    seed({ unit: 'lb' })
    expect(attempt({ type: 'switchUnit', unit: 'stone' })).toEqual(REFUSED)
  })
})

describe('actProfile setReminder', () => {
  it('patches the reminder and records the timezone', () => {
    seed()
    expect(run({ type: 'setReminder', patch: { on: true, time: '21:05' }, tz: 'Europe/London' }).ok).toBe(true)
    expect(S().reminder).toEqual({ on: true, time: '21:05', tz: 'Europe/London' })
  })

  it.each([
    [{ time: '25:00' }, 'UTC'], [{ time: '' }, 'UTC'], [{ on: 'yes' }, 'UTC'], [{ days: 1 }, 'UTC'], [{ on: true }, ''],
  ])('refuses %j in timezone %j', (patch, tz) => {
    seed()
    expect(attempt({ type: 'setReminder', patch, tz })).toEqual(REFUSED)
  })
})

describe('actProfile weigh-ins', () => {
  const weighIn = { date: '2026-11-02', weight: 80.04, t: 5 }

  it('records a Weigh-in', () => {
    seed()
    expect(run({ type: 'recordWeighIn', ...weighIn }).ok).toBe(true)
    expect(S().bodyweight).toEqual([{ date: '2026-11-02', weight: 80, t: 5 }])
  })

  it.each([
    { weight: 0 }, { weight: -1 }, { weight: 0.04 }, { weight: Infinity }, { weight: NaN }, { weight: '80' }, { date: undefined },
  ])('refuses %o, which loading would drop', bad => {
    seed()
    expect(attempt({ type: 'recordWeighIn', ...weighIn, ...bad })).toEqual(REFUSED)
  })

  it('deletes a Weigh-in, and refuses a day that has none', () => {
    seed({ bodyweight: [{ date: '2026-11-02', weight: 80 }] })
    expect(attempt({ type: 'deleteWeighIn', date: '2026-11-03' })).toEqual(REFUSED)
    expect(run({ type: 'deleteWeighIn', date: '2026-11-02' }).ok).toBe(true)
    expect(S().bodyweight).toEqual([])
  })
})

describe('actProfile deleteWorkout', () => {
  it('deletes the Workout', () => {
    seed({ workouts: [workout] })
    expect(run({ type: 'deleteWorkout', id: 'w0' }).ok).toBe(true)
    expect(S().workouts).toEqual([])
  })

  it('refuses a Workout that is gone', () => {
    seed({ workouts: [workout] })
    expect(attempt({ type: 'deleteWorkout', id: 'nope' })).toEqual(REFUSED)
  })
})

describe('actProfile importHistory', () => {
  const imported = { id: 'iw1', date: '2026-11-03', start: 1, end: 1, name: 'Pull', bw: null, entries: [{ id: '0025', sets: [] }] }
  const history = extra => ({ kind: 'workouts', workouts: [imported], customEx: [], fileUnit: 'kg', mixedUnits: false, ...extra })
  const weighIns = rows => ({ kind: 'bodyweight', bodyweight: rows })

  it('merges Workouts and reports the rows added and skipped', () => {
    seed()
    expect(run({ type: 'importHistory', parsed: history() })).toEqual({ ok: true, added: 1, skipped: 0 })
    expect(S().workouts.map(w => w.id)).toEqual(['iw1'])
  })

  it('merges Weigh-ins', () => {
    seed()
    expect(run({ type: 'importHistory', parsed: weighIns([{ date: '2026-11-02', weight: 80 }]) })).toMatchObject({ added: 1 })
    expect(S().bodyweight).toMatchObject([{ date: '2026-11-02', weight: 80 }])
  })

  it.each([
    ['a Weigh-in', weighIns([{ date: '2026-11-01', weight: 80 }, { date: '2026-11-02', weight: 0 }])],
    ['a Workout', history({ workouts: [imported, { ...imported, entries: null }] })],
    ['an entry', history({ workouts: [{ ...imported, entries: [...imported.entries, { id: 7, sets: [] }] }] })],
    ['a custom exercise', history({ customEx: [{ id: 'im1', name: '' }] })],
  ])('refuses %s that loading would drop', (_, parsed) => {
    seed()
    expect(attempt({ type: 'importHistory', parsed })).toEqual(REFUSED)
  })
})

describe('actProfile toggleFavorite', () => {
  it('stars and unstars an exercise', () => {
    seed()
    expect(run({ type: 'toggleFavorite', id: '0025' }).ok).toBe(true)
    expect(S().favorites).toEqual(['0025'])
    run({ type: 'toggleFavorite', id: '0025' })
    expect(S().favorites).toEqual([])
  })

  it.each(['gone', 7])('refuses to star %j, which is not in the catalogue', id => {
    seed()
    expect(attempt({ type: 'toggleFavorite', id })).toEqual(REFUSED)
  })
})

describe('actProfile custom exercises', () => {
  const bench = { id: 'c1', name: 'my press', bodyPart: 'chest', tg: 'chest', eq: 'custom', custom: true }
  const draft = { id: null, name: 'sled drag', tg: 'quadriceps', sm: [], desc: '' }

  it('creates one and returns its id', () => {
    seed()
    const res = run({ type: 'saveCustomExercise', ...draft })
    expect(S().customEx).toMatchObject([{ name: 'sled drag' }])
    expect(res).toEqual({ ok: true, id: S().customEx[0].id })
  })

  it('edits one', () => {
    seed({ customEx: [bench] })
    expect(run({ type: 'saveCustomExercise', ...draft, id: 'c1' })).toEqual({ ok: true, id: 'c1' })
    expect(S().customEx).toMatchObject([{ id: 'c1', name: 'sled drag' }])
  })

  it.each([{ id: 'gone' }, { name: '' }, { name: 3 }, { tg: 3 }, { desc: 3 }, { sm: [3] }])('refuses %o', bad => {
    seed({ customEx: [bench] })
    expect(attempt({ type: 'saveCustomExercise', ...draft, ...bad })).toEqual(REFUSED)
  })

  it('deletes one', () => {
    seed({ customEx: [bench] })
    expect(run({ type: 'deleteCustomExercise', id: 'c1' }).ok).toBe(true)
    expect(S().customEx).toEqual([])
  })

  it('deletes one that a finished Entry with no name still needs, and changes nothing else in the log', () => {
    const entry = { id: 'c1', sets: [{ weight: 20, r: 8, done: true }] }
    const workout = { id: 'w1', date: '2026-11-01', start: 1, end: 2, routineId: null, name: 'Freestyle', bw: null, unit: 'kg', entries: [entry] }
    seed({ customEx: [bench], workouts: [workout] })
    const before = structuredClone(S().workouts[0])
    expect(run({ type: 'deleteCustomExercise', id: 'c1' }).ok).toBe(true)
    expect(S().workouts[0]).toEqual({ ...before, entries: [{ ...before.entries[0], name: bench.name }] })
  })

  it.each([
    ['gone', 'gone', {}],
    ['active', 'c1', { active: { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [{ id: 'c1', sets: [] }] } }],
  ])('refuses a delete and says why: %s', (reason, id, extra) => {
    seed({ customEx: [bench], ...extra })
    expect(attempt({ type: 'deleteCustomExercise', id })).toEqual({ ...REFUSED, reason })
  })
})

describe('actProfile schedule', () => {
  it('sets and clears a day override', () => {
    seed({ routines: [routine] })
    expect(run({ type: 'setDayOverride', iso: '2026-11-02', value: 'r1' }).ok).toBe(true)
    expect(S().dayPlan).toEqual({ '2026-11-02': 'r1' })
    run({ type: 'setDayOverride', iso: '2026-11-02', value: '' })
    expect(S().dayPlan).toEqual({})
  })

  it.each([{ value: 'gone' }, { iso: 'monday' }])('refuses the day override %o', bad => {
    seed({ routines: [routine] })
    expect(attempt({ type: 'setDayOverride', iso: '2026-11-02', value: 'r1', ...bad })).toEqual(REFUSED)
  })

  it('assigns a weekday', () => {
    seed({ routines: [routine] })
    expect(run({ type: 'assignWeekday', day: 1, value: 'r1' }).ok).toBe(true)
    expect(S().week).toEqual({ 1: 'r1' })
  })

  it.each([{ value: 'gone' }, { value: 'rest' }, { day: 7 }])('refuses the weekday %o', bad => {
    seed({ routines: [routine] })
    expect(attempt({ type: 'assignWeekday', day: 1, value: 'r1', ...bad })).toEqual(REFUSED)
  })
})

describe('actProfile plans', () => {
  const bundle = extra => ({ unit: 'kg', week: {}, customEx: [], routines: [{ id: 'f1', name: 'Legs', ex: [{ id: '0043', sets: 3, reps: 8 }] }], ...extra })

  it.each([
    ['starter', ['Push Day', 'Pull Day', 'Leg Day']],
    ['hypertrophy', ['Upper', 'Lower', 'Push', 'Pull', 'Legs']],
  ])('loads the %s plan', (plan, names) => {
    seed()
    expect(run({ type: 'loadPlan', plan }).ok).toBe(true)
    expect(S().routines.map(r => r.name)).toEqual(names)
  })

  it('refuses an unknown plan', () => {
    seed()
    expect(attempt({ type: 'loadPlan', plan: 'toString' })).toEqual(REFUSED)
  })

  it('imports a plan', () => {
    seed()
    expect(run({ type: 'importPlan', bundle: bundle(), schedule: false }).ok).toBe(true)
    expect(S().routines.map(r => r.name)).toEqual(['Legs'])
  })

  it('imports a plan whose week names its own Routines', () => {
    seed()
    expect(run({ type: 'importPlan', bundle: bundle({ week: { 1: 'f1' } }), schedule: true }).ok).toBe(true)
    expect(S().week).toEqual({ 1: S().routines[0].id })
  })

  it.each([
    ['a week day', { week: { 7: 'f1' } }],
    ['a week day name', { week: { monday: 'f1' } }],
    ['a week value', { week: { 1: 'gone' } }],
    ['a week value that is not text', { week: { 1: 3 } }],
    ['a Routine', { routines: [{ id: '', name: 'Legs', ex: [] }] }],
    ['an exercise row', { routines: [{ id: 'f1', name: 'Legs', ex: [{ id: '' }] }] }],
    ['a custom exercise', { customEx: [{ id: 'c1', name: '' }] }],
  ])('refuses %s that loading would drop', (_, extra) => {
    seed()
    expect(attempt({ type: 'importPlan', bundle: bundle(extra), schedule: false })).toEqual(REFUSED)
  })
})

describe('actProfile volume', () => {
  it('sets a range, clears ranges and switches Training style', () => {
    seed()
    expect(run({ type: 'setVolumeRange', slug: 'chest', range: [6, 12] }).ok).toBe(true)
    expect(S().volumeRanges).toEqual({ chest: [6, 12] })
    run({ type: 'clearVolumeRanges' })
    expect(S().volumeRanges).toEqual({})
    run({ type: 'switchTrainingStyle', style: 'high' })
    expect(S().trainingStyle).toBe('high')
  })

  it.each([
    { type: 'setVolumeRange', slug: 'chest', range: [12, 6] },
    { type: 'setVolumeRange', slug: 'neck', range: [1, 2] },
    { type: 'setVolumeRange', slug: 'front-delts', range: [2, 12] },
    { type: 'switchTrainingStyle', style: 'extreme' },
  ])('refuses %o', command => {
    seed()
    expect(attempt(command)).toEqual(REFUSED)
  })
})
