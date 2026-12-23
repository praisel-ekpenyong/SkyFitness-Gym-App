import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { isNewerProfile, normalizeState, toStoredProfile } from './index.ts'
import { profileText } from './text.ts'
import { anyProfileRecord } from '../../test/profile-arbitraries.js'
import { failureOf } from '../../test/properties.js'
import { countingReads } from '../../test/counting-reads.js'

const NOW = Date.UTC(2026, 11, 23)

describe('profileText writes what JSON.stringify would write', () => {
  it('for any stored Profile, first time and again', async () => {
    expect(await failureOf(fc.property(anyProfileRecord.filter(raw => !isNewerProfile(raw)), raw => {
      const stored = toStoredProfile(normalizeState(raw, NOW))
      const plain = JSON.stringify(stored)
      expect(profileText(stored)).toBe(plain)
      expect(profileText(stored)).toBe(plain)
    }))).toBeNull()
  })

  it('for rows and fields that hold nothing', () => {
    const untidy = { workouts: [null, undefined, 'w'], bodyweight: undefined, routines: undefined, unit: 'kg' }
    expect(profileText(untidy)).toBe('{"workouts":[null,null,"w"],"unit":"kg"}')
    expect(profileText(null)).toBe('null')
    expect(profileText({ workouts: 'nope' })).toBe('{"workouts":"nope"}')
  })
})

describe('saving after a change to the Active workout', () => {
  const logged = id => ({ id, date: '2026-12-01', start: 1, end: 2, name: 'Push', entries: [{ id: '0025', sets: [{ weight: 60, r: 8, done: true }] }] })
  const active = weight => ({ id: 'a', date: '2026-12-23', entries: [{ id: '0025', sets: [{ weight, r: 8, done: false }] }] })

  it('writes the new set and does not read a finished Workout or Weigh-in again', () => {
    const log = countingReads([logged('w1'), logged('w2')])
    const weighIns = countingReads([{ date: '2026-12-01', weight: 80 }])
    const S = { workouts: log.rows, bodyweight: weighIns.rows, active: active(60) }
    profileText(toStoredProfile(S))
    expect(log.reads()).toBeGreaterThan(0)
    log.reset()
    weighIns.reset()

    const saved = JSON.parse(profileText(toStoredProfile({ ...S, active: active(62.5) })))
    expect(saved.active.entries[0].sets[0].w).toBe(62.5)
    expect(saved.workouts.map(w => w.id)).toEqual(['w1', 'w2'])
    expect(log.reads()).toBe(0)
    expect(weighIns.reads()).toBe(0)
  })

  it('writes a Workout that took the place of another', () => {
    const S = { workouts: [logged('w1'), logged('w2')] }
    profileText(toStoredProfile(S))
    const changed = { ...S.workouts[1], name: 'Pull' }
    const saved = JSON.parse(profileText(toStoredProfile({ ...S, workouts: [S.workouts[0], changed] })))
    expect(saved.workouts.map(w => w.name)).toEqual(['Push', 'Pull'])
  })
})
