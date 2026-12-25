import { describe, it, expect } from 'vitest'
import {
  nextPrescription, applyPrescription,
  policyFor, defaultIncrement, POLICIES_FOR, DELOAD_AFTER, MAX_BW_SETS,
  policyHasRepRange,
} from './progression.ts'
import { readWorkout } from './progression-stream.ts'
import { EXDB } from './exercises.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const LIFT = EXDB.find(e => e.bodyPart !== 'cardio' && !['upper legs', 'lower legs', 'back', 'hips', 'glutes'].includes(e.bodyPart)).id
const HEAVY = EXDB.find(e => e.bodyPart === 'upper legs').id
const CARDIO = EXDB.find(e => e.bodyPart === 'cardio').id

const hist = (id, rows, target) => ({
  unit: 'kg',
  workouts: rows.map((row, i) => ({
    date: '2026-01-0' + (i + 1),
    entries: [{
      id,
      target: target || { sets: 3, reps: 5, weight: row[0] },
      sets: row.slice(1).map(r => (r === null ? { weight: row[0], r: 0, done: false } : { weight: row[0], r, done: true }))
    }]
  }))
})

describe('readWorkout', () => {
  const T = { sets: 3, reps: 5 }
  it('counts a session where every set made its reps as a hit', () => {
    const s = readWorkout({ id: LIFT, target: T, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }, { weight: 60, r: 6, done: true }] }, null, null, 'kg', builtIns, null)
    expect(s.hit).toBe(true)
    expect(s.weight).toBe(60)
    expect(s.amrap).toBe(6)
    expect(s.weakest).toBe(5)
  })

  it('counts short reps as a miss even when the set was checked off', () => {
    expect(readWorkout({ id: LIFT, target: T, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }, { weight: 60, r: 3, done: true }] }, null, null, 'kg', builtIns, null).hit).toBe(false)
  })

  it('counts an unchecked set as a miss — it was not performed', () => {
    const s = readWorkout({ id: LIFT, target: T, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }, { weight: 60, r: 0, done: false }] }, null, null, 'kg', builtIns, null)
    expect(s.hit).toBe(false)
    expect(s.weight).toBe(60)
  })

  it('counts fewer sets than prescribed as a miss', () => {
    expect(readWorkout({ id: LIFT, target: T, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }, null, null, 'kg', builtIns, null).hit).toBe(false)
  })

  it('refuses to call a session a hit when nothing was prescribed', () => {
    expect(readWorkout({ id: LIFT, target: {}, sets: [{ weight: 60, r: 5, done: true }] }, null, null, 'kg', builtIns, null).hit).toBe(false)
  })

  it('reads a timed session by the hold, not by reps', () => {
    const s = readWorkout({ id: LIFT, target: { sets: 2, sec: 45, mode: 'time' }, sets: [{ sec: 45, weight: 0, done: true }, { sec: 50, weight: 0, done: true }] }, null, null, 'kg', builtIns, null)
    expect(s.mode).toBe('time')
    expect(s.hit).toBe(true)
    expect(s.best).toBe(50)
    expect(readWorkout({ id: LIFT, target: { sets: 2, sec: 45, mode: 'time' }, sets: [{ sec: 45, done: true }, { sec: 30, done: true }] }, null, null, 'kg', builtIns, null).hit).toBe(false)
  })

  it('normalizes set weight against target unit (ADR 0031)', () => {
    const s1 = readWorkout({ id: LIFT, target: T, sets: [{ weight: 100, r: 5, done: true, unit: 'lb' }] }, null, null, 'kg', builtIns, null)
    expect(s1.weight).toBe(45)

    const s2 = readWorkout({ id: LIFT, target: T, sets: [{ weight: 100, r: 5, done: true }] }, null, { unit: 'lb' }, 'kg', builtIns, null)
    expect(s2.weight).toBe(45)

    const s3 = readWorkout({ id: LIFT, target: T, sets: [{ weight: 45, r: 5, done: true }] }, null, { unit: 'kg' }, 'lb', builtIns, null)
    expect(s3.weight).toBe(100)

    const s5 = readWorkout({ id: LIFT, target: { sets: 2, sec: 45, mode: 'time' }, sets: [{ sec: 45, weight: 100, done: true }] }, null, { unit: 'lb' }, 'kg', builtIns, null)
    expect(s5.weight).toBe(45)
  })
})

