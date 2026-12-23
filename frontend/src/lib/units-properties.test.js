import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { freshProfile } from './profile/index.ts'
import { normalizeWeight, switchUnit } from './units.ts'
import { failureInCI, failureOf } from '../test/properties.js'

const otherUnit = unit => (unit === 'kg' ? 'lb' : 'kg')

const load = fc.oneof(
  { weight: 2, arbitrary: fc.constantFrom(0, 0.04, 0.05, 0.1, 0.4, 0.5, 2.5, 20, 80, 100, 225) },
  { weight: 2, arbitrary: fc.double({ min: 0, max: 0.0999, noNaN: true, noDefaultInfinity: true }) },
  { weight: 3, arbitrary: fc.integer({ min: 1, max: 100000 }).map(n => n / 10) },
  { weight: 4, arbitrary: fc.double({ min: 0, max: 10000, noNaN: true, noDefaultInfinity: true }) },
)

const roundTrips = convert => fc.property(load, value => {
  const kgRoundTrip = convert(convert(value, 'kg', 'lb'), 'lb', 'kg')
  expect(Math.abs(kgRoundTrip - value), `kg round trip for ${value}`).toBeLessThanOrEqual(0.1)
  const lbRoundTrip = convert(convert(value, 'lb', 'kg'), 'kg', 'lb')
  expect(Math.abs(lbRoundTrip - value), `lb round trip for ${value}`).toBeLessThanOrEqual(0.2)
})

const skipsLbToKg = (value, from, to) => (from === 'lb' && to === 'kg' ? value : normalizeWeight(value, from, to))

const loggedWeight = fc.oneof(
  fc.integer({ min: 1, max: 400 }),
  fc.integer({ min: 1, max: 4000 }).map(n => n / 10),
)

const stampOf = stamp => (stamp === 'none' ? {} : { unit: stamp })
const stamp = fc.constantFrom('none', 'kg', 'lb')

const setRow = fc.record({
  weight: loggedWeight,
  r: fc.integer({ min: 1, max: 12 }),
  done: fc.constant(true),
  stamp,
}).map(({ stamp: rowStamp, ...row }) => ({ ...row, ...stampOf(rowStamp) }))

const withExerciseIds = rows => rows.map((row, i) => ({ ...row, id: i === 0 ? '0025' : '0043' }))

const entry = fc.record({
  sets: fc.array(setRow, { minLength: 1, maxLength: 3 }),
  stamp,
}).map(({ sets, stamp: entryStamp }) => ({ target: null, sets, ...stampOf(entryStamp) }))

const workout = fc.record({
  stamp,
  bw: fc.option(loggedWeight, { nil: null }),
  bwUnit: stamp,
  entries: fc.array(entry, { minLength: 1, maxLength: 2 }),
}).map(({ stamp: workoutStamp, bwUnit, entries, ...rest }) => ({
  id: 'w',
  start: 1,
  end: 2,
  routineId: null,
  name: 'Push',
  ...rest,
  ...stampOf(workoutStamp),
  ...(bwUnit === 'none' ? {} : { bwUnit }),
  entries: withExerciseIds(entries),
}))

const weighIn = fc.record({
  weight: loggedWeight,
  t: fc.integer({ min: 1, max: 100 }),
  stamp,
}).map(({ stamp: rowStamp, ...row }) => ({ ...row, ...stampOf(rowStamp) }))

const routine = fc.array(
  fc.record({ weight: loggedWeight, inc: fc.constantFrom(1.25, 2.5, 5) }),
  { minLength: 1, maxLength: 2 },
).map(rows => [{
  id: 'r1',
  name: 'Push',
  icon: 'barbell',
  ex: withExerciseIds(rows).map((row, i) => ({ rowId: `rr${i}`, sets: 3, reps: 5, ...row })),
}])

