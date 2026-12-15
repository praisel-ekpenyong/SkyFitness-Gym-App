import { describe, expect, it } from 'vitest'
import { normalizeState, toStoredProfile } from './index.js'

const NOW = Date.UTC(2026, 0, 5)

const stored = () => ({
  bodyweight: [{ d: '2026-01-02', w: 80.5, t: 1 }],
  customEx: [{ id: 'c1', n: 'Cable fly', bp: 'chest', eq: 'custom', custom: true }],
  routines: [{ id: 'r1', name: 'Push', icon: 'dumbbell', ex: [{ id: '0025', rowId: 'a', sets: 3, sg: 's1', n: 'Bench' }] }],
  workouts: [{
    id: 'w1', d: '2026-01-02', start: 2, end: 3, name: 'Push', bw: 80,
    entries: [{
      id: '0025', sg: 's1', n: 'Bench',
      target: { sets: 3, weight: 60, sg: 's1' },
      muscleSnapshot: { n: 'Bench', bp: 'chest' },
      exercise: { id: '0025', n: 'Bench', bp: 'chest' },
      sets: [{ w: 60, r: 5, done: true }],
    }],
  }],
  active: {
    id: 'a1', d: '2026-01-03', start: 5, cur: 0, name: 'Pull', routineId: null, bw: null,
    entries: [{ id: '0030', sg: 's2', sets: [{ id: 'x', w: 40, r: 8, done: false }] }],
  },
})

describe('admit gives the five short stored keys their in-memory names', () => {
  it('renames them on every record that carries them', () => {
    const S = normalizeState(stored(), NOW)
    expect(S.bodyweight[0]).toMatchObject({ date: '2026-01-02', weight: 80.5 })
    expect(S.customEx[0]).toMatchObject({ name: 'Cable fly', bodyPart: 'chest' })
    expect(S.routines[0].ex[0]).toMatchObject({ group: 's1', name: 'Bench' })
    const w = S.workouts[0]
    expect(w.date).toBe('2026-01-02')
    expect(w.entries[0]).toMatchObject({ group: 's1', name: 'Bench' })
    expect(w.entries[0].target).toMatchObject({ group: 's1', weight: 60 })
    expect(w.entries[0].muscleSnapshot).toMatchObject({ name: 'Bench', bodyPart: 'chest' })
    expect(w.entries[0].exercise).toMatchObject({ name: 'Bench', bodyPart: 'chest' })
    expect(w.entries[0].sets[0]).toMatchObject({ weight: 60, r: 5 })
    expect(S.active.date).toBe('2026-01-03')
    expect(S.active.entries[0].group).toBe('s2')
    expect(S.active.entries[0].sets[0].weight).toBe(40)
  })

  it('leaves no short key behind, and leaves bw and a Workout name alone', () => {
    const S = normalizeState(stored(), NOW)
    const json = JSON.stringify(S)
    for (const k of ['"d":', '"w":', '"n":', '"bp":', '"sg":']) expect(json).not.toContain(k)
    expect(S.workouts[0]).toMatchObject({ name: 'Push', bw: 80 })
  })

  it('is idempotent: a second admission changes nothing', () => {
    const once = normalizeState(stored(), NOW)
    expect(normalizeState(once, NOW)).toEqual(once)
  })

  it('keeps the stored n when a disk record holds both n and name (ADR 0027), and drops the old name', () => {
    const S = normalizeState({ customEx: [{ id: 'c1', n: 'New', name: 'Old', bp: 'chest' }] }, NOW)
    expect(S.customEx[0].name).toBe('New')
    expect(S.customEx[0]).not.toHaveProperty('n')
  })
})

describe('toStoredProfile writes the disk form', () => {
  it('writes n to disk for a legacy Routine Target and Workout Entry that held only name', () => {
    const legacy = {
      routines: [{ id: 'r1', name: 'Push', ex: [{ id: '0025', rowId: 'a', sets: 3, name: 'Bench' }] }],
      workouts: [{ id: 'w1', d: '2026-01-02', start: 2, end: 3, name: 'Push', entries: [{ id: '0025', name: 'Bench', sets: [] }] }],
    }
    const S = normalizeState(legacy, NOW)
    expect(S.routines[0].ex[0].name).toBe('Bench')
    expect(S.workouts[0].entries[0].name).toBe('Bench')
    const out = toStoredProfile(S)
    expect(out.routines[0].ex[0]).toMatchObject({ n: 'Bench' })
    expect(out.routines[0].ex[0]).not.toHaveProperty('name')
    expect(out.workouts[0].entries[0]).toMatchObject({ n: 'Bench' })
    expect(out.workouts[0].entries[0]).not.toHaveProperty('name')
    expect(out.workouts[0]).toMatchObject({ name: 'Push' })
    expect(normalizeState(out, NOW)).toEqual(S)
  })

  it('reverses the map so an older build reads what this one writes', () => {
    const S = normalizeState(stored(), NOW)
    const out = toStoredProfile(S)
    expect(out.workouts[0].d).toBe('2026-01-02')
    expect(out.bodyweight[0]).toMatchObject({ d: '2026-01-02', w: 80.5 })
    expect(out.workouts[0].entries[0].sets[0]).toMatchObject({ w: 60 })
    expect(out.workouts[0].entries[0]).toMatchObject({ sg: 's1', n: 'Bench' })
    expect(out.workouts[0].entries[0].target).toMatchObject({ sg: 's1', weight: 60 })
    expect(out.workouts[0].entries[0].target).not.toHaveProperty('group')
    expect(out.workouts[0].entries[0].muscleSnapshot).toEqual({ n: 'Bench', bp: 'chest' })
    expect(out.workouts[0].entries[0].exercise).toEqual({ id: '0025', n: 'Bench', bp: 'chest' })
    expect(out.workouts[0]).toMatchObject({ name: 'Push', bw: 80 })
    expect(out.customEx[0]).toMatchObject({ n: 'Cable fly', bp: 'chest' })
    expect(out.active.entries[0].sets[0].w).toBe(40)
  })

  it('round-trips: admit(toStoredProfile(admit(x))) equals admit(x)', () => {
    const S = normalizeState(stored(), NOW)
    expect(normalizeState(toStoredProfile(S), NOW)).toEqual(S)
  })

  it('leaves an already-stored Profile unchanged', () => {
    const raw = stored()
    const out = toStoredProfile(raw)
    expect(out).toEqual(raw)
    expect(out.workouts).toEqual(raw.workouts)
    expect(out.routines).toEqual(raw.routines)
  })

  it('leaves untidy rows and collections as they are', () => {
    const untidy = { workouts: [null, { date: '2026-01-02', entries: [null, { name: 'Bench', sets: [null] }] }], routines: 'nope' }
    const out = toStoredProfile(untidy)
    expect(out.workouts[0]).toBeNull()
    expect(out.workouts[1].d).toBe('2026-01-02')
    expect(out.workouts[1].entries[0]).toBeNull()
    expect(out.workouts[1].entries[1]).toEqual({ n: 'Bench', sets: [null] })
    expect(out.routines).toBe('nope')
  })

  it('does not change its input', () => {
    const S = normalizeState(stored(), NOW)
    const before = structuredClone(S)
    toStoredProfile(S)
    expect(S).toEqual(before)
  })
})
