// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useStore, appStorage } = await import('./useStore.js')
const { DEF } = await import('../lib/profile/index.ts')

const actProfile = command => useStore.getState().actProfile(command)
const S = () => useStore.getState().S
const workout = { id: 'w0', date: '2026-11-01', name: 'Push', entries: [] }
const seed = extra => useStore.setState({ S: { ...DEF, _ts: 1, ...extra } })

beforeEach(() => { vi.restoreAllMocks() })

function outcomeOf(run) {
  const before = S()
  const save = vi.spyOn(appStorage, 'save')
  const res = run()
  return { ok: res.ok, sameProfile: S() === before, ts: S()._ts, saves: save.mock.calls.length }
}
const REFUSED = { ok: false, sameProfile: true, ts: 1, saves: 0 }

describe('actProfile setField', () => {
  it('writes an accepted value, stamps _ts, saves and keeps S.workouts the same array', () => {
    seed({ workouts: [workout] })
    const before = S()
    const save = vi.spyOn(appStorage, 'save')
    expect(actProfile({ type: 'setField', field: 'restSec', value: 120 })).toEqual({ ok: true })
    expect(S().restSec).toBe(120)
    expect(S()._ts).toBeGreaterThan(1)
    expect(S().workouts).toBe(before.workouts)
    expect(save).toHaveBeenCalledOnce()
  })

  it.each([
    ['restSec', 0], ['restSec', '120'], ['keepAwake', 'yes'], ['sound', 1], ['effort', 'rpm'], ['theme', 'blue'],
    ['body', 'other'], ['accent', 'red'], ['gifSize', 'tiny'], ['displayName', '  Sky  '], ['sex', 'x'],
    ['birthYear', 3000], ['targetW', -1], ['lastExport', 'yesterday'],
  ])('refuses %s = %j, which loading would change', (field, value) => {
    seed()
    expect(outcomeOf(() => actProfile({ type: 'setField', field, value }))).toEqual(REFUSED)
  })

  it.each(['workouts', 'unit', 'trainingStyle', 'toString'])('refuses the field %s', field => {
    seed({ workouts: [workout] })
    expect(outcomeOf(() => actProfile({ type: 'setField', field, value: [] }))).toEqual(REFUSED)
  })

  it('throws on an unknown command type', () => {
    seed()
    expect(() => actProfile({ type: 'nope' })).toThrow(/Unknown Profile command: nope/)
  })
})

describe('actProfile switchUnit', () => {
  it('switches the unit', () => {
    seed({ targetW: 80 })
    expect(actProfile({ type: 'switchUnit', unit: 'lb' }).ok).toBe(true)
    expect(S().unit).toBe('lb')
    expect(S().targetW).toBe(176.4)
  })

  it('is refused during an Active workout', () => {
    seed({ active: { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [] } })
    expect(outcomeOf(() => actProfile({ type: 'switchUnit', unit: 'lb' }))).toEqual(REFUSED)
  })

  it('refuses a unit that loading would change', () => {
    seed({ unit: 'lb' })
    expect(outcomeOf(() => actProfile({ type: 'switchUnit', unit: 'stone' }))).toEqual(REFUSED)
  })
})

describe('actProfile setReminder', () => {
  it('patches the reminder and records the timezone', () => {
    seed()
    expect(actProfile({ type: 'setReminder', patch: { on: true, time: '21:05' }, tz: 'Europe/London' }).ok).toBe(true)
    expect(S().reminder).toEqual({ on: true, time: '21:05', tz: 'Europe/London' })
  })

  it.each([
    [{ time: '25:00' }, 'UTC'], [{ time: '' }, 'UTC'], [{ on: 'yes' }, 'UTC'], [{ days: 1 }, 'UTC'], [{ on: true }, ''],
  ])('refuses %j in timezone %j', (patch, tz) => {
    seed()
    expect(outcomeOf(() => actProfile({ type: 'setReminder', patch, tz }))).toEqual(REFUSED)
  })
})

