import { describe, expect, it } from 'vitest'
import { parseImport } from './import-csv.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])
const parse = (lines, opts, catalogue = builtIns) => /** @type {import('./import-csv.ts').ParsedWorkoutsImport} */ (parseImport(lines.join('\n'), catalogue, opts))
const setsOf = parsed => parsed.workouts.flatMap(w => w.entries.flatMap(e => e.sets))
const hours = ms => { const d = new Date(ms); return [d.getHours(), d.getMinutes()] }

describe('a row that is skipped', () => {
  it('is skipped when the lifter\'s Custom exercise of that name has an unusable id', () => {
    const mine = /** @type {any} */ ({ id: 7, name: 'Zorb Press', bodyPart: 'chest', eq: 'custom', custom: true })
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps,Set Type',
      '2026-08-08,Zorb Press,80,lb,5,warmup',
      '2026-08-08,Bench Press,80,,5,',
    ], { unit: 'kg' }, catalogueOf([mine]))
    expect(parsed).toMatchObject({ sets: 1, skipped: 1, warmups: 0, matched: 1, matchedSets: 1, created: 0, fileUnit: 'lb' })
  })

  it('still counts its weight unit when it has no usable numbers', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps',
      '2026-08-08,Bench Press,0,lb,0',
      '2026-08-08,Bench Press,100,kg,5',
    ], { unit: 'kg' })
    expect(parsed).toMatchObject({ sets: 1, skipped: 1, fileUnit: '', mixedUnits: true, converted: true })
    expect(setsOf(parsed)).toEqual([{ weight: 100, r: 5, done: true }])
  })

  it('does not count its weight unit when it has no date', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps',
      'nonsense,Bench Press,80,lb,5',
      '2026-08-08,Bench Press,100,kg,5',
    ], { unit: 'kg' })
    expect(parsed).toMatchObject({ fileUnit: 'kg', mixedUnits: false, converted: false })
  })

  it('leaves no Workouts and no date range when every row is skipped', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,,'])
    expect(parsed).toMatchObject({ kind: 'workouts', workouts: [], sets: 0, skipped: 1, from: null, to: null })
  })
})

describe('start times', () => {
  it('keeps a row whose date cannot be read when its start time carries a day', () => {
    const parsed = parse(['Date,Start Time,Exercise,Weight,Reps', 'nonsense,2026-08-08 18:15,Bench Press,80,5'])
    expect(parsed).toMatchObject({ sets: 1, skipped: 0, from: '2026-08-08' })
    expect(hours(parsed.workouts[0].start)).toEqual([18, 15])
  })

  it('keeps the last end time that carries a time', () => {
    const parsed = parse([
      'Date,Start Time,End Time,Exercise,Weight,Reps',
      '2026-08-08,09:00,2026-08-08 09:30,Bench Press,80,5',
      '2026-08-08,09:00,2026-08-08 10:15,Bench Press,80,5',
      '2026-08-08,09:00,2026-08-08,Bench Press,80,5',
      '2026-08-08,09:00,,Bench Press,80,5',
    ])
    expect(hours(parsed.workouts[0].end)).toEqual([10, 15])
  })
})

describe('grouping rows into a Workout', () => {
  it('treats Workout names that differ only in case and spacing as one', () => {
    const parsed = parse([
      'Date,Workout Name,Exercise,Weight,Reps',
      '2026-08-08,Push Day,Bench Press,80,5',
      '2026-08-08,push   DAY,Squat,100,5',
    ])
    expect(parsed.workouts.map(w => [w.name, w.entries.map(e => e.id)])).toEqual([['Push Day', ['0025', '0043']]])
  })

  it('keeps the last note written for an exercise', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps,Notes',
      '2026-08-08,Bench Press,80,5,first',
      '2026-08-08,Bench Press,80,5,second',
      '2026-08-08,Bench Press,80,5,',
    ])
    expect(parsed.workouts[0].entries[0].notes).toBe('second')
  })
})

describe('the kind of set a row makes', () => {
  it.each(['RPE', 'RIR'])('gives a timed hold no rating from its %s cell', column => {
    const parsed = parse([`Date,Exercise,Seconds,${column}`, '2026-08-08,Front Plank,60,8'], { unit: 'kg' })
    expect(setsOf(parsed)).toEqual([{ sec: 60, weight: 0, done: true }])
    expect(parsed).toMatchObject({ rpeSets: 0, rirSets: 0 })
  })
})

describe('weights in a file with a unit', () => {
  it('reads a row with no unit in the unit the rest of the file uses', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps',
      '2026-08-08,Bench Press,135,lbs,5',
      '2026-08-09,Bench Press,135,,5',
    ], { unit: 'kg' })
    expect(setsOf(parsed).map(s => s.weight)).toEqual([61.2, 61.2])
  })

  it('leaves a row with no unit as written when the file mixes units', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps',
      '2026-08-08,Bench Press,135,lbs,5',
      '2026-08-09,Bench Press,100,kg,5',
      '2026-08-10,Bench Press,70,,5',
    ], { unit: 'kg' })
    expect(setsOf(parsed).map(s => s.weight)).toEqual([61.2, 100, 70])
  })

  it('converts the weight of a timed hold', () => {
    const parsed = parse(['Date,Exercise,Weight,Weight Unit,Seconds', '2026-08-08,Front Plank,135,lbs,60'], { unit: 'kg' })
    expect(setsOf(parsed)).toEqual([{ sec: 60, weight: 61.2, done: true }])
  })
})
