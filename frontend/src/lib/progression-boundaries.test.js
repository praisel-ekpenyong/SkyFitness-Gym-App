import { describe, it, expect } from 'vitest'
import { nextPrescription, policyFor, policyHasRepRange, applyPrescription, workoutProgressionItems, evaluateSetMilestone } from './progression.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { MIN_TIME_SEC } from './progression-stream.ts'
import { EXDB } from './exercises.ts'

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
  const nextAfter = (...sessions) => nextPrescription(state(sessions), TIME)

  it('does not deload a timed run that gained exactly the increment last time', () => {
    expect(nextAfter(held(0, 30), held(1, 35), held(2, 35), held(3, 35))).toMatchObject({ kind: 'hold', sec: 40 })
  })

  it('counts sessions with no hold performed as no progress', () => {
    expect(nextAfter(held(0, 0), held(1, 0), held(2, 0), held(3, 0)).kind).toBe('deload')
  })

  it('counts no-progress sessions again from where the time to hold changed', () => {
    const asked = (i, sec, prescribed) => ({ ...held(i, sec), entries: held(i, sec).entries.map(entry => ({ ...entry, prescribed })) })
    const next = nextAfter(
      asked(0, 50, { kind: 'hold', sec: 45 }),
      asked(1, 40, { kind: 'up', sec: 55 }),
      asked(2, 40, { kind: 'hold', sec: 45 }),
      asked(3, 40, { kind: 'hold', sec: 45 }),
    )
    expect(next).toMatchObject({ kind: 'hold', sec: 45 })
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
    expect(summaryOf(LP, missed, past(LP, missed)).text).toBe('Stay at 60 kg')
  })
  it('names the weight deloaded to', () => {
    expect(summaryOf(LP, missed, past(LP, missed, 3)).text).toBe('Drop to 55 kg')
  })
  it('shows the weight step with its delta on a rep-policy advance', () => {
    expect(summaryOf(LP, reps(60, 5), past(LP, reps(60, 5))).text).toBe('60 kg → 62.5 kg (+2.5 kg)')
  })
})