describe('a refused act or actRoutine command', () => {
  it('act keeps the Profile, saves nothing and returns the same result', () => {
    seed({ active: null })
    let res
    expect(outcomeOf(() => (res = useStore.getState().act({ type: 'discard' })))).toEqual(REFUSED)
    expect(res).toEqual({ ok: false, effects: [] })
  })

  it('actRoutine keeps the Profile and saves nothing', () => {
    seed()
    expect(outcomeOf(() => useStore.getState().actRoutine({ type: 'rename', routineId: 'gone', name: 'x' }))).toEqual(REFUSED)
  })
})

describe('the development invariant check', () => {
  const broken = () => seed({ workouts: [workout, workout], routines: [{ id: 'r', name: 'Push', ex: [] }] })

  it('throws after actRoutine', () => {
    broken()
    expect(() => useStore.getState().actRoutine({ type: 'rename', routineId: 'r', name: 'Pull' })).toThrow(/workout-ids-unique/)
    expect(S().routines[0].name).toBe('Push')
  })

  it('throws after actProfile', () => {
    broken()
    expect(() => actProfile({ type: 'setField', field: 'sound', value: false })).toThrow(/workout-ids-unique/)
    expect(S().sound).toBe(true)
  })
})

const routine = { id: 'r1', name: 'Push', ex: [] }
const expectAccepted = command => {
  const save = vi.spyOn(appStorage, 'save')
  const res = actProfile(command)
  expect(res.ok).toBe(true)
  expect(S()._ts).toBeGreaterThan(1)
  expect(save).toHaveBeenCalledOnce()
  return res
}
const attempt = command => outcomeOf(() => actProfile(command))

describe('actProfile weigh-ins', () => {
  const weighIn = { date: '2026-11-02', weight: 80.04, t: 5 }

  it('records a Weigh-in', () => {
    seed()
    expectAccepted({ type: 'recordWeighIn', ...weighIn })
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
    expectAccepted({ type: 'deleteWeighIn', date: '2026-11-02' })
    expect(S().bodyweight).toEqual([])
  })
})

describe('actProfile deleteWorkout', () => {
  it('deletes the Workout', () => {
    seed({ workouts: [workout] })
    expectAccepted({ type: 'deleteWorkout', id: 'w0' })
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
    expect(expectAccepted({ type: 'importHistory', parsed: history() })).toEqual({ ok: true, added: 1, skipped: 0 })
    expect(S().workouts.map(w => w.id)).toEqual(['iw1'])
  })

  it('merges Weigh-ins', () => {
    seed()
    expect(expectAccepted({ type: 'importHistory', parsed: weighIns([{ date: '2026-11-02', weight: 80 }]) })).toMatchObject({ added: 1 })
  })

  it.each([
    ['a Weigh-in', weighIns([{ date: '2026-11-02', weight: 0 }])],
    ['a Workout', history({ workouts: [{ ...imported, entries: null }] })],
    ['an entry', history({ workouts: [{ ...imported, entries: [{ id: 7, sets: [] }] }] })],
    ['a custom exercise', history({ customEx: [{ id: 'im1', name: '' }] })],
  ])('refuses %s that loading would drop', (_, parsed) => {
    seed()
    expect(attempt({ type: 'importHistory', parsed })).toEqual(REFUSED)
  })
})

