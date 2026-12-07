import { beforeAll, describe, expect, it } from 'vitest'
import { admit } from './profile/admit.js'
import { readProspectivePrescription } from './prospective-prescription.js'

/**
 * #372 renamed set-row keys `reps` → `r` and `seconds` → `sec` in the schema 1 → 2 step and removed the
 * progression code that read the old keys. A Milestone cue built from an old Profile must read the same
 * as the one built from the same Profile written with the new keys.
 */

/** Rename the set-row keys the way a version-1 Profile stored them. @param {any} set */
const oldKeys = set => {
  const { r, sec, ...rest } = set
  return { ...rest, ...(r !== undefined ? { reps: r } : {}), ...(sec !== undefined ? { seconds: sec } : {}) }
}

/**
 * @param {boolean} old - Write the sets with the version-1 keys.
 * @param {Array<{ id: string, target: Record<string, any>, prior: any[], today: any[] }>} lifts
 */
function profileOf(old, lifts) {
  const rows = (/** @type {any[]} */ sets) => sets.map(s => (old ? oldKeys(s) : s))
  const entry = (/** @type {any} */ l, /** @type {any[]} */ sets) => ({ id: l.id, target: l.target, sets: rows(sets) })
  return {
    schemaVersion: old ? 1 : 2,
    unit: 'kg',
    routines: [{ id: 'r-1', name: 'Day', prog: 'linear', ex: [] }],
    workouts: [
      { id: 'w-1', date: '2026-06-01', start: 1, end: 2, routineId: 'r-1', name: 'Day', bw: null, unit: 'kg', entries: lifts.map(l => entry(l, l.prior)) },
    ],
    active: {
      id: 'a-1', date: '2026-06-08', start: 1000, routineId: 'r-1', name: 'Day', bw: null, unit: 'kg', cur: 0,
      entries: lifts.map(l => entry(l, l.today)),
    },
  }
}

const lifts = [
  {
    id: 'barbell-bench-press',
    target: { mode: 'reps', reps: 5, weight: 60, prog: 'linear', sets: 2 },
    prior: [{ r: 5, weight: 60, done: true }, { r: 5, weight: 60, done: true }],
    today: [{ r: 5, weight: 60, done: true }, { r: 5, weight: 60, done: true }],
  },
  {
    id: 'dumbbell-curl',
    target: { mode: 'reps', reps: 12, repsMin: 8, weight: 14, prog: 'double', sets: 2 },
    prior: [{ r: 10, weight: 14, done: true }, { r: 9, weight: 14, done: true }],
    today: [{ r: 12, weight: 14, done: true }, { r: 12, weight: 14, done: true }],
  },
  {
    id: 'plank',
    target: { mode: 'time', sec: 45, prog: 'time', sets: 2 },
    prior: [{ sec: 45, done: true }, { sec: 45, done: true }],
    today: [{ sec: 50, done: true }, { sec: 45, done: true }],
  },
]

/** @param {boolean} old */
function cues(old) {
  const S = /** @type {any} */ (admit(profileOf(old, lifts)))
  const reading = readProspectivePrescription(S.active, S)
  return lifts.map((l, i) => l.today.map((_, s) => reading.milestone(i, s)))
}

describe('Milestone cues from old reps/seconds sets', () => {
  /** @type {ReturnType<typeof cues>} */ let fromNew
  /** @type {ReturnType<typeof cues>} */ let fromOld
  beforeAll(() => {
    fromNew = cues(false)
    fromOld = cues(true)
  })

  it('reads the same cue through admit as the Profile written with r/sec', () => {
    expect(fromOld).toEqual(fromNew)
  })

  it('does so with real cues, not a pair of nulls', () => {
    // Linear: the last planned Set unlocks the next load.
    expect(fromOld[0][1]).toMatchObject({ kind: 'unlocked', inc: 2.5, unit: 'kg' })
    // Double progression reads its reps from the renamed key; add-time reads its seconds.
    expect(fromOld[1][0]).toMatchObject({ kind: 'hit', label: '12/12 reps · On track' })
    expect(fromOld[1][1]).toMatchObject({ kind: 'unlocked', inc: 2.5, unit: 'kg' })
    expect(fromOld[2][0]).toMatchObject({ label: '50s hold' })
    expect(fromOld[2][1]).toMatchObject({ label: expect.stringContaining('+5s unlocked next session') })
  })
})
