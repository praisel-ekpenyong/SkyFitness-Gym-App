import { describe, it, expect } from 'vitest'
import { nextPrescription, policyFor, applyPrescription, workoutProgressionItems, evaluateSetMilestone } from './progression.js'
import { readProspectivePrescription } from './prospective-prescription.js'
import { MIN_TIME_SEC } from './progression-stream.js'
import { EXDB } from './exercises.js'

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id

const day = i => `2026-01-${String(i + 1).padStart(2, '0')}`
const state = workouts => ({ unit: 'kg', workouts })
const sessionOf = (i, target, rows, plan) => ({ date: day(i), routineId: null, entries: [{ id: LIFT, target, plan, sets: rows }] })
const reps = (w, r, n = 3) => Array.from({ length: n }, () => ({ weight: w, r, done: true }))
const holds = (sec, n = 2) => Array.from({ length: n }, () => ({ sec, weight: 0, done: true }))

describe('a Deload in the history restarts the linear run', () => {
  const LINEAR = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const T = { sets: 3, reps: 5, weight: 60 }
  const miss = (i, plan) => sessionOf(i, T, reps(60, 3), plan)

  it('counts only the misses after a Deload recorded on an older session', () => {
    const S = state([miss(0, { kind: 'deload', weight: 60 }), miss(1), miss(2)])
    expect(nextPrescription(S, LINEAR)).toMatchObject({ kind: 'hold', weight: 60 })
  })

  it('counts only the misses after a Deload in the middle of the history', () => {
    const S = state([miss(0), miss(1, { kind: 'deload', weight: 60 }), miss(2), miss(3)])
    expect(nextPrescription(S, LINEAR)).toMatchObject({ kind: 'hold', weight: 60 })
  })

  it('deloads again once three misses follow the Deload', () => {
    const S = state([miss(0, { kind: 'deload', weight: 60 }), miss(1), miss(2), miss(3)])
    expect(nextPrescription(S, LINEAR).kind).toBe('deload')
  })
})

describe('reaching the aimed rep count exactly counts as progress', () => {
  const DOUBLE = { id: LIFT, sets: 3, reps: 12, repsMin: 10, weight: 40, prog: 'double' }
  const T = { sets: 3, reps: 12, weight: 40 }

  it('does not deload a double run that stepped up by exactly one rep last time', () => {
    const S = state([10, 11, 11, 11, 11].map((r, i) => sessionOf(i, T, reps(40, r))))
    expect(nextPrescription(S, DOUBLE)).toMatchObject({ kind: 'hold', weight: 40, reps: 12 })
  })

  it('deloads a double run once four sessions in a row made no progress', () => {
    const S = state([10, 10, 10, 10, 10].map((r, i) => sessionOf(i, T, reps(40, r))))
    expect(nextPrescription(S, DOUBLE).kind).toBe('deload')
  })
})

describe('reaching the aimed hold exactly counts as progress', () => {
  const TIME = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }
  const T = { sets: 2, sec: 45, mode: 'time' }
  const held = (i, sec) => sessionOf(i, T, holds(sec))

  it('does not deload a timed run that gained exactly the increment last time', () => {
    const S = state([held(0, 30), held(1, 35), held(2, 35), held(3, 35)])
    expect(nextPrescription(S, TIME)).toMatchObject({ kind: 'hold', sec: 40 })
  })

  it('counts sessions with no hold performed as no progress', () => {
    const S = state([held(0, 0), held(1, 0), held(2, 0), held(3, 0)])
    expect(nextPrescription(S, TIME).kind).toBe('deload')
  })

  it('never prescribes a hold under the shortest time', () => {
    const S = state([sessionOf(0, { sets: 2, sec: 0, mode: 'time' }, holds(0))])
    expect(nextPrescription(S, { ...TIME, sec: 0 }).sec).toBe(MIN_TIME_SEC)
  })
})

