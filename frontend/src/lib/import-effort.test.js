import { describe, it, expect } from 'vitest'
import { parseImport } from './import-csv.ts'
import { setLabel } from './set-label.ts'
import { effortOf } from './effort.ts'
import { normalizeState } from './profile/index.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])
const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)

const HEVY = 'title,start_time,end_time,exercise_title,set_index,set_type,weight_kg,reps,rpe'
const STRONG = 'Date,Workout Name,Exercise Name,Set Order,Weight,Reps,Seconds,RPE'
const FITNOTES = 'Date,Exercise,Category,Weight,Reps,Distance,Distance Unit,Time'

const rows = (head, ...lines) => parseImport([head, ...lines].join('\n'), builtIns, { unit: 'kg' })
const setsOf = p => p.workouts.flatMap(w => w.entries.flatMap(e => e.sets))

describe('importing effort from another app', () => {
  it('reads the RPE Hevy writes per set', () => {
    const p = rows(HEVY,
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:00",Bench Press (Barbell),0,normal,60,10,8',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:00",Bench Press (Barbell),1,normal,60,8,9.5')
    expect(p.error).toBeUndefined()
    expect(setsOf(p).map(s => s.rpe)).toEqual([8, 9.5])
    expect(p.rpeSets).toBe(2)
    expect(p.rirSets).toBe(0)
  })

  it('reads the RPE Strong writes per set', () => {
    const p = rows(STRONG,
      '2026-01-12 18:00:00,Push,Bench Press (Barbell),1,60,10,0,7.5')
    expect(setsOf(p)[0].rpe).toBe(7.5)
    expect(p.rpeSets).toBe(1)
  })

  it('reads an RIR column when a file has one', () => {
    const p = rows('Date,Exercise,Weight,Reps,RIR',
      '2026-01-12,Bench Press,60,10,2',
      '2026-01-12,Bench Press,60,6,0')
    expect(setsOf(p).map(s => s.rir)).toEqual([2, 0])
    expect(p.rirSets).toBe(2)
    expect(setsOf(p).every(s => s.rpe === undefined)).toBe(true)
  })

  it('treats a blank rating as not rated, not as zero', () => {
    const p = rows(HEVY,
      'Push,"12 Jan 2026, 18:00",,Bench Press (Barbell),0,normal,60,10,',
      'Push,"12 Jan 2026, 18:00",,Bench Press (Barbell),1,normal,60,10,8')
    const s = setsOf(p)
    expect('rpe' in s[0]).toBe(false)
    expect(s[1].rpe).toBe(8)
    expect(p.rpeSets).toBe(1)
  })

  it('does not read a written-out 0 as an RPE', () => {
    const p = rows(STRONG, '2026-01-12 18:00:00,Push,Bench Press (Barbell),1,60,10,0,0')
    expect('rpe' in setsOf(p)[0]).toBe(false)
    expect(p.rpeSets).toBe(0)
  })

  it('caps a rating that overruns the scale instead of dropping the set', () => {
    const p = rows(STRONG, '2026-01-12 18:00:00,Push,Bench Press (Barbell),1,60,10,0,12')
    expect(setsOf(p)[0].rpe).toBe(10)
  })

  it('ignores junk in the rating column', () => {
    const p = rows(STRONG,
      '2026-01-12 18:00:00,Push,Bench Press (Barbell),1,60,10,0,hard',
      '2026-01-12 18:00:00,Push,Bench Press (Barbell),2,60,10,0,-3')
    expect(setsOf(p).every(s => !('rpe' in s))).toBe(true)
    expect(p.rpeSets).toBe(0)
    expect(p.sets).toBe(2)
  })

  it('keeps one scale per set when a file carries both columns', () => {
    const p = rows('Date,Exercise,Weight,Reps,RPE,RIR',
      '2026-01-12,Bench Press,60,10,8,2')
    const s = setsOf(p)[0]
    expect(s.rir).toBe(2)
    expect('rpe' in s).toBe(false)
    expect(setLabel('0025', s, builtIns)).toBe('60×10 (RIR 2)')
  })

  it.each(['-1', 'x'])('keeps a valid RPE when the RIR beside it is %s', rir => {
    const p = rows('Date,Exercise,Weight,Reps,RIR,RPE',
      `2026-01-12,Bench Press,60,10,${rir},8`)
    expect(setsOf(p)).toEqual([{ weight: 60, r: 10, done: true, rpe: 8 }])
    expect(p).toMatchObject({ rpeSets: 1, rirSets: 0 })
  })

  it('keeps the set without a rating when neither its RIR nor its RPE is valid', () => {
    const p = rows('Date,Exercise,Weight,Reps,RIR,RPE',
      '2026-01-12,Bench Press,60,10,-1,0')
    expect(setsOf(p)).toEqual([{ weight: 60, r: 10, done: true }])
    expect(p).toMatchObject({ rpeSets: 0, rirSets: 0 })
  })

  it('puts no effort on a cardio row', () => {
    const p = rows('Date,Exercise,Distance,Distance Unit,Time,RPE',
      '2026-01-12,Running,5,km,00:30:00,7')
    const s = setsOf(p)[0]
    expect(s.min).toBe(30)
    expect('rpe' in s).toBe(false)
    expect(p.rpeSets).toBe(0)
  })

  it('leaves a file without any rating column exactly as it was', () => {
    const p = rows(FITNOTES, '2026-01-12,Bench Press,Chest,60,10,,,')
    const s = setsOf(p)[0]
    expect(s).toEqual({ weight: 60, r: 10, done: true })
    expect(p.rpeSets + p.rirSets).toBe(0)
  })

  it('carries the rating through the unit conversion', () => {
    const p = parseImport([
      'Date,Exercise,Weight,Weight Unit,Reps,RPE',
      '2026-01-12,Bench Press,135,lbs,10,8',
    ].join('\n'), builtIns, { unit: 'kg' })
    const s = setsOf(p)[0]
    expect(s.weight).toBe(61.2)
    expect(s.rpe).toBe(8)
    expect('u' in s).toBe(false)
  })
})

describe('importing a timed hold', () => {
  it('reads a Strong plank with seconds and weight as a time row', () => {
    const p = rows(STRONG, '2026-11-07 18:00:00,Core,Front Plank,1,10,0,60,')
    expect(setsOf(p)[0]).toEqual({ sec: 60, weight: 10, done: true })
  })

  it('reads a FitNotes plank with a time and no distance as a time row', () => {
    const p = rows(FITNOTES, '2026-11-07,Front Plank,Abs,10,,,,00:00:45')
    expect(setsOf(p)[0]).toEqual({ sec: 45, weight: 10, done: true })
  })

  it('keeps the warm-up phase on an imported timed hold', () => {
    const p = rows('Date,Exercise,Weight,Reps,Seconds,Set Type', '2026-11-07,Front Plank,0,0,30,Warm-up')
    expect(setsOf(p)[0]).toEqual({ sec: 30, weight: 0, done: true, phase: 'warmup' })
  })

  it('shows the seconds in the Last time line for an imported hold', () => {
    const p = rows(STRONG, '2026-11-07 18:00:00,Core,Front Plank,1,10,0,60,')
    const entry = p.workouts[0].entries[0]
    expect(setLabel(entry.id, entry.sets[0], builtIns, null)).toBe('1:00 · 10')
  })
})

describe('effort in a backup', () => {
  const DEF_LIKE = { unit: 'kg', workouts: [], routines: [], effort: null }
  const roundTrip = S => Object.assign({ ...DEF_LIKE }, JSON.parse(JSON.stringify(S)))

  it('exports and re-imports both scales and the setting', () => {
    const S = {
      unit: 'kg', effort: 'rpe', routines: [],
      workouts: [{
        date: '2026-01-12', entries: [{ id: '0025', sets: [
          { weight: 60, r: 10, rpe: 8, done: true },
          { weight: 60, r: 8, rir: 1, done: true },
          { weight: 60, r: 12, done: true },
        ] }],
      }],
    }
    const back = roundTrip(S)
    expect(effortOf(back)).toBe('rpe')
    const [a, b, c] = back.workouts[0].entries[0].sets
    expect(a.rpe).toBe(8)
    expect(b.rir).toBe(1)
    expect('rpe' in c || 'rir' in c).toBe(false)
    expect(setLabel('0025', a, builtIns)).toBe('60×10 (RPE 8)')
    expect(setLabel('0025', b, builtIns)).toBe('60×8 (RIR 1)')
    expect(setLabel('0025', c, builtIns)).toBe('60×12')
  })

  it('restores a backup written before the setting existed', () => {
    expect(effortOf(admit({ showRir: true, workouts: [], routines: [] }))).toBe('rir')
    expect(effortOf(admit({ workouts: [], routines: [] }))).toBe('none')
  })
})