describe('stall counting through nextPrescription', () => {
  const cfg = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }
  it('counts consecutive misses back from the most recent session', () => {
    expect(nextPrescription(hist(LIFT, [[60, 5, 5, 5], [60, 5, 5, 5]]), cfg).kind).toBe('up')
    expect(nextPrescription(hist(LIFT, [[60, 5, 5, 5], [60, 5, 5, 3]]), cfg).kind).toBe('hold')
    expect(nextPrescription(hist(LIFT, [[60, 5, 5, 3], [60, 5, 5, 3], [60, 5, 5, 3]]), cfg).kind).toBe('deload')
    expect(nextPrescription(hist(LIFT, [[60, 5, 5, 3], [60, 5, 5, 5], [60, 5, 5, 3]]), cfg).kind).toBe('hold')
    expect(nextPrescription(hist(LIFT, []), cfg).kind).toBe('first')
  })
})

describe('policyFor', () => {
  it('keeps the app\'s long-standing behaviour as the default for reps work', () => {
    expect(policyFor({ id: LIFT }, null, 'reps')).toBe('linear')
  })
  it('leaves timed and cardio work alone unless asked', () => {
    expect(policyFor({ id: LIFT, mode: 'time' }, null, 'time')).toBe('off')
    expect(policyFor({ id: CARDIO }, null, 'cardio')).toBe('off')
  })
  it('lets the exercise override the routine, and the routine override the default', () => {
    expect(policyFor({ id: LIFT }, { prog: 'greyskull' }, 'reps')).toBe('greyskull')
    expect(policyFor({ id: LIFT, prog: 'double' }, { prog: 'greyskull' }, 'reps')).toBe('double')
  })
  it('refuses a policy that makes no sense for the mode', () => {
    expect(policyFor({ id: LIFT, mode: 'time', prog: 'greyskull' }, null, 'time')).toBe('off')
    expect(policyFor({ id: CARDIO, prog: 'linear' }, null, 'cardio')).toBe('off')
    expect(POLICIES_FOR.cardio).toEqual(['off'])
  })
})

describe('policyHasRepRange', () => {
  it('marks only double progression as carrying a rep range', () => {
    expect(policyHasRepRange('double')).toBe(true)
    for (const p of /** @type {const} */ (['off', 'linear', 'greyskull', 'time'])) {
      expect(policyHasRepRange(p)).toBe(false)
    }
  })
})

describe('defaultIncrement', () => {
  it('gives lower-body lifts the bigger jump', () => {
    expect(defaultIncrement(LIFT, 'kg', builtIns)).toBe(2.5)
    expect(defaultIncrement(HEAVY, 'kg', builtIns)).toBe(5)
  })
  it('scales to pounds', () => {
    expect(defaultIncrement(LIFT, 'lb', builtIns)).toBe(5)
    expect(defaultIncrement(HEAVY, 'lb', builtIns)).toBe(10)
  })
  it('falls back for an unknown exercise', () => {
    expect(defaultIncrement('nope', 'kg', builtIns)).toBe(2.5)
  })
})

describe('linear progression', () => {
  const cfg = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }

  it('says nothing useful before there is any history', () => {
    const p = nextPrescription({ unit: 'kg', workouts: [] }, cfg)
    expect(p.kind).toBe('first')
    expect(p.weight).toBeUndefined()
    expect(p.why).toEqual(['Pick a weight you can control. Next time builds on it.'])
  })

  it('reads a Target with no exercise id as a first session, never against a phantom one', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 5]]), { sets: 3, reps: 5, weight: 60, prog: 'linear' })
    expect(p.kind).toBe('first')
    expect(p.why).toEqual(['Pick a weight you can control. Next time builds on it.'])
  })

  it('asks for a hold or reps, not a weight, on a first session with no load', () => {
    expect(nextPrescription({ unit: 'kg', workouts: [] }, { id: LIFT, sets: 3, mode: 'time', sec: 30, prog: 'time' }).why).toEqual(['Start with a hold you can control. Next time builds on it.'])
    expect(nextPrescription({ unit: 'kg', workouts: [] }, { id: LIFT, sets: 3, reps: 5, prog: 'linear', bodyweight: true, weight: 0 }).why).toEqual(['Start with reps you can control. Next time builds on them.'])
    expect(nextPrescription({ unit: 'kg', workouts: [] }, { id: LIFT, sets: 3, reps: 5, prog: 'linear', bodyweight: true, weight: 10 }).why).toEqual(['Pick a weight you can control. Next time builds on it.'])
  })

  it('says a changed Target starts a new baseline when the exercise has history', () => {
    const p = nextPrescription(hist(LIFT, [[60, 8, 8, 8]], { sets: 3, reps: 8, weight: 60 }), cfg)
    expect(p.kind).toBe('first')
    expect(p.why).toEqual(['New target. Next time builds on what you do today.'])
  })

  it('adds the increment after a clean session', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 5]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(62.5)
  })

  it('repeats the weight after a miss instead of advancing', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 3]]), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(60)
  })

  it('does not advance when the last set was left unchecked', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, null]]), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(60)
  })

  it('deloads after three misses in a row, onto a loadable weight', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 3], [60, 5, 4, 4], [60, 5, 5, 4]]), cfg)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(55)
    expect(DELOAD_AFTER.linear).toBe(3)
  })

  it('a good session in between clears the stall', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 3], [60, 5, 5, 5], [60, 5, 5, 3]]), cfg)
    expect(p.kind).toBe('hold')
  })

  it('holds instead of deloading when already at one increment — a deload that cannot reduce reads as a hold', () => {
    const p = nextPrescription(hist(LIFT, [[2.5, 1, 1, 1], [2.5, 1, 1, 1], [2.5, 1, 1, 1]]), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
  })

  it('always makes a deload actually lighter, even when rounding would not', () => {
    const p = nextPrescription(hist(LIFT, [[5, 1, 1, 1], [5, 1, 1, 1], [5, 1, 1, 1]]), cfg)
    expect(p.weight).toBeLessThan(5)
  })

  it('uses the heavier step for a lower-body lift', () => {
    const p = nextPrescription(hist(HEAVY, [[100, 5, 5, 5]]), { id: HEAVY, sets: 3, reps: 5, prog: 'linear' })
    expect(p.weight).toBe(105)
  })

  it('honours a per-exercise increment override', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 5]]), { ...cfg, inc: 1 })
    expect(p.weight).toBe(61)
  })

  it('works in pounds', () => {
    const S = { ...hist(LIFT, [[135, 5, 5, 5]]), unit: 'lb' }
    expect(nextPrescription(S, cfg).weight).toBe(140)
  })
})

