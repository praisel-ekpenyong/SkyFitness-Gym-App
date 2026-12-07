import { describe, it, expect } from 'vitest'
import { applyHypertrophyPlan } from './hypertrophy-5day.js'
import { act } from '../active-workout.js'
import { recordWeighIn } from '../bodyweight.js'
import { isPerSide, isWorkSet } from '../set-row.js'
import { freshProfile } from '../profile/index.js'
import { round1 } from '../units.js'
import { DAY_MS } from '../dates.js'
import { loadRecords } from '../training-log.js'
import { deleteWorkout } from '../profile/workouts.js'
import { DELOAD_AFTER } from '../progression.js'

const BODYWEIGHT = 75

const LIFTER = {
  '0025': { weight: 70, e1rm: 90 }, '0652': { weight: 2.5, e1rm: 20, bodyweight: true }, '0238': { weight: 20, e1rm: 34 },
  '0179': { weight: 15, e1rm: 26 }, '0861': { weight: 70, e1rm: 100 }, '0178': { weight: 10, e1rm: 17 },
  '0194': { weight: 20, e1rm: 34 }, '0043': { weight: 60, e1rm: 100 }, '0085': { weight: 60, e1rm: 110 },
  '0410': { weight: 16, e1rm: 34 }, '0409': { weight: 20, e1rm: 40 }, '0175': { weight: 30, e1rm: 50 },
  '0314': { weight: 26, e1rm: 36 }, '0405': { weight: 20, e1rm: 30 }, '0180': { weight: 60, e1rm: 90 },
  '0327': { weight: 22, e1rm: 34 }, '0225': { weight: 7.5, e1rm: 13 }, '0318': { weight: 10, e1rm: 16 },
  '0313': { weight: 14, e1rm: 22 },
  'Bayesian cable curl': { weight: 12.5, e1rm: 20 }, 'Incline lying dumbbell leg curl': { weight: 12, e1rm: 20 },
  'Heel-elevated dumbbell squat': { weight: 24, e1rm: 45 }, 'Deep dumbbell sumo squat': { weight: 28, e1rm: 55 },
  'Twin D-handle lat pulldown': { weight: 60, e1rm: 85 },
}