describe('actProfile toggleFavorite', () => {
  it('stars and unstars an exercise', () => {
    seed()
    expectAccepted({ type: 'toggleFavorite', id: '0025' })
    expect(S().favorites).toEqual(['0025'])
    actProfile({ type: 'toggleFavorite', id: '0025' })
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
    const res = expectAccepted({ type: 'saveCustomExercise', ...draft })
    expect(S().customEx).toMatchObject([{ id: res.id, name: 'sled drag' }])
  })

  it('edits one', () => {
    seed({ customEx: [bench] })
    expect(expectAccepted({ type: 'saveCustomExercise', ...draft, id: 'c1' }).id).toBe('c1')
    expect(S().customEx).toMatchObject([{ id: 'c1', name: 'sled drag' }])
  })

  it.each([{ id: 'gone' }, { name: '' }, { name: 3 }, { tg: 3 }, { desc: 3 }, { sm: [3] }])('refuses %o', bad => {
    seed({ customEx: [bench] })
    expect(attempt({ type: 'saveCustomExercise', ...draft, ...bad })).toEqual(REFUSED)
  })

  it('deletes one', () => {
    seed({ customEx: [bench] })
    expectAccepted({ type: 'deleteCustomExercise', id: 'c1' })
    expect(S().customEx).toEqual([])
  })

  it.each([
    ['gone', 'gone', {}],
    ['active', 'c1', { active: { id: 'a', date: '2026-11-18', unit: 'kg', cur: 0, entries: [{ id: 'c1', sets: [] }] } }],
  ])('refuses a delete and says why: %s', (reason, id, extra) => {
    seed({ customEx: [bench], ...extra })
    let res
    expect(outcomeOf(() => (res = actProfile({ type: 'deleteCustomExercise', id })))).toEqual(REFUSED)
    expect(res).toEqual({ ok: false, reason })
  })
})

describe('actProfile schedule', () => {
  it('sets and clears a day override', () => {
    seed({ routines: [routine] })
    expectAccepted({ type: 'setDayOverride', iso: '2026-11-02', value: 'r1' })
    expect(S().dayPlan).toEqual({ '2026-11-02': 'r1' })
    actProfile({ type: 'setDayOverride', iso: '2026-11-02', value: '' })
    expect(S().dayPlan).toEqual({})
  })

  it.each([{ value: 'gone' }, { iso: 'monday' }])('refuses the day override %o', bad => {
    seed({ routines: [routine] })
    expect(attempt({ type: 'setDayOverride', iso: '2026-11-02', value: 'r1', ...bad })).toEqual(REFUSED)
  })

  it('assigns a weekday', () => {
    seed({ routines: [routine] })
    expectAccepted({ type: 'assignWeekday', day: 1, value: 'r1' })
    expect(S().week).toEqual({ 1: 'r1' })
  })

  it.each([{ value: 'gone' }, { value: 'rest' }, { day: 7 }])('refuses the weekday %o', bad => {
    seed({ routines: [routine] })
    expect(attempt({ type: 'assignWeekday', day: 1, value: 'r1', ...bad })).toEqual(REFUSED)
  })
})

describe('actProfile plans', () => {
  const bundle = extra => ({ unit: 'kg', week: {}, customEx: [], routines: [{ id: 'f1', name: 'Legs', ex: [{ id: '0043', sets: 3, reps: 8 }] }], ...extra })

  it.each(['starter', 'hypertrophy'])('loads the %s plan', plan => {
    seed()
    expectAccepted({ type: 'loadPlan', plan })
    expect(S().routines.length).toBeGreaterThan(2)
  })

  it('refuses an unknown plan', () => {
    seed()
    expect(attempt({ type: 'loadPlan', plan: 'toString' })).toEqual(REFUSED)
  })

  it('imports a plan', () => {
    seed()
    expectAccepted({ type: 'importPlan', bundle: bundle(), schedule: false })
    expect(S().routines.map(r => r.name)).toEqual(['Legs'])
  })

  it.each([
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
    expectAccepted({ type: 'setVolumeRange', slug: 'chest', range: [6, 12] })
    expect(S().volumeRanges).toEqual({ chest: [6, 12] })
    actProfile({ type: 'clearVolumeRanges' })
    expect(S().volumeRanges).toEqual({})
    actProfile({ type: 'switchTrainingStyle', style: 'high' })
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