describe('bodyweight exercises', () => {
  const cfg = { id: LIFT, sets: 3, reps: 10, weight: 0, prog: 'linear' }
  const bodyweightHist = rows => hist(LIFT, rows, { sets: 3, reps: 10 })

  it('never invents a weight to deload to — there is nothing to take off a push-up', () => {
    const p = nextPrescription(bodyweightHist([[0, 10, 10, 8], [0, 10, 10, 9], [0, 10, 10, 8]]), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(0)
    expect(p.reps).toBe(10)
  })

  it('progresses in reps instead of load after a clean session', () => {
    const p = nextPrescription(bodyweightHist([[0, 10, 10, 10]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(0)
    expect(p.reps).toBe(11)
  })

  it('progresses in reps after a clean 0 kg session even when the plan still has a weight', () => {
    const S = { workouts: [{ entries: [{ id: LIFT, sets: [{ weight: 0, r: 1, done: true }] }] }] }
    const p = nextPrescription(S, { id: LIFT, weight: 20, reps: 1 })
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(0)
    expect(p.reps).toBe(2)
  })

  it('holds a short 0 kg session at 0 even when the target weight is higher', () => {
    const S = { workouts: [{ entries: [{ id: LIFT, sets: [{ weight: 0, r: 1, done: true }] }] }] }
    const p = nextPrescription(S, { id: LIFT, weight: 20, reps: 5 })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(0)
    expect(p.reps).toBe(5)
  })

  it('progresses from the heavier performed set when another set was 0 kg', () => {
    const S = { workouts: [{ entries: [{ id: LIFT, target: { sets: 2, reps: 5 }, sets: [
      { weight: 0, r: 5, done: true }, { weight: 20, r: 5, done: true }
    ] }] }] }
    const p = nextPrescription(S, { id: LIFT, weight: 20, reps: 5, sets: 2, inc: 2.5 })
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(22.5)
  })

  it('holds at the target weight when no work set was performed', () => {
    const S = { workouts: [{ entries: [{ id: LIFT, sets: [{ weight: 0, r: 5, done: false }] }] }] }
    const p = nextPrescription(S, { id: LIFT, weight: 20, reps: 5, sets: 1 })
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(20)
  })

  it('climbs to the ceiling one rep at a time', () => {
    const p = nextPrescription(bodyweightHist([[0, 10, 10, 10]]), { ...cfg, repsMax: 15 })
    expect(p.kind).toBe('up')
    expect(p.reps).toBe(11)
    expect(p.sets).toBeUndefined()
  })

  it('adds a set and restarts the range once the ceiling is reached', () => {
    const at15 = hist(LIFT, [[0, 15, 15, 15]], { sets: 3, reps: 15 })
    const p = nextPrescription(at15, { ...cfg, reps: 10, repsMax: 15 })
    expect(p.kind).toBe('up')
    expect(p.sets).toBe(4)
    expect(p.reps).toBe(10)
    expect(p.weight).toBe(0)
  })

  it('stops adding sets at the cap and says what to do instead', () => {
    const at15 = hist(LIFT, [[0, 15, 15, 15, 15, 15, 15]], { sets: MAX_BW_SETS, reps: 15 })
    const p = nextPrescription(at15, { ...cfg, sets: MAX_BW_SETS, reps: 10, repsMax: 15 })
    expect(p.kind).toBe('hold')
    expect(p.sets).toBeUndefined()
    expect(p.why[0]).toMatch(/harder variation/)
  })

  it('leaves a belted set to the normal policies — there is a load to add now', () => {
    const belted = hist(LIFT, [[10, 10, 10, 10]], { sets: 3, reps: 10 })
    const p = nextPrescription(belted, { ...cfg, bodyweight: true, repsMax: 15 })
    expect(p.kind).toBe('up')
    expect(p.weight).toBeGreaterThan(10)
    expect(p.sets).toBeUndefined()
  })

  it('steps a unilateral total by two, so it lands on 16, 18, 20 (issue #31)', () => {
    const at16 = hist(LIFT, [[0, 16, 16, 16]], { sets: 3, reps: 16 })
    expect(nextPrescription(at16, { ...cfg, reps: 16, side: true }).reps).toBe(18)
    expect(nextPrescription(at16, { ...cfg, reps: 16 }).reps).toBe(17)
  })

  it('keeps climbing reps forever when no ceiling was set — the old behaviour', () => {
    const at30 = hist(LIFT, [[0, 30, 30, 30]], { sets: 3, reps: 30 })
    const p = nextPrescription(at30, cfg)
    expect(p.kind).toBe('up')
    expect(p.reps).toBe(31)
    expect(p.sets).toBeUndefined()
  })

  it('applies to every policy, not just linear', () => {
    for (const prog of ['linear', 'greyskull', 'double']) {
      const p = nextPrescription(bodyweightHist([[0, 10, 10, 4], [0, 10, 10, 4], [0, 10, 10, 4]]), { ...cfg, prog })
      expect(p.weight, prog).toBe(0)
      expect(p.kind, prog).toBe('hold')
    }
  })

  it('still adds load the moment the exercise is actually weighted', () => {
    const p = nextPrescription(hist(LIFT, [[10, 10, 10, 10]], { sets: 3, reps: 10 }), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(12.5)
  })
})

describe('Greyskull LP', () => {
  const cfg = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'greyskull' }

  it('advances when the final set makes the target', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 5]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(62.5)
  })

  it('takes a double jump when the last set doubles the target reps', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 10]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(65)
    expect(p.why[0]).toContain('at least twice the target')
  })

  it('resets 10 % on the very first failure, unlike plain linear', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 3]]), cfg)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(55)
    expect(DELOAD_AFTER.greyskull).toBe(1)
  })

  it('keeps resetting from the reduced weight, not the original', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 3], [55, 5, 5, 2]]), cfg)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(50)
  })
})