describe('Progression summary text by policy', () => {
  const summaryOf = (target, rows, history, plan) => {
    const S = { unit: 'kg', workouts: history }
    const entry = { id: LIFT, target, sets: rows, ...(plan ? { plan } : {}) }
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
    expect(text(D, reps(40, 10), 4)).toBe('Drop to 35 kg, back to 10 reps')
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
    expect(text(GS, reps(60, 3), 1)).toBe('Drop to 55 kg')
  })
  it('bodyweight linear: holds on reps, then aims for one more', () => {
    expect(text(BW, reps(0, 5), 1)).toBe('Stay at 10 reps')
    expect(text(BW, reps(0, 10), 1)).toBe('Aim for 11 reps')
  })
  it('bodyweight linear: holds on a single rep in the singular', () => {
    expect(text({ ...BW, reps: 1 }, reps(0, 0), 1)).toBe('Stay at 1 rep')
  })
  it('bodyweight linear: a rep advance carrying the recorded set count aims for reps, not an added set', () => {
    const plan = { kind: 'up', weight: 0, reps: 10, sets: 3 }
    expect(summaryOf(BW, reps(0, 10), [], plan)).toBe('Aim for 11 reps')
  })
  it('bodyweight linear: a rep advance at a previously added set count still aims for reps', () => {
    const plan = { kind: 'up', weight: 0, reps: 10, sets: 4 }
    expect(summaryOf(BW, reps(0, 10, 4), [], plan)).toBe('Aim for 11 reps')
  })
  it('bodyweight linear: names the added set at the rep ceiling', () => {
    const plan = { kind: 'up', weight: 0, reps: 10, sets: 3 }
    expect(summaryOf(BW, reps(0, 15), [], plan)).toBe('4 sets (+1 set)')
  })
  it('bodyweight linear: names the added set at the rep ceiling after a set was already added', () => {
    const plan = { kind: 'up', weight: 0, reps: 10, sets: 4 }
    expect(summaryOf(BW, reps(0, 15, 4), [], plan)).toBe('5 sets (+1 set)')
  })
  it('bodyweight linear: names the added set at the ceiling when neither the Target nor the plan names a set count', () => {
    const noSets = { id: LIFT, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
    expect(summaryOf(noSets, reps(0, 15, 2), [])).toBe('4 sets (+1 set)')
    expect(summaryOf(noSets, reps(0, 15, 4), [])).toBe('4 sets (+1 set)')
  })
  it('bodyweight linear: names the added set at the ceiling when the Target set count is not a positive number', () => {
    const zeroSets = { id: LIFT, sets: 0, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
    expect(summaryOf(zeroSets, reps(0, 15, 2), [])).toBe('2 sets (+1 set)')
    const stringSets = { ...zeroSets, sets: '3' }
    expect(summaryOf(stringSets, reps(0, 15, 2), [])).toBe('4 sets (+1 set)')
  })
  it('time: shows the old and new hold with the gain', () => {
    expect(text(TT, holds(50), 1)).toBe('45s → 55s (+10s)')
  })
  it('time: names the hold to aim for and the deload', () => {
    expect(text(TT, holds(30), 1)).toBe('Stay at 35s')
    expect(text(TT, holds(30), 4)).toBe('Drop to 25s')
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
    expect(cue({ id: 'plank', target: timed, sets: held(50, 50) }, 1)).toMatchObject({ kind: 'unlocked', label: 'All sets done. 55s next time.' })
  })
  it('time: a short last set that gained on the last session shows hold progress', () => {
    const past = [{ date: '2026-06-01', routineId: null, entries: [{ id: 'plank', target: timed, sets: held(30, 30) }] }]
    expect(cue({ id: 'plank', target: timed, sets: held(35, 35) }, 1, past)).toMatchObject({ kind: 'progress', label: 'Aim for 40s next time.', step: 5 })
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
  it('greyskull: a last set at the target after a missed set has no cue', () => {
    expect(cue({ id: '0025', target: gs, sets: [r(5, 60), r(4, 60), r(5, 60)] }, 2)).toBeNull()
  })
  it('greyskull: an unlocking last set carries its reps and the target', () => {
    expect(cue({ id: '0025', target: gs, sets: [r(5, 60), r(5, 60), r(5, 60)] }, 2)).toMatchObject({ reps: 5, targetReps: 5 })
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

  it('linear warns that the weight drops only when the next miss would drop it', () => {
    expect(nextPrescription(misses(1), LP)).toMatchObject({ kind: 'hold', why: ['Stay at {0} {1}. Go for every rep this time.', 60, 'kg'] })
    expect(nextPrescription(misses(2), LP)).toMatchObject({ kind: 'hold', why: ['Stay at {0} {1}. Miss once more and the weight drops.', 60, 'kg'] })
  })
  it('linear promises no drop when the weight is already the lightest', () => {
    const light = { ...T, weight: 2.5 }
    const S = state([0, 1].map(n => sessionOf(n, light, reps(2.5, 3))))
    expect(nextPrescription({ ...S, unit: 'kg' }, { ...LP, prog: 'linear', weight: 2.5 })).toMatchObject({ kind: 'hold', weight: 2.5, why: ['Stay at {0} {1}. Go for every rep this time.', 2.5, 'kg'] })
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
    expect(nextPrescription(state([]), LP).why[0]).toMatch(/^Pick a weight you can control/)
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
    expect(out).toMatchObject({ kind: 'progress', label: 'Aim for 12 reps next time.', step: 1 })
  })
  it('shows no progress when the last session was at another weight', () => {
    expect(cueAfter([sessionOf(0, T, reps(35, 10))], reps(40, 11))).toBeNull()
  })
})

describe('a skipped session keeps its place in a linear run', () => {
  const LP = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  const T = { sets: 3, reps: 5, weight: 60 }
  const plan = { kind: 'hold', weight: 60 }
  const skipped = i => ({ date: day(i), routineId: null, entries: [{ id: LIFT, sets: reps(60, 5).map(s => ({ ...s, done: false })) }] })

  it('counts a session with no set ticked and no Target as a miss at the exercise weight', () => {
    const S = state([sessionOf(0, T, reps(60, 3), plan), skipped(1), sessionOf(2, T, reps(60, 3), plan)])
    expect(nextPrescription(S, LP).kind).toBe('deload')
  })
})

describe('timed holds: what the next aim is built from', () => {
  const TIME = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }
  const T = { sets: 2, sec: 45, mode: 'time' }
  const next = workouts => nextPrescription(state(workouts), TIME)

  it('aims for the full time again after a session with no hold performed', () => {
    expect(next([sessionOf(0, T, holds(0))])).toMatchObject({ kind: 'hold', sec: 45 })
  })
  it('aims from the weakest hold performed, not from a set left unticked', () => {
    const rows = [{ sec: 30, weight: 0, done: true }, { sec: 0, weight: 0, done: false }]
    expect(next([sessionOf(0, T, rows)])).toMatchObject({ kind: 'hold', sec: 35 })
  })
  it('counts a session short of its planned sets as no progress', () => {
    const short = [0, 1, 2].map(i => sessionOf(i, T, holds(30)))
    expect(next([...short, sessionOf(3, T, holds(35, 1))]).kind).toBe('deload')
  })
  it('holds at the shortest time instead of deloading below it', () => {
    const T10 = { ...T, sec: 10 }
    const S = state([0, 1, 2, 3].map(i => sessionOf(i, T10, holds(5))))
    expect(nextPrescription(S, { ...TIME, sec: 10 })).toMatchObject({ kind: 'hold', sec: MIN_TIME_SEC, why: ['Aim for {0}s. That is already the shortest hold.', MIN_TIME_SEC] })
  })
  it('reads the time from the exercise when a logged hold carries no Target', () => {
    expect(next([{ date: day(0), routineId: null, entries: [{ id: LIFT, sets: holds(50) }] }])).toMatchObject({ kind: 'up', sec: 55 })
  })
})

describe('bodyweight set and rep counts', () => {
  const BW = { id: LIFT, sets: 3, reps: 10, repsMax: 15, weight: 0, bodyweight: true, prog: 'linear' }
  const after = (target, rows, cfg) => nextPrescription(state([sessionOf(0, target, rows)]), cfg)

  it('adds a set to the exercise set count when the logged Target names none', () => {
    expect(after({ reps: 10, repsMax: 15, weight: 0 }, reps(0, 15), { ...BW, sets: 4 })).toMatchObject({ kind: 'up', sets: 5 })
  })
  it('goes back to one rep after adding a set when the plan reps are zero', () => {
    expect(after({ sets: 3, reps: 10, repsMax: 15, weight: 0 }, reps(0, 15), { ...BW, reps: 0 })).toMatchObject({ kind: 'up', sets: 4, reps: 1 })
  })
})

describe('where a double progression rep range comes from', () => {
  const T = { sets: 3, weight: 40 }
  const D = { id: LIFT, sets: 3, weight: 40, prog: 'double' }
  const after = (target, rows, cfg = D) => nextPrescription(state([sessionOf(0, target, rows)]), cfg)

  it('takes the top from the exercise when the logged Target has no reps', () => {
    expect(after(T, reps(40, 12), { ...D, reps: 12, repsMin: 10 })).toMatchObject({ kind: 'hold', weight: 40, reps: 12 })
  })
  it('takes the top from the logged Target when the exercise names no reps, two under it for the bottom', () => {
    expect(after({ ...T, reps: 8 }, reps(40, 8))).toMatchObject({ kind: 'up', weight: 42.5, reps: 6 })
  })
  it('falls back to a top of ten reps when neither names reps', () => {
    expect(after(T, reps(40, 9))).toMatchObject({ kind: 'hold', reps: 10 })
  })
  it('adds weight at once when the run before the drop was lighter', () => {
    const at = (i, w, r) => sessionOf(i, { ...T, reps: 12 }, reps(w, r))
    const S = state([at(0, 40, 12), at(1, 37.5, 5), at(2, 40, 12)])
    expect(nextPrescription(S, { ...D, reps: 12, repsMin: 10 })).toMatchObject({ kind: 'up', weight: 42.5 })
  })
})

describe('a Target increment that is not a number', () => {
  const T = { sets: 3, reps: 5, weight: 60 }
  const after = inc => nextPrescription(state([sessionOf(0, T, reps(60, 5))]), { id: LIFT, ...T, inc, prog: 'linear' })

  it('falls back to the default increment', () => {
    expect(after(Infinity)).toMatchObject({ kind: 'up', weight: 62.5 })
    expect(after('5')).toMatchObject({ kind: 'up', weight: 62.5 })
  })
})

describe('greyskull double jump wording', () => {
  it('names the AMRAP reps that earned it', () => {
    const T = { sets: 3, reps: 5, weight: 60 }
    const rows = [...reps(60, 5, 2), { weight: 60, r: 10, done: true }]
    const p = nextPrescription(state([sessionOf(0, T, rows)]), { id: LIFT, ...T, prog: 'greyskull' })
    expect(p.why).toEqual([expect.any(String), 10, 5, 'kg'])
  })
})

describe('the first session of an exercise', () => {
  const T = { sets: 3, reps: 5, weight: 60 }
  const LP = { id: LIFT, ...T, prog: 'linear' }
  const OTHER = EXDB.filter(e => e.bodyPart !== 'cardio' && e.id !== LIFT)[0].id
  const firstWhy = entries => nextPrescription(state([{ date: day(0), routineId: null, entries }]), LP).why[0]

  it('says nothing is logged yet when only another exercise was trained', () => {
    expect(firstWhy([{ id: OTHER, target: T, sets: reps(60, 5) }])).toMatch(/^Pick a weight you can control/)
  })
  it('says nothing is logged yet when the exercise had only warm-up sets', () => {
    expect(firstWhy([{ id: LIFT, target: T, sets: [{ weight: 30, r: 5, done: true, phase: 'warmup' }] }])).toMatch(/^Pick a weight you can control/)
  })
})

describe('Milestone cue: missing reps, bonus sets, bodyweight and warm-ups', () => {
  const cue = (entry, i) => {
    const active = { id: 'a', date: '2026-06-15', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    return evaluateSetMilestone(entry, i, { reading: readProspectivePrescription(active, { unit: 'kg', workouts: [] }).items[0] })
  }
  const r = (n, weight) => ({ r: n, weight, done: true })
  const gs = { mode: 'reps', reps: 5, weight: 60, prog: 'greyskull', sets: 3 }

  it.each(['double', 'greyskull'])('%s: a Target with no reps has no cue', prog => {
    expect(cue({ id: '0025', target: { mode: 'reps', weight: 40, prog, sets: 3 }, sets: [r(8, 40), r(8, 40), r(8, 40)] }, 0)).toBeNull()
  })
  it('double: a bonus set after an unlocking session is a plain hit', () => {
    const dbl = { mode: 'reps', reps: 12, repsMin: 10, weight: 40, prog: 'double', sets: 3 }
    expect(cue({ id: '0025', target: dbl, sets: [r(12, 40), r(12, 40), r(12, 40), r(12, 40)] }, 3)).toMatchObject({ kind: 'hit', reps: 12 })
  })
  it('greyskull: a bodyweight session over the target unlocks the next target, with no AMRAP bonus', () => {
    const bw = { mode: 'reps', reps: 10, weight: 0, prog: 'greyskull', sets: 3, bodyweight: true }
    expect(cue({ id: '0025', target: bw, sets: [r(10, 0), r(10, 0), r(13, 0)] }, 2)).toMatchObject({ kind: 'unlocked', label: 'All sets done. 11 reps next time.' })
  })
  it.each([
    ['one more set at the rep ceiling', 15, 'All sets done. One more set next time.'],
    ['more reps under the ceiling, even after a set was added', 10, 'All sets done. 11 reps next time.'],
  ])('bodyweight: the last set of an unlocking session promises %s', (_, reps, label) => {
    const bw = { mode: 'reps', reps: 10, repsMax: 15, weight: 0, prog: 'linear', sets: 3, bodyweight: true }
    const plan = { kind: 'up', weight: 0, reps: 10, sets: 4 }
    const sets = [r(reps, 0), r(reps, 0), r(reps, 0), r(reps, 0)]
    expect(cue({ id: '0025', target: bw, plan, sets }, 3)).toMatchObject({ kind: 'unlocked', label })
  })
  it('counts the last planned Work set past any warm-up rows', () => {
    const warm = { r: 5, weight: 20, done: true, phase: 'warmup' }
    expect(cue({ id: '0025', target: gs, sets: [warm, r(5, 60), r(5, 60), r(5, 60)] }, 3)).toMatchObject({ kind: 'unlocked' })
  })
  it('an Entry with no Target has no cue', () => {
    expect(cue({ id: '0025', target: null, sets: [r(5, 60)] }, 0)).toBeNull()
  })
  it('refuses to cue without the reading', () => {
    expect(() => evaluateSetMilestone({ id: '0025', target: gs, sets: [r(5, 60)] }, 0, {})).toThrow('requires a Prospective Prescription reading')
  })
})

describe('Progression summary edges', () => {
  const summaryOf = entry => {
    const S = { unit: 'kg', workouts: [] }
    const active = { id: 'a', date: '2026-02-01', start: 0, routineId: null, name: '', bw: null, unit: 'kg', cur: 0, entries: [entry] }
    return workoutProgressionItems({ id: 'w', routineId: null, entries: [entry] }, S, readProspectivePrescription(active, S).items)[0]
  }
  const TT = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }

  it('names the exercise the summary is for', () => {
    expect(summaryOf({ id: LIFT, target: TT, sets: holds(50) }).exName).toBe(EXDB.find(e => e.id === LIFT).name)
  })
  it('rep: a weight increase shows its gain', () => {
    const entry = { id: LIFT, target: { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }, sets: reps(60, 5) }
    expect(summaryOf(entry).text).toBe('60 kg → 62.5 kg (+2.5 kg)')
  })
  it('dates the summary by its session', () => {
    expect(summaryOf({ id: LIFT, target: TT, sets: holds(50) }).date).toBe('2026-02-01')
  })
  it('time: shows the gain over the hold a deload asked for', () => {
    expect(summaryOf({ id: LIFT, target: TT, plan: { kind: 'deload', sec: 40 }, sets: holds(40) }).text).toBe('40s → 45s (+5s)')
  })
  it('refuses to summarise a trained Entry it has no reading for', () => {
    const entry = { id: LIFT, target: TT, sets: holds(50) }
    expect(() => workoutProgressionItems({ id: 'w', routineId: null, entries: [entry] }, { unit: 'kg' }, [])).toThrow('requires a Prospective Prescription reading')
  })
  it('a Prescription without a policy has no rep range', () => {
    expect(policyHasRepRange(undefined)).toBe(false)
  })
})
