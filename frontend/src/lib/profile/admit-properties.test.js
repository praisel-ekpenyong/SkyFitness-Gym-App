import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { admit as admitShape } from './admit.ts'
import { NewerProfileError, SCHEMA_VERSION, normalizeState } from './index.ts'
import { assertProfileInvariants } from './invariants.ts'
import { anyBackup, anyProfileRecord, loggedWorkouts, trainingLog, writeProfile } from '../../test/profile-arbitraries.js'
import { failureInCI, failureOf } from '../../test/properties.js'

const NOW = new Date(2026, 0, 5, 12).getTime()
const admit = raw => normalizeState(raw, NOW)

function admittedOrRefused(admission, raw) {
  try {
    return admission(raw)
  } catch (error) {
    if (error instanceof NewerProfileError) return null
    throw error
  }
}

const setsOf = profile => [...profile.workouts, ...(profile.active ? [profile.active] : [])]
  .flatMap(workout => workout.entries.flatMap(entry => entry.sets))

const isRating = (value, isAboveFloor) => value == null || (typeof value === 'number' && isAboveFloor(value) && value <= 10)

const isAmount = value => value == null || (typeof value === 'number' && value >= 0)

const admitsOnlySoundProfiles = admission => fc.property(anyBackup, raw => {
  const profile = admittedOrRefused(admission, raw)
  if (!profile) return
  assertProfileInvariants(profile)
  for (const set of setsOf(profile)) {
    expect(isAmount(set.weight), `weight ${JSON.stringify(set.weight)}`).toBe(true)
    expect(isAmount(set.r), `reps ${JSON.stringify(set.r)}`).toBe(true)
    expect(isRating(set.rir, rir => rir >= 0), `rir ${JSON.stringify(set.rir)}`).toBe(true)
    expect(isRating(set.rpe, rpe => rpe > 0), `rpe ${JSON.stringify(set.rpe)}`).toBe(true)
  }
})

const admitsTwiceTheSame = (admission, backups) => fc.property(backups, raw => {
  const once = admittedOrRefused(admission, raw)
  if (!once) return
  expect(admission(structuredClone(once))).toEqual(once)
})

const byName = (a, b) => (a.name < b.name ? -1 : 1)
const readWorkouts = profile => profile.workouts
  .map(({ name, date, entries }) => ({ name, date, sets: entries.map(entry => entry.sets) }))
  .sort(byName)

const upgradesWithoutLoss = (admission, version) => fc.property(trainingLog, log => {
  const profile = admission(writeProfile(version, log))
  assertProfileInvariants(profile)
  expect(readWorkouts(profile)).toEqual(loggedWorkouts(log))
  expect(profile.effort).toBe('rir')
  expect(profile).not.toHaveProperty('exWeights')
  expect(profile.routines).toEqual([{ id: 'r1', name: 'Push', icon: 'barbell', ex: [] }])
})

const eachSet = (profile, change) => ({
  ...profile,
  workouts: profile.workouts.map(workout => ({
    ...workout,
    entries: workout.entries.map(entry => ({ ...entry, sets: entry.sets.map(change) })),
  })),
})
const plantInSets = junk => raw => eachSet(admit(raw), set => ({ ...set, ...junk }))
const plantInWorkouts = junk => raw => {
  const profile = admit(raw)
  return { ...profile, workouts: profile.workouts.map(workout => ({ ...workout, ...junk })) }
}
const plantInEntries = junk => raw => {
  const profile = admit(raw)
  return {
    ...profile,
    workouts: profile.workouts.map(workout => ({ ...workout, entries: workout.entries.map(entry => ({ ...entry, ...junk })) })),
  }
}

describe('admission of any JSON', () => {
  it('returns a Profile that keeps every invariant, or refuses it', async () => {
    expect(await failureOf(admitsOnlySoundProfiles(admit))).toBeNull()
  })

  it.each([
    ['a negative weight', plantInSets({ weight: -60 })],
    ['a negative rep count', plantInSets({ r: -5 })],
    ['a weight that is not a number', plantInSets({ weight: 'x' })],
    ['an RIR below 0', plantInSets({ rir: -1 })],
    ['an RIR above 10', plantInSets({ rir: 100 })],
    ['an RIR that is not a number', plantInSets({ rir: 'x' })],
    ['an RPE of 0', plantInSets({ rpe: 0 })],
    ['one id on every set', plantInSets({ id: 'same' })],
    ['one id on every Workout', plantInWorkouts({ id: 'same' })],
    ['one row id on every Entry', plantInEntries({ target: { rowId: 'same' } })],
  ])('catches an admission that lets through %s', async (_, broken) => {
    expect(await failureInCI(admitsOnlySoundProfiles(broken))).toContain('Property failed after')
  })

  it('catches an admission that crashes instead of refusing', async () => {
    const crashes = raw => {
      for (const workout of raw?.workouts ?? []) if ('start' in workout) break
      return admit(raw)
    }
    expect(await failureInCI(admitsOnlySoundProfiles(crashes))).toContain('Property failed after')
  })
})

describe('admitting an admitted Profile', () => {
  it.each([
    ['normalizeState', admit, anyBackup],
    ['admit', admitShape, anyProfileRecord],
  ])('changes nothing the second time through %s', async (_, admission, backups) => {
    expect(await failureOf(admitsTwiceTheSame(admission, backups))).toBeNull()
  })

  it('catches an admission that gives every Workout a new id each time', async () => {
    let issued = 0
    const broken = raw => {
      const profile = admit(raw)
      return { ...profile, workouts: profile.workouts.map(workout => ({ ...workout, id: `new-${issued++}` })) }
    }
    expect(await failureInCI(admitsTwiceTheSame(broken, anyBackup))).toContain('Property failed after')
  })
})

describe.each(Array.from({ length: SCHEMA_VERSION }, (_, version) => version))('a Profile saved at schema version %i', version => {
  it('reaches the current version with every finished Workout and set', async () => {
    expect(await failureOf(upgradesWithoutLoss(admit, version))).toBeNull()
  })

  it('catches a Profile stamped current without its upgrade steps', async () => {
    const skipsUpgrades = raw => admit({ ...raw, schemaVersion: SCHEMA_VERSION })
    expect(await failureInCI(upgradesWithoutLoss(skipsUpgrades, version))).toContain('Property failed after')
  })

  it('catches an upgrade that loses what a set counted', async () => {
    const losesCounts = raw => eachSet(admit(raw), ({ r: _r, sec: _sec, ...set }) => set)
    const report = await failureInCI(upgradesWithoutLoss(losesCounts, version))
    expect(report).toContain('Property failed after')
    expect(report).toMatch(/"count":\d+/)
  })

  it('catches an admission that loses a Workout sharing an id with another', async () => {
    const dropsRepeats = raw => {
      const seen = new Set()
      return admit({ ...raw, workouts: raw.workouts.filter(({ id }) => !seen.has(id) && seen.add(id)) })
    }
    expect(await failureInCI(upgradesWithoutLoss(dropsRepeats, version))).toContain('Property failed after')
  })
})