const WEEKLY_GAIN = 0.01
const pad2 = n => String(n).padStart(2, '0')
const iso = ms => {
  const dt = new Date(ms)
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`
}
const weekday = ms => new Date(ms).getUTCDay()
const round = round1
const ZERO_LOAD_CAPACITY = 30
const epleyReps = (e1rm, w) => (e1rm > 0 && w > 0 ? 30 * (e1rm / w - 1) : null)
const capacity = (e1rm, w) => (w <= 0 ? ZERO_LOAD_CAPACITY : Math.max(0, Math.floor(epleyReps(e1rm, w) ?? 0)))

function mustAct(S, command, d) {
  const res = act(S, command)
  if (!res.ok) throw new Error(`generateHistory: ${command.type} was refused on ${d}`)
  return res
}

function generateHistory({ start = '2026-09-07', weeks = 8, day = () => ({}), lifter = {} } = {}) {
  const S = freshProfile()
  applyHypertrophyPlan(S)
  const nameOf = id => S.customEx.find(c => c.id === id)?.name
  const byKey = (map, id) => {
    const n = nameOf(id)
    return map[id] ?? (n ? map[n] : undefined)
  }
  const profile = id => byKey(lifter, id) || byKey(LIFTER, id) || { weight: 20, e1rm: 30 }
  const t0 = Date.parse(`${start}T00:00:00Z`)
  let n = 0

  for (let i = 0; i < weeks * 7; i++) {
    const ms = t0 + i * DAY_MS
    const d = iso(ms)
    const week = Math.floor(i / 7)
    recordWeighIn(S, { date: d, weight: round(BODYWEIGHT + 0.2 * (i / 7) + ((i * 7) % 5 - 2) * 0.1) })
    const routineId = S.week[weekday(ms)]
    if (!routineId) continue
    const opts = day({ d, week, routineId, routine: S.routines.find(r => r.id === routineId) })
    if (opts === null) continue
    const { setsFactor = 1, dropSets = 0, strength = 1, only, ceiling = {}, gain = {} } = opts || {}

    mustAct(S, { type: 'begin', routineId }, d)
    const A = S.active
    if (!A) continue
    Object.assign(A, { id: `w${++n}`, date: d, start: ms + 18 * 3600000 })
    if (only != null) A.entries = A.entries.slice(0, only)
    A.entries.forEach(entry => {
      const p = profile(entry.id)
      const workSets = entry.sets.filter(isWorkSet)
      const keep = dropSets ? Math.max(2, workSets.length - dropSets) : Math.max(1, Math.round(workSets.length * setsFactor))
      const rate = byKey(gain, entry.id) ?? WEEKLY_GAIN
      const e1rm = p.e1rm * (1 + rate * week) * strength
      const cap = byKey(ceiling, entry.id) ?? Infinity
      const side = isPerSide(entry.target) ? 2 : 1
      const top = entry.target?.reps ?? 10
      const linear = entry.target?.prog === 'linear'
      let kept = 0
      entry.sets = entry.sets.filter(s => !isWorkSet(s) || kept++ < keep).map((s, k) => {
        if (!isWorkSet(s)) return s
        const w = Math.min(cap, (s.weight ?? 0) > 0 ? (s.weight ?? 0) : p.weight)
        const load = p.bodyweight ? w + BODYWEIGHT : w
        const max = p.bodyweight ? (e1rm + BODYWEIGHT) : e1rm
        const fresh = capacity(max, load) - k
        const asked = Math.round((linear ? (s.r ?? 0) : top) / side)
        const perSide = Math.max(1, Math.min(asked, fresh - 1))
        return { ...s, weight: w, r: perSide * side, done: true, rir: Math.max(0, fresh - perSide) }
      })
    })
    const res = mustAct(S, { type: 'finish' }, d)
    if (res.result) res.result.workout.end = ms + 19 * 3600000
  }
  return S
}

function entriesOf(S, routineName, exIdOrName, nth = 0) {
  const routine = S.routines.find(r => r.name === routineName)
  const id = S.customEx.find(c => c.name === exIdOrName)?.id || exIdOrName
  return S.workouts
    .filter(w => routine && w.routineId === routine.id)
    .map(w => w.entries.filter(e => e.id === id)[nth])
    .filter(Boolean)
}


const kinds = entries => entries.map(e => e.plan?.kind)
const firstIndex = (entries, kind) => entries.findIndex(e => e.plan?.kind === kind)
const work = e => e.sets.filter(s => s.done)
const weakest = e => Math.min(...work(e).map(s => s.r))

describe('scenario 1: baseline, 8 clean weeks', () => {
  const S = generateHistory({ weeks: 8 })

  it('trains Mon, Tue, Thu, Fri and Sat only, with a weigh-in every day', () => {
    expect(S.workouts).toHaveLength(40)
    expect(S.bodyweight).toHaveLength(56)
    expect(new Set(S.workouts.map(w => new Date(`${w.date}T00:00:00Z`).getUTCDay()))).toEqual(new Set([1, 2, 4, 5, 6]))
  })

  it('adds 2.5 kg to the squat every clean session on linear progression', () => {
    const squat = entriesOf(S, 'Lower', '0043')
    expect(kinds(squat).slice(1).every(k => k === 'up')).toBe(true)
    expect(work(squat.at(-1))[0].weight).toBe(77.5)
  })

  it('raises Thursday bench within the 8 weeks, with no deload', () => {
    const bench = entriesOf(S, 'Push', '0025')
    expect(kinds(bench)).toContain('up')
    expect(kinds(bench)).not.toContain('deload')
    expect(work(bench.at(-1))[0].weight).toBeGreaterThan(work(bench[0])[0].weight)
  })

  it('progresses Monday and Friday lateral raises on separate streams, with no deload', () => {
    ;['Upper', 'Pull'].forEach(day => {
      const raise = entriesOf(S, day, '0178')
      // The first finished Entry records the next Prescription the summary showed.
      expect(raise[0].plan.kind, day).toBe('up')
      expect(kinds(raise), day).toContain('up')
      expect(kinds(raise), day).not.toContain('deload')
      expect(work(raise.at(-1))[0].weight, day).toBeGreaterThan(work(raise[0])[0].weight)
      // Compare reps once the working weight is reached; the first session is the light baseline.
      expect(weakest(raise.at(-1)), day).toBeGreaterThan(weakest(raise[1]))
    })
  })

  it('reads Monday and Thursday bench as separate streams, so their weights can drift apart', () => {
    expect(entriesOf(S, 'Push', '0025')[0].plan.kind).toBe('hold')
  })
})

describe('scenario 1b: isolation total-reps target', () => {
  const S = generateHistory({ weeks: 6, lifter: { '0178': { weight: 12.5, e1rm: 19 } }, day: () => ({ gain: { '0178': 0 } }) })
  const raise = entriesOf(S, 'Push', '0178')

  it('holds below the top of the range, then deloads a lifter the plan would step up', () => {
    expect(work(raise[0]).map(s => s.r)).toEqual([14, 13, 12, 11])
    expect(kinds(raise)).toEqual(['hold', 'hold', 'hold', 'hold', 'deload', 'up'])
  })
})

describe('scenario 2: illness', () => {
  const lifter = { '0194': { weight: 27.5, e1rm: 34 } }
  const flat = { gain: { '0194': 0 } }
  const sick = ({ week, routine }) => (week === 2 && routine.name === 'Push' ? { ...flat, strength: 0.8 } : flat)
  const skipped = ({ week, routine }) => (week === 2 && routine.name === 'Push' ? null : flat)
  const ill = generateHistory({ weeks: 8, lifter, day: sick })
  const control = generateHistory({ weeks: 8, lifter, day: skipped })

  it('resumes at the dropped Increment the session after the sick one', () => {
    const push = ill.routines.find(r => r.name === 'Push').id
    const sessions = ill.workouts.filter(w => w.routineId === push)
    const sickDay = sessions.findIndex(w => w.date === '2026-09-24')
    const after = sessions[sickDay + 1]
    expect(sickDay).toBe(2)
    expect(after.date).toBe('2026-10-01')
    // The sick session records the Drop the summary showed; the next Target resumes at 22.5.
    expect(after.entries.find(e => e.id === '0194').plan).toMatchObject({ kind: 'hold', weight: 22.5 })
    expect(entriesOf(control, 'Push', '0194').some(e => e.plan?.weight === 22.5 && e.plan.kind === 'down')).toBe(false)
  })
})

describe('scenario 3: leg ramp', () => {
  const ramp = ({ week, routine }) => (week < 2 && ['Lower', 'Legs'].includes(routine.name) ? { dropSets: 1 } : {})
  const S = generateHistory({ weeks: 5, day: ramp })

  it('reads a skipped ramp set as missed reps before the squat advances', () => {
    expect(kinds(entriesOf(S, 'Lower', '0043')).slice(0, 4)).toEqual(['hold', 'hold', 'up', 'up'])
  })
})

describe('scenario 4: exam week', () => {
  const exam = ({ week, routine }) => (week === 4
    ? (['Upper', 'Lower'].includes(routine.name) ? { setsFactor: 1 / 3, strength: 0.95 } : null)
    : {})
  const S = generateHistory({ weeks: 7, day: exam })

  it('advances again the week after the reduced exam week', () => {
    const bench = entriesOf(S, 'Upper', '0025')
    expect(work(bench[4])).toHaveLength(1)
    expect(bench[5].plan).toMatchObject({ kind: 'up', weight: 72.5, reps: 5 })
    const squat = entriesOf(S, 'Lower', '0043')
    expect(squat[5].plan).toMatchObject({ kind: 'up', weight: 72.5 })
  })
})

describe('scenario 5: stall and deload', () => {
  const S = generateHistory({ weeks: 8, lifter: { '0194': { weight: 27.5, e1rm: 34 } }, day: () => ({ gain: { '0194': 0 } }) })
  const ext = entriesOf(S, 'Push', '0194')

  it(`drops into the range, then deloads about 10% after ${DELOAD_AFTER.double} flat sessions on double progression`, () => {
    expect(ext[firstIndex(ext, 'down')].plan.weight).toBe(25)
    expect(firstIndex(ext, 'deload')).toBe(firstIndex(ext, 'down') + 1 + DELOAD_AFTER.double)
    expect(ext[firstIndex(ext, 'deload')].plan.weight).toBe(22.5)
  })
})

describe('scenario 6: load ceiling', () => {
  const S = generateHistory({ weeks: 8, day: () => ({ ceiling: { 'Heel-elevated dumbbell squat': 30 } }) })
  const squat = entriesOf(S, 'Legs', 'Heel-elevated dumbbell squat')

  it('keeps prescribing heavier dumbbells once the lifter is capped', () => {
    expect(squat.slice(3).every(e => e.plan.kind === 'up' && work(e)[0].weight === 30)).toBe(true)
  })
})

describe('scenario 7: Records', () => {
  const S = generateHistory({ weeks: 3 })
  const lower = () => S.workouts.filter(w => w.name === 'Lower')
  const squatRecord = w => loadRecords(S, w).some(r => r.id === '0043')

  it('makes no Record on the first session, then one on each heavier squat', () => {
    expect(squatRecord(lower()[0])).toBe(false)
    expect(lower().slice(1).every(squatRecord)).toBe(true)
  })

  it('re-reads Records after a deletion: deleting the heaviest leaves the earlier one standing', () => {
    const [, second, third] = lower()
    deleteWorkout(S, third.id)
    expect(squatRecord(second)).toBe(true)
  })
})
