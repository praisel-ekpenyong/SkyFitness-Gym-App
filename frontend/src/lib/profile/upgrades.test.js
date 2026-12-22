import { describe, expect, it } from 'vitest'
import {
  DEF, SCHEMA_VERSION, NewerProfileError, isNewerProfile, normalizeState, prepareBackup,
} from './index.js'

const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)
import { schemaVersionOf, upgrade } from './upgrades.ts'

const legacy = () => ({
  showRir: true,
  unit: 'lb',
  topW: { '0025': 100 },
  workouts: [{
    id: 'w1', date: '2026-01-02', start: 2,
    entries: [{ id: '0025', topW: 100, sets: [{ warmup: true, weight: 40, r: 5, done: true }] }],
  }],
  routines: [],
})

const newer = () => ({ ...legacy(), schemaVersion: SCHEMA_VERSION + 1 })

describe('Profile schema version', () => {
  it('stamps the shipped DEF and a fresh Profile at the current schema version', () => {
    expect(DEF.schemaVersion).toBe(SCHEMA_VERSION)
    expect(normalizeState(null, Date.now()).schemaVersion).toBe(SCHEMA_VERSION)
  })

  it('reads a Profile with no version as version 0', () => {
    expect(schemaVersionOf(null)).toBe(0)
    expect(schemaVersionOf(undefined)).toBe(0)
    expect(schemaVersionOf({})).toBe(0)
    expect(schemaVersionOf(legacy())).toBe(0)
    expect(schemaVersionOf({ schemaVersion: 0 })).toBe(0)
    expect(schemaVersionOf({ schemaVersion: 1 })).toBe(1)
  })

  it('runs the 0 → 1 step on a version-0 Profile and stamps the current version, values untouched', () => {
    const raw = legacy()
    const out = admit(raw)
    expect(out.schemaVersion).toBe(SCHEMA_VERSION)
    expect(out.effort).toBe('rir')
    expect(out).not.toHaveProperty('showRir')
    expect(out.workouts[0].entries[0].sets[0]).toEqual({ weight: 40, r: 5, done: true, phase: 'warmup' })
    expect(out.unit).toBe('lb')
    expect(out.topW).toEqual({ '0025': 100 })
    expect(out.workouts[0].entries[0].topW).toBe(100)
    expect(raw).not.toHaveProperty('schemaVersion')
    expect(raw.showRir).toBe(true)
  })

  it('never fills a missing unit stamp: only a unit switch does that (ADR 0031)', () => {
    const raw = { ...legacy(), bodyweight: [{ date: '2026-01-01', weight: 80, t: 1 }] }
    for (const out of [admit(raw), normalizeState(raw, Date.now()), admit(admit(raw))]) {
      expect(out.workouts[0]).not.toHaveProperty('unit')
      expect(out.bodyweight[0]).toEqual({ date: '2026-01-01', weight: 80, t: 1 })
    }
  })

  it('upgrades through normalizeState too, which every way in uses', () => {
    const out = normalizeState(legacy(), Date.now())
    expect(out.schemaVersion).toBe(SCHEMA_VERSION)
    expect(out.effort).toBe('rir')
    expect(out.workouts[0].entries[0].sets[0].phase).toBe('warmup')
  })

  it('admits a Profile already at the current version as stored', () => {
    const once = admit(legacy())
    expect(admit(once)).toEqual(once)
    expect(normalizeState(JSON.parse(JSON.stringify(once)), Date.now())).toEqual(normalizeState(once, Date.now()))
  })
})

describe('upgrade runs ordered steps from the stored version', () => {
  const steps = seen => [
    S => { seen.push('0→1'); return { ...S, a: 'one' } },
    S => { seen.push('1→2'); return { ...S, b: 'two' } },
    S => { seen.push('2→3'); return { ...S, c: 'three' } },
  ]

  it('runs every step, in order, on a version-0 Profile', () => {
    const seen = []
    expect(upgrade({ x: 1 }, 0, steps(seen))).toEqual({ x: 1, a: 'one', b: 'two', c: 'three' })
    expect(seen).toEqual(['0→1', '1→2', '2→3'])
  })

  it('skips the steps a Profile has already taken', () => {
    const seen = []
    expect(upgrade({ x: 1 }, 2, steps(seen))).toEqual({ x: 1, c: 'three' })
    expect(seen).toEqual(['2→3'])
    const none = []
    expect(upgrade({ x: 1 }, 3, steps(none))).toEqual({ x: 1 })
    expect(none).toEqual([])
  })
})