describe('double progression', () => {
  const cfg = { id: LIFT, sets: 3, reps: 12, repsMin: 8, weight: 40, prog: 'double' }

  it('adds weight and drops back to the bottom of the range at the top of it', () => {
    const p = nextPrescription(hist(LIFT, [[40, 12, 12, 12]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(42.5)
    expect(p.reps).toBe(8)
  })

  it('keeps the weight and asks for one more rep while inside the range', () => {
    const p = nextPrescription(hist(LIFT, [[40, 10, 9, 9]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
    expect(p.reps).toBe(10)
  })

  it('never asks for more than the top of the range', () => {
    const p = nextPrescription(hist(LIFT, [[40, 12, 12, 11]], { sets: 3, reps: 12 }), cfg)
    expect(p.reps).toBeLessThanOrEqual(12)
  })

  it('deloads after four no-progress sessions following the baseline and restarts at the bottom', () => {
    const rows = Array.from({ length: 5 }, () => [40, 9, 9, 9])
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('deload')
    expect(p.reps).toBe(8)
    expect(p.weight).toBe(35)
  })

  it('drops one Increment and returns to the bottom when the first set falls below the range', () => {
    const p = nextPrescription(hist(LIFT, [[40, 6, 6, 5]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('down')
    expect(p.weight).toBe(37.5)
    expect(p.reps).toBe(8)
    expect(p.why).toEqual(['Drop {3} {4}, back to {1} reps. Your first set stopped at {0}, below the {1}–{2} range.', 6, 8, 12, 2.5, 'kg'])
  })

  it('drops on the baseline session of a new weight', () => {
    const p = nextPrescription(hist(LIFT, [[40, 12, 12, 12], [42.5, 7, 7, 6]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('down')
    expect(p.weight).toBe(40)
  })

  it('reads fatigue on later sets as normal: no drop while the first set is in the range', () => {
    const p = nextPrescription(hist(LIFT, [[40, 9, 7, 6]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
  })

  it('does not drop on an unperformed first set', () => {
    const p = nextPrescription(hist(LIFT, [[40, null, 9, 9]], { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
  })

  it('drops even when the stall count has reached a Deload', () => {
    const rows = [...Array.from({ length: 4 }, () => [40, 9, 9, 9]), [40, 7, 7, 7]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('down')
    expect(p.weight).toBe(37.5)
  })

  it('holds at the lightest load instead of dropping below one Increment', () => {
    const light = { ...cfg, weight: 2.5, inc: 2.5 }
    const p = nextPrescription(hist(LIFT, [[2.5, 6, 6, 6]], { sets: 3, reps: 12 }), light)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
    expect(p.reps).toBe(8)
    expect(p.why).toEqual([
      'Stay at {3} {4}, the lightest weight. Your first set stopped at {0}, below the {1}–{2} range.',
      6, 8, 12, 2.5, 'kg'
    ])
  })

  it('reads correctly when the first set was 1 rep below the range at the lightest load', () => {
    const light = { ...cfg, weight: 2.5, inc: 2.5 }
    const p = nextPrescription(hist(LIFT, [[2.5, 1, 0, 0]], { sets: 3, reps: 12 }), light)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
    expect(p.reps).toBe(8)
    expect(p.why).toEqual([
      'Stay at {3} {4}, the lightest weight. Your first set stopped at {0}, below the {1}–{2} range.',
      1, 8, 12, 2.5, 'kg'
    ])
  })

  it('holds at the lightest load after four stalled sessions without progress', () => {
    const light = { ...cfg, weight: 2.5, inc: 2.5 }
    const rows = Array.from({ length: 5 }, () => [2.5, 8, 8, 8])
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), light)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(2.5)
    expect(p.reps).toBe(8)
    expect(p.why).toEqual([
      'Stay at {1} {2}, the lightest weight, and add reps. No progress in {0} workouts.',
      4, 2.5, 'kg'
    ])
  })

  it('states load and rep reset in why when deloading above the floor', () => {
    const rows = Array.from({ length: 5 }, () => [40, 9, 9, 9])
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('deload')
    expect(p.weight).toBe(35)
    expect(p.reps).toBe(8)
    expect(p.why).toEqual([
      'Drop to {1} {2}, back to {3} reps. No progress in {0} workouts.',
      4, 35, 'kg', 8
    ])
  })

  it('drops to one Increment from under two Increments', () => {
    const p = nextPrescription(hist(LIFT, [[4, 6, 6, 6]], { sets: 3, reps: 12 }), { ...cfg, weight: 4, inc: 2.5 })
    expect(p.kind).toBe('down')
    expect(p.weight).toBe(2.5)
    expect(p.reps).toBe(8)
  })

  it('drops to one Increment from under two Increments in lb', () => {
    const S = { ...hist(LIFT, [[8, 6, 6, 6]], { sets: 3, reps: 12 }), unit: 'lb' }
    const p = nextPrescription(S, { ...cfg, weight: 8, inc: 5 })
    expect(p.kind).toBe('down')
    expect(p.weight).toBe(5)
  })

  it('says what a Drop to one Increment takes off', () => {
    const p = nextPrescription(hist(LIFT, [[4, 6, 6, 6]], { sets: 3, reps: 12 }), { ...cfg, weight: 4, inc: 2.5 })
    expect(p.why).toEqual(['Drop {3} {4}, back to {1} reps. Your first set stopped at {0}, below the {1}–{2} range.', 6, 8, 12, 1.5, 'kg'])
  })

  it('says what comes off a load logged in lb in round figures', () => {
    const logged = hist(LIFT, [[9, 6, 6, 6]], { sets: 3, reps: 12 })
    const S = { ...logged, workouts: logged.workouts.map(w => ({ ...w, unit: 'lb' })) }
    const p = nextPrescription(S, { ...cfg, weight: 4.1, inc: 2.5 })
    expect(p.weight).toBe(2.5)
    expect(p.why[4]).toBe(1.25)
  })

  it('a dropped-to weight needs the top twice before going up again', () => {
    const rows = [[40, 12, 12, 12], [42.5, 7, 6, 6], [40, 12, 12, 12]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('hold')
    expect(p.weight).toBe(40)
    expect(p.reps).toBe(12)
    expect(p.why).toEqual(['Stay at {2} {1} once more before adding {0} {1}. The last jump was too big.', 2.5, 'kg', 40])
  })

  it('goes up after the second Hit at a dropped-to weight', () => {
    const rows = [[40, 12, 12, 12], [42.5, 7, 6, 6], [40, 12, 12, 12], [40, 12, 12, 12]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(42.5)
  })

  it('counts the two Hits within the Run, not back to back', () => {
    const rows = [[40, 12, 12, 12], [42.5, 7, 6, 6], [40, 12, 12, 12], [40, 11, 10, 10], [40, 12, 12, 12]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('up')
  })

  it('a weight reached without a bounce goes up on its first Hit', () => {
    const rows = [[42.5, 12, 12, 12], [40, 12, 12, 12]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('up')
  })

  it('a Stall Deload back to the earlier load is no bounce: the first Hit goes up', () => {
    const five = { ...cfg, inc: 5 }
    const rows = [[40, 12, 12, 12], ...Array.from({ length: 5 }, () => [45, 9, 9, 9])]
    const deload = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), five)
    expect(deload).toMatchObject({ kind: 'deload', weight: 40 })
    const p = nextPrescription(hist(LIFT, [...rows, [40, 12, 12, 12]], { sets: 3, reps: 12 }), five)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(45)
  })

  it('a lighter session after a Hit at the heavier load is no bounce', () => {
    const rows = [[40, 12, 12, 12], [42.5, 12, 12, 12], [40, 12, 12, 12]]
    const p = nextPrescription(hist(LIFT, rows, { sets: 3, reps: 12 }), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(42.5)
  })

  it('linear progression never drops on a below-range first set', () => {
    const p = nextPrescription(hist(LIFT, [[40, 2, 2, 2]], { sets: 3, reps: 5 }), { id: LIFT, sets: 3, reps: 5, weight: 40, prog: 'linear' })
    expect(p.kind).not.toBe('down')
  })
})

describe('timed progression', () => {
  const cfg = { id: LIFT, mode: 'time', sets: 2, sec: 45, prog: 'time' }
  const T = { sets: 2, sec: 45, mode: 'time' }
  const timeHist = rows => ({
    unit: 'kg',
    workouts: rows.map((row, i) => ({
      date: '2026-02-0' + (i + 1),
      entries: [{ id: LIFT, target: T, sets: row.map(sec => ({ sec, weight: 0, done: true })) }]
    }))
  })

  it('adds time when every set went the full duration', () => {
    const p = nextPrescription(timeHist([[45, 45]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.sec).toBe(50)
    expect(p.weight).toBeUndefined()
  })

  it('climbs gradually from the weakest hold instead of repeating the frozen target', () => {
    const p = nextPrescription(timeHist([[45, 38]]), cfg)
    expect(p.kind).toBe('hold')
    expect(p.sec).toBe(43)
  })

  it('backs the target off from the achieved hold after a run of no-progress sessions', () => {
    const p = nextPrescription(timeHist([[45, 30], [45, 32], [45, 31], [45, 31]]), cfg)
    expect(p.kind).toBe('deload')
    expect(p.sec).toBe(30)
  })

  it('ignores reps history when the exercise switched to time', () => {
    const S = hist(LIFT, [[60, 5, 5, 5]])
    const p = nextPrescription({ ...S, unit: 'kg' }, cfg)
    expect(p.kind).toBe('first')
  })
})

describe('policy "off"', () => {
  it('has no opinion at all', () => {
    const p = nextPrescription(hist(LIFT, [[60, 5, 5, 5]]), { id: LIFT, sets: 3, reps: 5, prog: 'off' })
    expect(p.kind).toBe('off')
    expect(p.weight).toBeUndefined()
  })
  it('is what cardio always gets', () => {
    expect(nextPrescription({ unit: 'kg', workouts: [] }, { id: CARDIO, sets: 1, min: 20 }).kind).toBe('off')
  })
})

describe('history lookup through nextPrescription', () => {
  const cfg = { id: LIFT, sets: 1, reps: 5, weight: 60, prog: 'linear' }

  it('judges a finished Entry with zero performed Work sets as a Miss, not as absent', () => {
    const S = {
      unit: 'kg',
      workouts: [
        { date: '2026-01-01', entries: [{ id: LIFT, target: { sets: 1, reps: 5 }, sets: [{ weight: 60, r: 5, done: true }] }] },
        { date: '2026-01-02', entries: [{ id: LIFT, target: { sets: 1, reps: 5 }, sets: [{ weight: 60, r: 0, done: false }] }] },
        { date: '2026-01-03', entries: [{ id: 'other', target: {}, sets: [{ weight: 20, r: 5, done: true }] }] }
      ]
    }
    expect(nextPrescription(S, cfg)).toMatchObject({ kind: 'hold', weight: 60 })
  })

  it('reads a legacy entry that has no target without crashing', () => {
    const S = { unit: 'kg', workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, sets: [{ weight: 60, r: 5, done: true }] }] }] }
    expect(() => nextPrescription(S, cfg)).not.toThrow()
    expect(nextPrescription(S, cfg).kind).toBe('up')
  })

  it('defensively handles nullish workouts and entries without throwing', () => {
    const S1 = { unit: 'kg', workouts: null }
    expect(nextPrescription(S1, cfg).kind).toBe('first')
    const S2 = { unit: 'kg', workouts: [{ date: '2026-01-01', entries: null }, { date: '2026-01-02' }] }
    expect(nextPrescription(S2, cfg).kind).toBe('first')
    const S3 = { unit: 'kg', workouts: [{ date: '2026-01-01', entries: [{ id: LIFT, sets: null }] }] }
    expect(nextPrescription(S3, cfg).kind).toBe('first')
    const S4 = { unit: 'kg' }
    expect(nextPrescription(S4, cfg).kind).toBe('first')
  })

  it('normalizes historical session set weights to active profile unit (ADR 0031)', () => {
    const S = {
      unit: 'kg',
      workouts: [
        { date: '2026-01-01', unit: 'lb', entries: [{ id: LIFT, target: { sets: 1, reps: 5 }, sets: [{ weight: 100, r: 5, done: true }] }] },
      ]
    }
    expect(nextPrescription(S, { ...cfg, weight: 45, inc: 2.5 })).toMatchObject({ kind: 'up', weight: 47.5 })

    const Slb = { ...S, unit: 'lb' }
    expect(nextPrescription(Slb, { ...cfg, weight: 100, inc: 5 })).toMatchObject({ kind: 'up', weight: 105 })
  })

  it('evaluates progressive overload smoothly across unit preferences', () => {
    const S = {
      unit: 'kg',
      workouts: [
        { date: '2026-01-01', unit: 'lb', entries: [{ id: LIFT, target: { sets: 3, reps: 5 }, sets: [{ weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: true }, { weight: 100, r: 5, done: true }] }] }
      ]
    }
    const cfg = { id: LIFT, sets: 3, reps: 5, weight: 45, prog: 'linear', inc: 2.5 }
    const prescription = nextPrescription(S, cfg)
    expect(prescription.kind).toBe('up')
    expect(prescription.weight).toBe(47.5)
  })
})

describe('history logged before targets were recorded', () => {
  const legacy = rows => ({
    unit: 'kg',
    workouts: rows.map((row, i) => ({
      date: '2026-03-' + String(i + 1).padStart(2, '0'),
      entries: [{ id: LIFT, sets: row.slice(1).map(r => ({ weight: row[0], r, done: true })) }]
    }))
  })
  const cfg = { id: LIFT, sets: 3, reps: 5, weight: 60, prog: 'linear' }

  it('judges a targetless session against the current plan instead of calling it a miss', () => {
    const p = nextPrescription(legacy([[60, 5, 5, 5]]), cfg)
    expect(p.kind).toBe('up')
    expect(p.weight).toBe(62.5)
  })

  it('does not manufacture a stall out of a long clean history', () => {
    const p = nextPrescription(legacy(Array.from({ length: 11 }, () => [60, 5, 5, 5])), cfg)
    expect(p.kind).toBe('up')
  })

  it('still spots a genuine miss in old data', () => {
    expect(nextPrescription(legacy([[60, 5, 5, 2]]), cfg).kind).toBe('hold')
  })

  it('matches the weight hint the app showed before this engine existed', () => {
    expect(nextPrescription(legacy([[60, 5, 6, 5]]), cfg).weight).toBe(62.5)
    expect(nextPrescription(legacy([[60, 5, 4, 5]]), cfg).kind).toBe('hold')
  })
})

describe('applyPrescription', () => {
  const sets = [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: false }]

  it('rewrites only what the policy decided, and only unlogged sets', () => {
    const out = applyPrescription(sets, { kind: 'up', weight: 62.5 })
    expect(out[0]).toEqual({ weight: 60, r: 5, done: true })
    expect(out[1]).toEqual({ weight: 62.5, r: 5, done: false })
  })

  it('sets reps too when the policy has an opinion about them', () => {
    expect(applyPrescription(sets, { kind: 'up', weight: 42.5, reps: 8 })[1]).toEqual({ weight: 42.5, r: 8, done: false })
  })

  it('touches nothing for "off" or a first session', () => {
    expect(applyPrescription(sets, { kind: 'off' })).toBe(sets)
    expect(applyPrescription(sets, { kind: 'first' })).toBe(sets)
    expect(applyPrescription(sets, null)).toBe(sets)
  })

  it('adjusts a timed set without inventing a weight', () => {
    const timed = [{ sec: 45, weight: 0, done: false }]
    expect(applyPrescription(timed, { kind: 'up', sec: 50 })).toEqual([{ sec: 50, weight: 0, done: false }])
  })

  it('grows the list when the policy added a set (issue #33)', () => {
    const three = [{ weight: 0, r: 10, done: false }, { weight: 0, r: 10, done: false }, { weight: 0, r: 10, done: false }]
    const out = applyPrescription(three, { kind: 'up', weight: 0, reps: 10, sets: 4 })
    expect(out).toHaveLength(4)
    expect(out[3]).toEqual({ weight: 0, r: 10, done: false })
  })

  it('never shrinks a session that has already logged sets', () => {
    expect(applyPrescription(sets, { kind: 'up', weight: 60, sets: 1 })).toHaveLength(sets.length)
  })
})


describe('warm-up rows in session reads (round 3)', () => {
  it('readWorkout ignores warm-up rows for reps, count, weakest and hit', () => {
    const s = readWorkout({ id: LIFT, target: { sets: 2, reps: 5, mode: 'reps' }, sets: [
      { weight: 20, r: 8, done: true, phase: 'warmup' },
      { weight: 60, r: 5, done: true },
      { weight: 60, r: 6, done: true },
    ] }, null, null, 'kg', builtIns, null)
    expect(s.count).toBe(2)
    expect(s.weakest).toBe(5)
    expect(s.reps).toEqual([5, 6])
    expect(s.hit).toBe(true)
  })

  it('readWorkout keeps an undone warm-up out of held/hit in time mode', () => {
    const s = readWorkout({ id: LIFT, target: { sets: 2, sec: 45, mode: 'time' }, sets: [
      { sec: 45, done: true, phase: 'warmup' },
      { sec: 45, done: true },
      { sec: 30, done: true },
    ] }, null, null, 'kg', builtIns, null)
    expect(s.held).toEqual([45, 30])
    expect(s.hit).toBe(false)
  })

  it('reads the phase as authoritative', () => {
    const s = readWorkout({ id: LIFT, target: { sets: 1, reps: 5 }, sets: [
      { phase: 'warmup', weight: 120, r: 20, done: true },
      { phase: 'work', weight: 60, r: 5, done: true },
    ] }, null, null, 'kg', builtIns, null)
    expect(s.count).toBe(1)
    expect(s.weight).toBe(60)
    expect(s.weakest).toBe(5)
    expect(s.hit).toBe(true)
  })
})

describe('applyPrescription never touches warm-up rows (round 3)', () => {
  it('leaves a done warm-up exactly as logged', () => {
    const sets = [
      { weight: 20, r: 8, done: true, phase: 'warmup' },
      { weight: 60, r: 5, done: true },
      { weight: 60, r: 5, done: false },
    ]
    const out = applyPrescription(sets, { kind: 'up', weight: 62.5, reps: 5 })
    expect(out[0]).toEqual({ weight: 20, r: 8, done: true, phase: 'warmup' })
    expect(out[1]).toEqual({ weight: 60, r: 5, done: true })
    expect(out[2]).toEqual({ weight: 62.5, r: 5, done: false })
  })

  it('grows the work rows, not the warm-up rows, when the policy adds sets', () => {
    const sets = [
      { weight: 20, r: 8, done: true, phase: 'warmup' },
      { weight: 60, r: 5, done: true },
      { weight: 60, r: 5, done: false },
    ]
    const out = applyPrescription(sets, { kind: 'up', weight: 62.5, reps: 5, sets: 4 })
    expect(out.filter(s => s.phase !== 'warmup')).toHaveLength(4)
    expect(out.filter(s => s.phase === 'warmup')).toHaveLength(1)
    expect(out[0]).toEqual({ weight: 20, r: 8, done: true, phase: 'warmup' })
  })

  it('an all-warm-up entry terminates and stays untouched', () => {
    const sets = [
      { weight: 20, r: 8, done: true, phase: 'warmup' },
      { weight: 25, r: 6, done: true, phase: 'warmup' },
    ]
    const out = applyPrescription(sets, { kind: 'up', weight: 62.5, reps: 5, sets: 4 })
    expect(out).toEqual(sets)
  })
})