const loggedProfile = fc.record({
  unit: fc.constantFrom('kg', 'lb'),
  workouts: fc.array(workout, { minLength: 1, maxLength: 3 }),
  bodyweight: fc.array(weighIn, { minLength: 1, maxLength: 3 }),
  routines: routine,
  targetW: fc.option(loggedWeight, { nil: null }),
}).map(({ unit, workouts, bodyweight, routines, targetW }) => ({
  ...freshProfile(),
  unit,
  targetW,
  routines,
  workouts: workouts.map((row, i) => ({
    ...row,
    id: `w${i + 1}`,
    date: `2026-08-0${i + 1}`,
  })),
  bodyweight: bodyweight.map((row, i) => ({ ...row, date: `2026-09-0${i + 1}` })),
}))

const activeWorkout = fc.record({
  stamp,
  bw: fc.option(loggedWeight, { nil: null }),
  entries: fc.array(entry, { minLength: 1, maxLength: 2 }),
}).map(({ stamp: workoutStamp, bw, entries }) => ({
  id: 'a1',
  date: '2026-08-09',
  start: 1,
  routineId: null,
  name: 'Freestyle',
  bw,
  cur: 0,
  ...stampOf(workoutStamp),
  entries: withExerciseIds(entries),
}))

const activeProfile = fc.record({
  profile: loggedProfile,
  active: activeWorkout,
}).map(({ profile, active }) => ({ ...profile, active }))

const stampedLogs = (profile, from) => ({
  active: profile.active,
  workouts: profile.workouts.map(row => ({ ...row, unit: row.unit ?? from })),
  bodyweight: profile.bodyweight.map(row => ({ ...row, unit: row.unit ?? from })),
})

const switchingKeepsLoggedHistory = switcher => fc.property(loggedProfile, profile => {
  const from = profile.unit
  const to = otherUnit(from)
  const before = structuredClone(profile)
  const expected = stampedLogs(before, from)
  const switched = switcher(profile, to)
  expect(switched, 'switch result').toBe(true)
  expect(profile.unit, 'switched unit').toBe(to)
  expect({ active: profile.active, workouts: profile.workouts, bodyweight: profile.bodyweight }, 'logged history').toEqual(expected)
})

const switchingRefusesWhileActive = switcher => fc.property(activeProfile, profile => {
  const before = structuredClone(profile)
  const result = switcher(profile, otherUnit(profile.unit))
  expect(result, 'switch refusal').toBe(false)
  expect(profile, 'refused Profile').toEqual(before)
})

const rewritesLoggedWeights = (profile, unit) => {
  const switched = switchUnit(profile, unit)
  if (!switched) return switched
  for (const workout of profile.workouts) {
    for (const entry of workout.entries) {
      for (const set of entry.sets) set.weight = normalizeWeight(set.weight, 'kg', 'lb')
    }
  }
  for (const weighIn of profile.bodyweight) weighIn.weight = normalizeWeight(weighIn.weight, 'kg', 'lb')
  return switched
}

const ignoresActive = (profile, unit) => {
  const active = profile.active
  profile.active = null
  try {
    return switchUnit(profile, unit)
  } finally {
    profile.active = active
  }
}

describe('normalizeWeight round trip', () => {
  it('keeps a load within 0.1 kg and 0.2 lb after converting there and back', async () => {
    expect(await failureOf(roundTrips(normalizeWeight))).toBeNull()
  })

  it('catches a conversion that skips lb to kg', async () => {
    const report = await failureInCI(roundTrips(skipsLbToKg))
    expect(report).toContain('Property failed after')
    expect(report).toContain('kg round trip')
  })
})

describe('switchUnit keeps logged history', () => {
  it('keeps every logged number and stamp and stamps unstamped Workouts and Weigh-ins with the outgoing unit', async () => {
    expect(await failureOf(switchingKeepsLoggedHistory(switchUnit))).toBeNull()
  })

  it('catches a switch that rewrites logged weights', async () => {
    const report = await failureInCI(switchingKeepsLoggedHistory(rewritesLoggedWeights))
    expect(report).toContain('Property failed after')
    expect(report).toContain('logged history')
  })

  it('refuses while a Workout is active and leaves the Profile unchanged', async () => {
    expect(await failureOf(switchingRefusesWhileActive(switchUnit))).toBeNull()
  })

  it('catches a switch that ignores an active Workout', async () => {
    const report = await failureInCI(switchingRefusesWhileActive(ignoresActive))
    expect(report).toContain('Property failed after')
    expect(report).toContain('switch refusal')
  })
})