describe('a Profile from a newer Sky is never admitted', () => {
  it('names the refusal and carries the version it refused', () => {
    let err
    try { admit(newer()) } catch (e) { err = e }
    expect(err).toBeInstanceOf(NewerProfileError)
    expect(err.name).toBe('NewerProfileError')
    expect(err.version).toBe(SCHEMA_VERSION + 1)
    expect(err.message).toBe('this Profile was saved by a newer version of Sky')
  })

  it('admit and normalizeState refuse it', () => {
    expect(isNewerProfile(newer())).toBe(true)
    expect(() => admit(newer())).toThrow(NewerProfileError)
    expect(() => normalizeState(newer(), Date.now())).toThrow(NewerProfileError)
  })

  it('refuses a version it cannot read, rather than guess it is old', () => {
    for (const schemaVersion of ['1', -1, 1.5, null, {}]) {
      expect(isNewerProfile({ schemaVersion }), String(schemaVersion)).toBe(true)
      expect(() => admit({ schemaVersion })).toThrow(NewerProfileError)
    }
  })

  it('admits its own version and every older one', () => {
    expect(isNewerProfile({})).toBe(false)
    expect(isNewerProfile({ schemaVersion: 0 })).toBe(false)
    expect(isNewerProfile({ schemaVersion: SCHEMA_VERSION })).toBe(false)
  })
})

describe('the restore path and the schema version', () => {
  it('refuses a backup from a newer Sky with a clear message, before anything is cleaned', () => {
    expect(() => prepareBackup(newer(), NOW)).toThrow(/newer version of Sky/)
    expect(() => prepareBackup({ schemaVersion: SCHEMA_VERSION + 1 }, NOW)).toThrow(/newer version of Sky/)
  })

  it('upgrades a version-0 backup from 0 and stamps it, as boot does', () => {
    const { profile: S } = prepareBackup(legacy(), NOW)
    expect(S.schemaVersion).toBe(SCHEMA_VERSION)
    expect(S.workouts[0].entries[0].sets[0]).toEqual({ weight: 40, r: 5, done: true, phase: 'warmup' })
    expect(S.effort).toBe('rir')
    expect(S).not.toHaveProperty('showRir')
  })

  it('keeps the version a current backup carries', () => {
    const backup = admit(legacy())
    const { profile } = prepareBackup(backup, NOW)
    expect(profile.schemaVersion).toBe(SCHEMA_VERSION)
    expect(profile.workouts).toEqual(backup.workouts)
  })
})