describe('applyPrescription adds sets only when the Prescription asks for more', () => {
  const row = { weight: 50, r: 5, done: false }
  it('leaves the rows alone when the Prescription sets equal the rows', () => {
    const out = applyPrescription([row, row], { kind: 'up', weight: 55, sets: 2 })
    expect(out).toHaveLength(2)
  })
  it('adds a row when the Prescription asks for one more', () => {
    const out = applyPrescription([row, row], { kind: 'up', weight: 55, sets: 3 })
    expect(out).toHaveLength(3)
    expect(out[2]).toMatchObject({ weight: 55 })
  })
  it('writes the held time onto the work rows', () => {
    const out = applyPrescription([{ sec: 30, weight: 0, done: false }], { kind: 'up', sec: 40 })
    expect(out[0].sec).toBe(40)
  })
  it('does not invent a time when the Prescription has none', () => {
    const out = applyPrescription([row], { kind: 'up', weight: 55 })
    expect('sec' in out[0]).toBe(false)
  })
})

describe('Progression summary text', () => {
  const summaryOf = (target, rows, history = []) => {
    const S = { unit: 'kg', workouts: history }
    const entry = { id: target.id, target, sets: rows }
    const active = { id: 'a', date: '2026-02-01', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    const reading = readProspectivePrescription(active, S)
    return workoutProgressionItems({ id: 'w', routineId: null, entries: [entry] }, S, reading.items)[0]
  }
  const past = (target, rows, n = 1) => Array.from({ length: n }, (_, i) => sessionOf(i, target, rows))
  const LP = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const missed = reps(60, 3)

  it('says targets stay when progression is off', () => {
    expect(summaryOf({ ...LP, prog: 'off' }, reps(60, 5)).text).toBe('Targets stay where you set them')
  })
  it('names the weight held after a miss', () => {
    expect(summaryOf(LP, missed, past(LP, missed)).text).toBe('Hold at 60 kg to solidify volume')
  })
  it('names the weight deloaded to', () => {
    expect(summaryOf(LP, missed, past(LP, missed, 3)).text).toBe('Deload to 55 kg')
  })
  it('shows the weight step with its delta on a rep-policy advance', () => {
    expect(summaryOf(LP, reps(60, 5), past(LP, reps(60, 5))).text).toBe('60 kg → 62.5 kg (+2.5 kg)')
  })
})

describe('Progression summary text by policy', () => {
  const summaryOf = (target, rows, history) => {
    const S = { unit: 'kg', workouts: history }
    const entry = { id: LIFT, target, sets: rows }
    const active = { id: 'a', date: '2026-02-01', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    const reading = readProspectivePrescription(active, S)
    return workoutProgressionItems({ id: 'w', routineId: null, entries: [entry] }, S, reading.items)[0].text
  }
  const past = (target, rows, n) => Array.from({ length: n }, (_, i) => sessionOf(i, target, rows))
  const D = { id: LIFT, sets: 3, reps: 12, repsMin: 10, weight: 40, prog: 'double' }
  const GS = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'greyskull' }
  const BW = { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
  const BWD = { id: LIFT, sets: 3, reps: 10, repsMin: 8, weight: 0, bodyweight: true, prog: 'double' }
  const TT = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }
  const text = (target, rows, n) => summaryOf(target, rows, past(target, rows, n))

  it('double: names the reps and weight to aim for on a hold', () => {
    expect(text(D, reps(40, 10), 1)).toBe('Aim for 11 reps at 40 kg')
  })
  it('double: names the weight deloaded to and the reps to rebuild', () => {
    expect(text(D, reps(40, 10), 4)).toBe('Deload to 35 kg, back to 10 reps')
  })
  it('double: names the drop after a first set below the range', () => {
    expect(text(D, reps(40, 5), 1)).toBe('Drop 2.5 kg, back to 10 reps')
  })
  it('double: shows the weight step on a Hit', () => {
    expect(text(D, reps(40, 12), 1)).toBe('40 kg → 42.5 kg (+2.5 kg)')
  })
  it('double bodyweight: aims for reps without a weight', () => {
    expect(text(BWD, reps(0, 8), 1)).toBe('Aim for 10 reps')
  })
  it('greyskull: deloads like linear', () => {
    expect(text(GS, reps(60, 3), 1)).toBe('Deload to 55 kg')
  })
  it('bodyweight linear: holds on reps, then aims for one more', () => {
    expect(text(BW, reps(0, 5), 1)).toBe('Hold at 10 reps to solidify volume')
    expect(text(BW, reps(0, 10), 1)).toBe('Aim for 11 reps')
  })
  it('time: shows the old and new hold with the gain', () => {
    expect(text(TT, holds(50), 1)).toBe('45s → 55s (+10s)')
  })
  it('time: names the hold to aim for and the deload', () => {
    expect(text(TT, holds(30), 1)).toBe('Hold at 35s to solidify volume')
    expect(text(TT, holds(30), 4)).toBe('Deload to 25s')
  })
})

describe('workoutProgressionItems skips what was not trained', () => {
  const T = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  it('returns nothing for a missing Workout or one without entries', () => {
    expect(workoutProgressionItems(null, { unit: 'kg', workouts: [] }, [])).toEqual([])
    expect(workoutProgressionItems({ id: 'w' }, { unit: 'kg', workouts: [] }, [])).toEqual([])
  })
  it('skips an entry with no performed work set and keeps the position of the next one', () => {
    const S = { unit: 'kg', workouts: [] }
    const entries = [
      { id: LIFT, target: T, sets: [{ weight: 60, r: 0, done: false }] },
      { id: LIFT, target: T, sets: reps(60, 5) },
    ]
    const active = { id: 'a', date: '2026-02-01', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries }
    const { items } = readProspectivePrescription(active, S)
    const out = workoutProgressionItems({ id: 'w', routineId: null, entries }, S, items)
    expect(out.map(i => i.entryIdx)).toEqual([1])
  })
  it('refuses to summarise without the readings', () => {
    expect(() => workoutProgressionItems({ id: 'w', entries: [] }, { unit: 'kg' }, undefined)).toThrow(TypeError)
  })
})

describe('Milestone cue boundaries', () => {
  const cue = (entry, i, workouts = []) => {
    const state = { unit: 'kg', workouts }
    const active = { id: 'a', date: '2026-06-15', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    return evaluateSetMilestone(entry, i, { reading: readProspectivePrescription(active, state).items[0] })
  }
  const timed = { mode: 'time', sec: 45, prog: 'time', sets: 2 }
  const held = (...secs) => secs.map(sec => ({ sec, done: true }))
  const dbl = { mode: 'reps', reps: 12, repsMin: 10, weight: 40, prog: 'double', sets: 3 }
  const gs = { mode: 'reps', reps: 5, weight: 60, prog: 'greyskull', sets: 3 }
  const r = (n, weight) => ({ r: n, weight, done: true })

  it('time: an earlier set that hit says so, even when the session unlocks the next hold', () => {
    expect(cue({ id: 'plank', target: timed, sets: held(50, 50) }, 0)).toMatchObject({ kind: 'hit', label: '50s hold' })
  })
  it('time: the last set of an unlocking session names the gain', () => {
    expect(cue({ id: 'plank', target: timed, sets: held(50, 50) }, 1)).toMatchObject({ kind: 'unlocked', label: 'All sets hit! +5s unlocked next session' })
  })
  it('time: a short last set that gained on the last session shows hold progress', () => {
    const past = [{ date: '2026-06-01', routineId: null, entries: [{ id: 'plank', target: timed, sets: held(30, 30) }] }]
    expect(cue({ id: 'plank', target: timed, sets: held(35, 35) }, 1, past)).toMatchObject({ kind: 'progress', label: 'Hold progress (+5s)', step: 5 })
  })
  it('time: a short last set with no gain has no cue', () => {
    expect(cue({ id: 'plank', target: timed, sets: held(30, 30) }, 1)).toBeNull()
  })
  it('time: a Target with no seconds has no cue', () => {
    expect(cue({ id: 'plank', target: { mode: 'time', prog: 'time', sets: 1 }, sets: held(10) }, 0)).toBeNull()
  })

  it('double: an earlier set at the target is on track; one under it has no cue', () => {
    expect(cue({ id: '0025', target: dbl, sets: [r(12, 40), r(12, 40), r(12, 40)] }, 0)).toMatchObject({ kind: 'hit', label: '12/12 reps · On track' })
    expect(cue({ id: '0025', target: dbl, sets: [r(8, 40), r(12, 40), r(12, 40)] }, 0)).toBeNull()
  })
  it('double: a set that was never given reps has no cue', () => {
    expect(cue({ id: '0025', target: dbl, sets: [r(0, 40), r(10, 40), r(10, 40)] }, 0)).toBeNull()
  })
  it('double: a bonus set past the plan cues only when it reaches the target', () => {
    const rows = n => [r(10, 40), r(10, 40), r(10, 40), r(n, 40)]
    expect(cue({ id: '0025', target: dbl, sets: rows(12) }, 3)).toMatchObject({ kind: 'hit', reps: 12, targetReps: 12 })
    expect(cue({ id: '0025', target: dbl, sets: rows(11) }, 3)).toBeNull()
  })
  it('double: a last set under the target with no progress has no cue', () => {
    expect(cue({ id: '0025', target: dbl, sets: [r(10, 40), r(10, 40), r(8, 40)] }, 2)).toBeNull()
  })

  it('greyskull: the last set under the target has no cue', () => {
    expect(cue({ id: '0025', target: gs, sets: [r(5, 60), r(5, 60), r(4, 60)] }, 2)).toBeNull()
  })
  it('greyskull: a last set exactly at the target unlocks the load', () => {
    expect(cue({ id: '0025', target: gs, sets: [r(5, 60), r(5, 60), r(5, 60)] }, 2)).toMatchObject({ kind: 'unlocked', inc: 2.5, unit: 'kg' })
  })
  it('greyskull: reps over the target on the last set are an AMRAP bonus', () => {
    expect(cue({ id: '0025', target: gs, sets: [r(5, 60), r(5, 60), r(8, 60)] }, 2)).toMatchObject({ kind: 'bonus', bonusReps: 3 })
  })
})

describe('stall wording and thresholds', () => {
  const T = { sets: 3, reps: 5, weight: 60 }
  const LP = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const GS = { ...LP, prog: 'greyskull' }
  const misses = n => state(Array.from({ length: n }, (_, i) => sessionOf(i, T, reps(60, 3))))

  it('linear counts down the misses left before a deload', () => {
    expect(nextPrescription(misses(1), LP)).toMatchObject({ kind: 'hold', why: [expect.any(String), 2, 3] })
    expect(nextPrescription(misses(2), LP)).toMatchObject({ kind: 'hold', why: [expect.any(String), 1, 3] })
  })
  it('linear deloads on the third miss and reports the run length', () => {
    expect(nextPrescription(misses(3), LP)).toMatchObject({ kind: 'deload', weight: 55, why: [expect.any(String), 3, 55, 'kg'] })
    expect(nextPrescription(misses(4), LP).why[1]).toBe(4)
  })
  it('greyskull deloads after a single miss, with the one-miss wording', () => {
    const one = nextPrescription(misses(1), GS)
    expect(one).toMatchObject({ kind: 'deload', weight: 55, why: [expect.any(String), 55, 'kg'] })
    expect(nextPrescription(misses(2), GS).why).toEqual([expect.any(String), 2, 55, 'kg'])
  })
  it('greyskull holds at the minimum load instead of deloading', () => {
    const S = state([sessionOf(0, { ...T, weight: 2.5 }, reps(2.5, 3))])
    expect(nextPrescription(S, { ...GS, weight: 2.5 })).toMatchObject({ kind: 'hold', weight: 2.5 })
  })
  it('greyskull takes a double jump when the last set reached twice the target', () => {
    const rows = r => [...reps(60, 5, 2), { weight: 60, r, done: true }]
    expect(nextPrescription(state([sessionOf(0, T, rows(10))]), GS)).toMatchObject({ kind: 'up', weight: 65 })
    expect(nextPrescription(state([sessionOf(0, T, rows(9))]), GS)).toMatchObject({ kind: 'up', weight: 62.5 })
  })
})

describe('where a Prescription comes from', () => {
  const T = { sets: 3, reps: 5, weight: 60 }
  const LP = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const OTHER = EXDB.filter(e => e.bodyPart !== 'cardio' && e.id !== LIFT)[0].id

  it('uses the Routine policy when the exercise names none, and its own when it does', () => {
    expect(policyFor({ id: LIFT }, { prog: 'double' }, 'reps')).toBe('double')
    expect(policyFor({ id: LIFT, prog: 'greyskull' }, { prog: 'double' }, 'reps')).toBe('greyskull')
  })
  it('defaults a timed exercise to no progression', () => {
    expect(policyFor({ id: LIFT }, null, 'time')).toBe('off')
  })
  it('says nothing is logged yet before any history', () => {
    expect(nextPrescription(state([]), LP).why[0]).toMatch(/^Nothing logged yet/)
  })
  it('says the target is new when the exercise was logged with another shape', () => {
    const logged = { date: day(0), routineId: null, entries: [{ id: OTHER, target: T, sets: reps(60, 5) }, { id: LIFT, target: { sets: 3, reps: 8, weight: 60 }, sets: reps(60, 8) }] }
    expect(nextPrescription(state([logged]), LP)).toMatchObject({ kind: 'first', why: [expect.stringMatching(/^New target/)] })
  })
})

describe('bodyweight progression', () => {
  const BW = { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
  const bt = { sets: 3, reps: 10, repsMax: 15, weight: 0 }
  const after = (target, rows, cfg = BW) => nextPrescription(state([sessionOf(0, target, rows)]), cfg)

  it('adds a set at the rep ceiling and goes back to the bottom of the range', () => {
    expect(after(bt, reps(0, 15))).toMatchObject({ kind: 'up', reps: 10, sets: 4 })
  })
  it('allows a sixth set but not a seventh', () => {
    expect(after({ ...bt, sets: 5 }, reps(0, 15, 5), { ...BW, sets: 5 })).toMatchObject({ kind: 'up', sets: 6 })
    expect(after({ ...bt, sets: 6 }, reps(0, 15, 6), { ...BW, sets: 6 })).toMatchObject({ kind: 'hold', reps: 15 })
  })
  it('holds at one rep when the plan reps are zero', () => {
    expect(after({ sets: 3, reps: 0, repsMax: 15, weight: 0 }, reps(0, 15), { ...BW, reps: 0 })).toMatchObject({ kind: 'hold', reps: 1 })
  })
  it('adds a rep when the Target has no set count', () => {
    const target = { reps: 10, weight: 0 }
    expect(after(target, reps(0, 10, 2), { id: LIFT, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' })).toMatchObject({ kind: 'up', reps: 11 })
  })
})

describe('double progression after a jump that was too big', () => {
  const D = { id: LIFT, sets: 3, reps: 12, repsMin: 10, weight: 40, prog: 'double' }
  const T = { sets: 3, reps: 12, weight: 40 }
  const at = (i, w, r) => sessionOf(i, T, reps(w, r))
  const next = workouts => nextPrescription(state(workouts), D)

  it('asks for one more top session at the weight it dropped back to', () => {
    const p = next([at(0, 40, 12), at(1, 42.5, 5), at(2, 40, 12)])
    expect(p).toMatchObject({ kind: 'hold', weight: 40, reps: 12 })
  })
  it('adds weight again once two top sessions were made after the drop', () => {
    const p = next([at(0, 40, 12), at(1, 42.5, 5), at(2, 40, 12), at(3, 40, 12)])
    expect(p).toMatchObject({ kind: 'up', weight: 42.5 })
  })
  it('adds weight at once when the session before the jump was not a Hit', () => {
    expect(next([at(0, 40, 10), at(1, 42.5, 5), at(2, 40, 12)])).toMatchObject({ kind: 'up', weight: 42.5 })
  })
  it('adds weight at once when the session before the jump was at another weight', () => {
    expect(next([at(0, 37.5, 12), at(1, 42.5, 5), at(2, 40, 12)])).toMatchObject({ kind: 'up', weight: 42.5 })
  })
  it('adds weight at once when the heavier run is the start of the history', () => {
    expect(next([at(0, 42.5, 5), at(1, 42.5, 5), at(2, 40, 12)])).toMatchObject({ kind: 'up', weight: 42.5 })
  })
  it('adds weight at once when the session before the drop was not below the range', () => {
    expect(next([at(0, 40, 12), at(1, 42.5, 11), at(2, 40, 12)])).toMatchObject({ kind: 'up', weight: 42.5 })
  })
})

describe('rep progress cue on the last set', () => {
  const T = { sets: 3, reps: 12, repsMin: 10, weight: 40, prog: 'double' }
  const cueAfter = (history, rows) => {
    const entry = { id: LIFT, target: T, sets: rows }
    const S = state(history)
    const active = { id: 'a', date: '2026-06-15', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    return evaluateSetMilestone(entry, 2, { reading: readProspectivePrescription(active, S).items[0] })
  }

  it('shows the reps gained over the last session at the same weight', () => {
    const out = cueAfter([sessionOf(0, T, reps(40, 10))], reps(40, 11))
    expect(out).toMatchObject({ kind: 'progress', label: 'Rep progress (+1)', step: 1 })
  })
  it('shows no progress when the last session was at another weight', () => {
    expect(cueAfter([sessionOf(0, T, reps(35, 10))], reps(40, 11))).toBeNull()
  })
})