describe('the 1 → 2 step: old set keys and the dead exWeights cache', () => {
  const v1 = () => ({
    schemaVersion: 1,
    unit: 'kg',
    exWeights: { '0025': { weight: 100, date: '2026-01-01' } },
    workouts: [{
      id: 'w1', date: '2026-01-02', start: 2,
      entries: [{ id: '0025', sets: [{ weight: 60, reps: 8, done: true }, { weight: 0, seconds: 45, done: true }] }],
    }],
    active: { id: 'a1', date: '2026-01-03', start: 3, entries: [{ id: '0025', sets: [{ weight: 60, reps: 5 }] }] },
    routines: [],
  })

  it('renames reps to r and seconds to sec in finished Workouts and the Active workout, values untouched', () => {
    const out = admit(v1())
    expect(out.schemaVersion).toBe(SCHEMA_VERSION)
    expect(out.workouts[0].entries[0].sets).toEqual([{ weight: 60, r: 8, done: true }, { weight: 0, sec: 45, done: true }])
    expect(out.active.entries[0].sets[0]).toMatchObject({ weight: 60, r: 5 })
    expect(out.active.entries[0].sets[0]).not.toHaveProperty('reps')
  })

  it('keeps the current key when a row carries both', () => {
    const raw = v1()
    raw.workouts[0].entries[0].sets = [{ weight: 60, r: 10, reps: 8 }, { weight: 0, sec: 50, seconds: 45 }]
    expect(admit(raw).workouts[0].entries[0].sets).toEqual([{ weight: 60, r: 10 }, { weight: 0, sec: 50 }])
  })

  it('keeps a zero current key rather than taking the old value', () => {
    const raw = v1()
    raw.workouts[0].entries[0].sets = [{ weight: 60, r: 0, reps: 8 }, { weight: 0, sec: 0, seconds: 45 }]
    expect(admit(raw).workouts[0].entries[0].sets).toEqual([{ weight: 60, r: 0 }, { weight: 0, sec: 0 }])
  })

  it('renames around null sets, entries and Workouts in an old Profile', () => {
    const raw = v1()
    raw.workouts = [null, { id: 'w2', entries: [null, { id: '0025', sets: [null, { weight: 60, reps: 5 }] }] }]
    raw.active = null
    const out = admit(raw)
    expect(out.workouts).toHaveLength(1)
    expect(out.workouts[0].entries).toEqual([{ id: '0025', sets: [null, { weight: 60, r: 5 }] }])
  })

  it('takes the old value when the current key is null, as the old read did', () => {
    const raw = v1()
    raw.workouts[0].entries[0].sets = [{ weight: 60, r: null, reps: 8 }, { weight: 0, sec: null, seconds: 45 }]
    expect(admit(raw).workouts[0].entries[0].sets).toEqual([{ weight: 60, r: 8 }, { weight: 0, sec: 45 }])
  })

  it('leaves a Profile with no old keys as the same objects', () => {
    const raw = { ...v1(), schemaVersion: 1, exWeights: undefined }
    raw.workouts[0].entries[0].sets = [{ weight: 60, r: 8 }]
    delete raw.active
    const out = admit(raw)
    expect(out.workouts[0].entries[0].sets).toBe(raw.workouts[0].entries[0].sets)
  })

  it('drops exWeights and is idempotent', () => {
    const out = admit(v1())
    expect(out).not.toHaveProperty('exWeights')
    expect(admit(out)).toEqual(out)
  })

  it('takes a version-0 Profile through both steps', () => {
    const raw = { ...v1(), showRir: false }
    delete raw.schemaVersion
    const out = admit(raw)
    expect(out.workouts[0].entries[0].sets[0]).toEqual({ weight: 60, r: 8, done: true })
    expect(out).not.toHaveProperty('exWeights')
  })

  it('drops exWeights from a Profile with a clashing custom exercise id', () => {
    const out = admit({ ...v1(), customEx: [{ id: '0025', name: 'Mine', bodyPart: 'chest', eq: 'custom', custom: true }] })
    expect(out.customEx[0].id).not.toBe('0025')
    expect(out).not.toHaveProperty('exWeights')
  })
})

describe('the 2 → 3 step: Routine emoji becomes icon', () => {
  it('moves routine.emoji to routine.icon and removes emoji, preserving legacy emoji values', () => {
    const raw = {
      schemaVersion: 2,
      routines: [
        { id: 'r1', name: 'Push', emoji: '💪', ex: [] },
        { id: 'r2', name: 'Pull', emoji: 'pullup', ex: [] },
      ],
    }
    const out = admit(raw)
    expect(out.schemaVersion).toBe(SCHEMA_VERSION)
    expect(out.schemaVersion).toBeGreaterThanOrEqual(3)
    expect(out.routines[0]).toEqual({ id: 'r1', name: 'Push', icon: '💪', ex: [] })
    expect(out.routines[0]).not.toHaveProperty('emoji')
    expect(out.routines[1]).toEqual({ id: 'r2', name: 'Pull', icon: 'pullup', ex: [] })
    expect(out.routines[1]).not.toHaveProperty('emoji')
    expect(raw.routines[0].emoji).toBe('💪')
  })

  it('keeps a null icon rather than reviving the emoji, skips routines without one, and tolerates untidy rows', () => {
    const out = admit({
      schemaVersion: 2,
      routines: [
        null,
        { id: 'r1', name: 'Push', icon: null, emoji: '💪', ex: [] },
        { id: 'r2', name: 'Pull', icon: 'barbell', ex: [] },
      ],
    })
    expect(out.routines).toEqual([
      { id: 'r1', name: 'Push', icon: null, ex: [] },
      { id: 'r2', name: 'Pull', icon: 'barbell', ex: [] },
    ])
    expect(admit({ schemaVersion: 2, routines: 'nope' }).routines).toEqual([])
  })

  it('keeps icon when a routine carries both icon and emoji, and removes emoji', () => {
    const raw = {
      schemaVersion: 2,
      routines: [{ id: 'r1', name: 'Push', icon: 'barbell', emoji: '💪', ex: [] }],
    }
    const out = admit(raw)
    expect(out.routines[0]).toEqual({ id: 'r1', name: 'Push', icon: 'barbell', ex: [] })
    expect(out.routines[0]).not.toHaveProperty('emoji')
  })
})
