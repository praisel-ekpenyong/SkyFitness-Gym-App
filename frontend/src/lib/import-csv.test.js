import { describe, expect, it } from 'vitest'
import { parseImport, createAppleHealthBodyweightParser, mergeImport, importPreview } from './import-csv.ts'
import { best, e1rmSeries, tonnage } from './training-log.ts'
import { act } from './active-workout.ts'
import { normalizeState } from './profile/index.ts'
import { normalizeWeight, switchUnit } from './units.ts'
import { catalogueOf } from './catalogue.ts'
import { SCHEMA_VERSION } from './profile/index.ts'

const builtIns = catalogueOf([])
const NOW = Date.UTC(2026, 0, 5)
const admit = raw => normalizeState(raw, NOW)
const parseWorkoutCSV = (...args) => parseImport(...args)
const parseBodyweight = (text, opts) => parseImport(text, builtIns, opts)

const CSV = [
  'Date,Exercise,Weight,Reps,Set Type',
  '2026-08-08,Bench Press,100,5,Warm-up',
  '2026-08-08,Bench Press,80,5,Working',
].join('\n')

describe('CSV warm-up provenance', () => {
  it('retains the imported warm-up phase and keeps it out of Tonnage', () => {
    const parsed = parseWorkoutCSV(CSV, builtIns, { unit: 'kg' })
    const entry = parsed.workouts[0].entries[0]

    expect(parsed.warmups).toBe(1)
    expect(entry.sets).toEqual([
      { weight: 100, r: 5, done: true, phase: 'warmup' },
      { weight: 80, r: 5, done: true },
    ])
    expect(parsed.workouts[0].vol).toBeUndefined()
    expect(tonnage({ unit: 'kg' }, parsed.workouts[0])).toBe(400)
  })
})


describe('an imported Workout reads like the same Workout logged in Sky', () => {
  const sets = [{ weight: 80, r: 5, done: true }, { weight: 100, r: 3, done: true }, { weight: 90, r: 5, done: true }]
  const csv = ['Date,Exercise,Weight,Reps', ...sets.map(s => `2026-08-08,Bench Press,${s.weight},${s.r}`)].join('\n')

  const loggedInSky = () => {
    const S = {
      schemaVersion: SCHEMA_VERSION, unit: 'kg', routines: [], workouts: [], bodyweight: [],
      active: { id: 'a1', date: '2026-08-08', start: 1000, routineId: null, name: 'Freestyle', bw: null, unit: 'kg', cur: 0, entries: [{ id: '0025', sets: sets.map(s => ({ ...s })) }] },
    }
    act(S, { type: 'finish' })
    return S
  }

  it('gives the same Best and remembers no top weight beside its Sets (ADR 0020)', () => {
    const imported = { unit: 'kg', workouts: [], customEx: [] }
    mergeImport(imported, parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    const logged = loggedInSky()

    expect(best(imported, '0025')).toBe(100)
    expect(best(imported, '0025')).toBe(best(logged, '0025'))
    expect(e1rmSeries(imported, '0025').map(p => p.y)).toEqual(e1rmSeries(logged, '0025').map(p => p.y))
    expect(imported.workouts[0].entries[0]).not.toHaveProperty('topW')
    expect(logged.workouts[0].entries[0]).not.toHaveProperty('topW')
  })

  it('leaves the top weight of a Workout imported earlier as it was stored', () => {
    const earlier = { id: 'iw-old', date: '2026-08-01', start: 1, entries: [{ id: '0025', topW: 100, sets: [{ weight: 100, r: 5, done: true }] }] }
    const S = { unit: 'kg', workouts: [earlier], customEx: [] }
    mergeImport(S, parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    expect(S.workouts.find(w => w.id === 'iw-old').entries[0].topW).toBe(100)
  })
})


describe('CSV import enters through admit and the one Workout order', () => {
  it('round-trips imported Workouts through admit unchanged', () => {
    const parsed = parseWorkoutCSV([
      'Date,Exercise,Weight,Reps,Set Type,RPE,Seconds',
      '2026-08-08,Bench Press,100,5,Warm-up,,0',
      '2026-08-08,Bench Press,80,5,Working,8,0',
      '2026-08-09,Squat (Barbell),120,3,Working,,0',
      '2026-08-09,Front Plank,10,0,Working,,60',
    ].join('\n'), builtIns, { unit: 'kg' })
    expect(admit({ workouts: parsed.workouts }).workouts).toEqual(parsed.workouts)
  })

  it('merges imported Workouts in date, then start, then original-position order', () => {
    const S = { workouts: [{ id: 'existing', date: '2026-08-09', start: 1, entries: [] }], customEx: [] }
    const parsed = {
      kind: 'workouts',
      customEx: [],
      workouts: [
        { id: 'later', date: '2026-08-10', start: 1, entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] },
        { id: 'same-day-second', date: '2026-08-11', start: 9, entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] },
        { id: 'same-day-first', date: '2026-08-11', start: 2, entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] },
        { id: 'earlier', date: '2026-08-08', start: 1, entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] },
      ],
    }
    mergeImport(S, parsed)
    expect(S.workouts.map(w => w.id)).toEqual(['earlier', 'existing', 'later', 'same-day-first', 'same-day-second'])
  })
})

describe('CSV import groups rows into source Workouts', () => {
  it('keeps sessions with different start times on the same date separate', () => {
    const parsed = parseWorkoutCSV([
      'Date,Workout Name,Exercise,Weight,Reps',
      '2026-08-08 09:00,Morning,Bench Press,80,5',
      '2026-08-08 09:00,Morning,Squat,100,5',
      '2026-08-08 17:30,Evening,Bench Press,90,5',
    ].join('\n'), builtIns, { unit: 'kg' })

    expect(parsed.workouts).toHaveLength(2)
    expect(parsed.workouts.map(w => w.name)).toEqual(['Morning', 'Evening'])
    expect(parsed.workouts.map(w => new Date(w.start).getHours())).toEqual([9, 17])
    expect(parsed.workouts.map(w => w.entries.length)).toEqual([2, 1])
  })

  it('uses the full source timestamp when sessions start within the same minute', () => {
    const parsed = parseWorkoutCSV([
      'title,start_time,exercise_title,set_index,weight_kg,reps',
      'Morning,"2026-08-08 09:00:12",Bench Press,0,80,5',
      'Morning,"2026-08-08 09:00:48",Squat,0,100,5',
    ].join('\n'), builtIns, { unit: 'kg' })

    expect(parsed.workouts).toHaveLength(2)
    expect(parsed.workouts.map(w => new Date(w.start).getSeconds())).toEqual([12, 48])
  })

  it('uses a separate Start Time column when the Date column has no time', () => {
    const parsed = parseWorkoutCSV([
      'Date,Start Time,Workout Name,Exercise,Weight,Reps',
      '2026-08-08,09:00,Same Day,Bench Press,80,5',
      '2026-08-08,17:30,Same Day,Squat,100,5',
    ].join('\n'), builtIns, { unit: 'kg' })

    expect(parsed.workouts).toHaveLength(2)
    expect(parsed.workouts.map(w => new Date(w.start).getHours())).toEqual([9, 17])
  })

  it('groups untimed rows by workout name, or by date when no name is available', () => {
    const named = parseWorkoutCSV([
      'Date,Workout Name,Exercise,Weight,Reps',
      '2026-08-08,Push Day,Bench Press,80,5',
      '2026-08-08, Push   Day ,Squat,100,5',
      '2026-08-08,Leg Day,Deadlift,120,5',
    ].join('\n'), builtIns, { unit: 'kg' })
    expect(named.workouts).toHaveLength(2)
    expect(named.workouts.map(w => w.name)).toEqual(['Push Day', 'Leg Day'])
    expect(named.workouts.map(w => w.entries.length)).toEqual([2, 1])

    const dateOnly = parseWorkoutCSV([
      'Date,Exercise,Weight,Reps',
      '2026-08-08,Bench Press,80,5',
      '2026-08-08,Squat,100,5',
    ].join('\n'), builtIns, { unit: 'kg' })
    expect(dateOnly.workouts).toHaveLength(1)
    expect(dateOnly.workouts[0].entries).toHaveLength(2)
  })
})


describe('mergeImport defensive guards', () => {
  it('handles missing workouts and entries without throwing', () => {
    const S1 = {}
    expect(() => mergeImport(S1, { kind: 'workouts', workouts: [{ date: '2026-08-08', entries: null }], customEx: [] })).not.toThrow()
    expect(S1.workouts).toBeDefined()
    const S2 = { workouts: null, customEx: null, bodyweight: [] }
    const parsed2 = { kind: 'workouts', workouts: [{ date: '2026-08-09', entries: [{ id: '0025', sets: [{ weight: 60, r: 5, done: true }] }] }], customEx: [] }
    expect(() => mergeImport(S2, parsed2)).not.toThrow()
    expect(S2.workouts.length).toBe(1)
    const S3 = {}
    const parsed3 = { kind: 'workouts', workouts: [{ date: '2026-08-10' }], customEx: [] }
    expect(() => mergeImport(S3, parsed3)).not.toThrow()
  })

  it('handles completely absent S.workouts gracefully', () => {
    const S = { bodyweight: [] }
    const parsed = { kind: 'workouts', workouts: [{ date: '2026-08-11', entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] }], customEx: [] }
    expect(() => mergeImport(S, parsed)).not.toThrow()
    expect(S.workouts).toHaveLength(1)
    expect(S.workouts[0].entries).toHaveLength(1)
  })
})


describe('mergeImport writes no heaviest-weight cache or Records list', () => {
  it('adds Workouts without stamping prs or touching exWeights', () => {
    const cache = { '0025': { weight: 20, date: '2026-01-01', unit: 'kg' } }
    const S = { workouts: [], customEx: [], exWeights: cache }
    const parsed = { kind: 'workouts', workouts: [{ id: 'iw1', date: '2026-08-11', entries: [{ id: '0025', sets: [{ weight: 50, r: 5, done: true }] }] }], customEx: [] }
    expect(mergeImport(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(S.exWeights).toEqual({ '0025': { weight: 20, date: '2026-01-01', unit: 'kg' } })
    const fresh = {}
    mergeImport(fresh, parsed)
    expect('exWeights' in fresh).toBe(false)
    const csv = parseWorkoutCSV('Date,Exercise,Weight,Reps\n2026-08-08,Bench Press,80,5', builtIns, { unit: 'kg' })
    expect('prs' in csv.workouts[0]).toBe(false)
  })
})


describe('import custom-exercise body-part fallback', () => {
  const byName = parsed => Object.fromEntries(parsed.customEx.map(c => [c.name, c]))

  it('maps known categories onto body parts, case-insensitively', () => {
    const csv = [
      'Date,Exercise,Category,Weight,Reps',
      '2026-08-08,Zzx Qqq Alpha Lift,Chest,80,5',
      '2026-08-08,Zzx Qqq Beta Lift,SHOULDERS,40,8',
      '2026-08-08,Zzx Qqq Gamma Lift,Biceps,30,10',
    ].join('\n')
    const customs = byName(parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    expect(customs['zzx qqq alpha lift'].bodyPart).toBe('chest')
    expect(customs['zzx qqq beta lift'].bodyPart).toBe('shoulders')
    expect(customs['zzx qqq gamma lift'].bodyPart).toBe('upper arms')
  })

  it("falls back to 'upper legs' for an unknown category on a strength row", () => {
    const csv = [
      'Date,Exercise,Category,Weight,Reps',
      '2026-08-08,Zzx Qqq Mystery Lift,Mystery,80,5',
    ].join('\n')
    const customs = byName(parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    const rec = customs['zzx qqq mystery lift']
    expect(rec.bodyPart).toBe('upper legs')
    expect(rec.name).toBe('zzx qqq mystery lift')
    expect(rec.tg).toBe('')
    expect(rec.sm).toBeUndefined()
  })

  it("falls back to 'cardio' when the row carries distance", () => {
    const csv = [
      'Date,Exercise,Category,Distance',
      '2026-08-08,Zzx Qqq Cardio Thing,Mystery,5',
    ].join('\n')
    const customs = byName(parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    expect(customs['zzx qqq cardio thing'].bodyPart).toBe('cardio')
  })

  it("falls back to 'upper legs' for a timed row without reps", () => {
    const csv = [
      'Date,Exercise,Category,Time',
      '2026-08-08,Zzx Qqq Row Thing,Mystery,30:00',
    ].join('\n')
    const customs = byName(parseWorkoutCSV(csv, builtIns, { unit: 'kg' }))
    expect(customs['zzx qqq row thing'].bodyPart).toBe('upper legs')
  })
})


describe('mergeImport bodyweight skip rule', () => {
  it('leaves existing days alone and reports added/skipped', () => {
    const S = { bodyweight: [{ date: '2026-01-01', weight: 80, t: 1 }] }
    const res = mergeImport(S, {
      kind: 'bodyweight',
      bodyweight: [{ date: '2026-01-01', weight: 81, t: 2 }, { date: '2026-01-02', weight: 79, t: 3 }],
    })
    expect(res).toEqual({ added: 1, skipped: 1 })
    expect(S.bodyweight).toEqual([
      { date: '2026-01-01', weight: 80, t: 1 },
      { date: '2026-01-02', weight: 79, t: 3 },
    ])
  })

  it('normalizes a missing bodyweight log instead of throwing', () => {
    const S = {}
    const res = mergeImport(S, { kind: 'bodyweight', bodyweight: [{ date: '2026-01-02', weight: 79 }] })
    expect(res).toEqual({ added: 1, skipped: 0 })
    expect(S.bodyweight).toHaveLength(1)
  })
})


describe('importPreview — the totalling dry-run', () => {
  const workoutParsed = () => parseWorkoutCSV(CSV, builtIns, { unit: 'kg' })

  it('reuses an imported custom exercise so the same file skips while changed Workouts still import', () => {
    const csv = 'Date,Exercise,Weight,Reps\n2026-08-08,Zzx Qqq Custom Lift,80,5'
    const S = { unit: 'kg', workouts: [], customEx: [] }

    const first = parseWorkoutCSV(csv, catalogueOf(S.customEx), { unit: S.unit })
    expect(mergeImport(S, first)).toEqual({ added: 1, skipped: 0 })
    expect(S.customEx).toHaveLength(1)
    const customId = S.customEx[0].id

    const repeated = parseWorkoutCSV(csv, catalogueOf(S.customEx), { unit: S.unit })
    expect(repeated.workouts[0].entries[0].id).toBe(customId)
    expect(importPreview(S, repeated)).toEqual({ added: 0, skipped: 1 })
    expect(mergeImport(S, repeated)).toEqual({ added: 0, skipped: 1 })
    expect(S.workouts).toHaveLength(1)
    expect(S.customEx).toHaveLength(1)

    const changed = parseWorkoutCSV(csv.replace(',80,5', ',85,5'), catalogueOf(S.customEx), { unit: S.unit })
    expect(changed.workouts[0].entries[0].id).toBe(customId)
    expect(importPreview(S, changed)).toEqual({ added: 1, skipped: 0 })
    expect(mergeImport(S, changed)).toEqual({ added: 1, skipped: 0 })
    expect(S.workouts).toHaveLength(2)
    expect(S.customEx).toHaveLength(1)
  })

  it('reports exactly what mergeImport will return, without writing (workouts)', () => {
    const S0 = { workouts: [], customEx: [] }
    const preview = importPreview(S0, workoutParsed())
    expect(S0.workouts).toEqual([])

    const S1 = { workouts: [], customEx: [] }
    const merged = mergeImport(S1, workoutParsed())
    expect(preview).toEqual(merged)
  })

  it('counts exact normalized Workouts as skipped even when their generated ids differ', () => {
    const parsed = workoutParsed()
    const existing = { ...parsed.workouts[0], id: 'existing-id' }
    const S = { workouts: [existing], customEx: [] }

    expect(importPreview(S, parsed)).toEqual({ added: 0, skipped: 1 })
    expect(mergeImport(S, parsed)).toEqual({ added: 0, skipped: 1 })
    expect(S.workouts).toEqual([existing])
  })

  it('adds a non-identical Workout even when the date already has a Workout', () => {
    const parsed = workoutParsed()
    const existing = { ...parsed.workouts[0], id: 'existing', name: 'Earlier session' }
    const S = { workouts: [existing], customEx: [] }

    expect(importPreview(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(mergeImport(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(S.workouts).toHaveLength(2)
    expect(S.workouts[0]).toBe(existing)
  })

  it('keeps nested entry ids significant when checking exact Workout duplicates', () => {
    const parsed = workoutParsed()
    const existing = {
      ...parsed.workouts[0],
      id: 'existing-id',
      entries: parsed.workouts[0].entries.map(entry => ({ ...entry, id: 'different-entry-id' })),
    }

    expect(importPreview({ workouts: [existing], customEx: [] }, parsed))
      .toEqual({ added: 1, skipped: 0 })
  })

  it('delegates the bodyweight branch and matches mergeImport there too', () => {
    const S0 = { bodyweight: [{ date: '2026-01-01', weight: 80 }] }
    const parsed = { kind: 'bodyweight', bodyweight: [{ date: '2026-01-01', weight: 81 }, { date: '2026-01-02', weight: 79 }] }
    expect(importPreview(S0, parsed)).toEqual({ added: 1, skipped: 1 })
    expect(S0.bodyweight).toHaveLength(1)

    const S1 = { bodyweight: [{ date: '2026-01-01', weight: 80 }] }
    expect(mergeImport(S1, parsed)).toEqual({ added: 1, skipped: 1 })
  })
})

describe('exercise notes CSV import mapping', () => {
  it('maps Hevy exercise_notes to entry.notes, trimming and capping at 500 chars', () => {
    const longNote = 'B'.repeat(600)
    const csv = [
      'title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      `"Leg Day","2026-09-01 10:00:00","2026-09-01 11:00:00","","Bench Press","", " Seat 5, pin 3 ",0,"normal",80,5,,,`,
      `"Leg Day","2026-09-01 10:00:00","2026-09-01 11:00:00","","Bench Press","","",1,"normal",80,5,,,`,
      `"Leg Day","2026-09-01 10:00:00","2026-09-01 11:00:00","","Squat (Barbell)","","${longNote}",0,"normal",100,5,,,`,
      `"Leg Day","2026-09-01 10:00:00","2026-09-01 11:00:00","","Deadlift (Barbell)","","   ",0,"normal",120,5,,,`,
    ].join('\n')

    const res = parseWorkoutCSV(csv, builtIns, { unit: 'kg' })
    expect(res.workouts).toHaveLength(1)
    const entries = res.workouts[0].entries
    expect(entries).toHaveLength(3)

    expect(entries[0].notes).toBe('Seat 5, pin 3')

    expect(entries[1].notes).toBe('B'.repeat(500))

    expect(entries[2].notes).toBeUndefined()
  })

  it('maps FitNotes/Strong Comment or Notes column to entry.notes', () => {
    const csv = [
      'Date,Exercise,Weight,Reps,Comment',
      '2026-09-02,Bench Press,80,5,"Right shoulder tight"',
    ].join('\n')

    const res = parseWorkoutCSV(csv, builtIns, { unit: 'kg' })
    expect(res.workouts[0].entries[0].notes).toBe('Right shoulder tight')
  })
})

describe('date-only Apple Health weigh-in and CSV workout alignment', () => {
  it('an imported Apple Health weigh-in and a CSV workout dated the same day produce timestamps on the same local day and have matching dates', () => {
    const ahCsv = [
      'Date,Weight',
      '2026-03-10,75.5',
    ].join('\n')
    const workoutCsv = [
      'Date,Exercise,Weight,Reps',
      '2026-03-10,Bench Press,100,5',
    ].join('\n')

    const parsedBw = parseBodyweight(ahCsv, { unit: 'kg' })
    const parsedWorkouts = parseWorkoutCSV(workoutCsv, builtIns, { unit: 'kg' })

    const weighIn = parsedBw.bodyweight[0]
    const workout = parsedWorkouts.workouts[0]

    const bwDate = new Date(weighIn.t)
    const workoutDate = new Date(workout.start)

    expect(weighIn.date).toBe(workout.date)
    expect(bwDate.getFullYear()).toBe(workoutDate.getFullYear())
    expect(bwDate.getMonth()).toBe(workoutDate.getMonth())
    expect(bwDate.getDate()).toBe(workoutDate.getDate())
    expect(weighIn.t).toBe(workout.start)
    expect(workout.start).toBe(new Date('2026-03-10T12:00:00').getTime())
  })

  it('timed CSV workouts compute timestamps from midnight without rolling over', () => {
    const workoutCsv = [
      'Date,Exercise,Weight,Reps',
      '2026-03-10 10:00,Bench Press,100,5',
    ].join('\n')
    const parsed = parseWorkoutCSV(workoutCsv, builtIns, { unit: 'kg' })
    const workout = parsed.workouts[0]
    const workoutDate = new Date(workout.start)
    expect(workoutDate.getFullYear()).toBe(2026)
    expect(workoutDate.getMonth()).toBe(2)
    expect(workoutDate.getDate()).toBe(10)
    expect(workoutDate.getHours()).toBe(10)
    expect(workoutDate.getMinutes()).toBe(0)
  })

  it('timed bodyweight CSV computes timestamp from midnight', () => {
    const ahCsv = [
      'Date,Weight',
      '2026-03-10 08:30,75.5',
    ].join('\n')
    const parsed = parseBodyweight(ahCsv, { unit: 'kg' })
    const weighIn = parsed.bodyweight[0]
    const weighInDate = new Date(weighIn.t)
    expect(weighInDate.getHours()).toBe(8)
    expect(weighInDate.getMinutes()).toBe(30)
  })
})



describe('lb weigh-in import converts like normalizeWeight', () => {
  it('imports a lb Apple Health weigh-in to the kg value normalizeWeight returns', () => {
    const xml = '<Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-01-05 08:00:00 +0000" value="176.4"/>'
    const res = parseBodyweight(xml, { unit: 'kg' })
    expect(res.bodyweight[0].weight).toBe(normalizeWeight(176.4, 'lb', 'kg'))
    expect(res.bodyweight[0].weight).toBe(80)
  })

  it('imports a lb workout CSV into kg through the same path', () => {
    const csv = 'Date,Exercise,Weight,Weight Unit,Reps\n2026-08-08,Bench Press,176.4,lb,5'
    const res = parseWorkoutCSV(csv, builtIns, { unit: 'kg' })
    const set = res.workouts[0].entries[0].sets[0]
    expect(set.weight).toBe(normalizeWeight(176.4, 'lb', 'kg'))
    expect(set.weight).toBe(80)
  })
})

describe('streamed Apple Health bodyweight parsing', () => {
  it('parses records split across chunks without needing the full XML document', () => {
    const parser = createAppleHealthBodyweightParser({ unit: 'kg' })
    parser.write('<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-01-05 08:00:')
    parser.write('00 +0000" value="176.4"/><Record type="HKQuantityTypeIdentifierBodyMass" unit="lb" startDate="2026-01-06 08:00:00 +0000" value="180"/></HealthData>')

    expect(parser.finish()).toMatchObject({
      kind: 'bodyweight',
      bodyweight: [
        { date: '2026-01-05', weight: 80 },
        { date: '2026-01-06', weight: 81.6 },
      ],
      from: '2026-01-05',
      to: '2026-01-06',
    })
  })
})

describe('a CSV whose first header cell starts with < is not Apple Health XML (#505)', () => {
  it('parses a workout CSV headed by <Exercise Name as workouts, set by set', () => {
    const csv = '<Exercise Name,Date,Weight kg,Reps,Sets\nBarbell Bench Press,2026-06-15,60,10,3\nBarbell Bench Press,2026-06-15,60,8,3\n'
    const parsed = parseWorkoutCSV(csv, builtIns, { unit: 'kg' })
    expect(parsed.kind).toBe('workouts')
    expect(parsed.workouts).toHaveLength(1)
    expect(parsed.workouts[0].entries[0].sets).toEqual([
      { weight: 60, r: 10, done: true },
      { weight: 60, r: 8, done: true },
    ])
    expect(parsed.bodyweight).toBeUndefined()
  })

  it('still parses a bodyweight CSV headed by <Date as weigh-ins', () => {
    const csv = '<Date,Weight\n2026-03-10,75.5\n'
    const parsed = parseBodyweight(csv, { unit: 'kg' })
    expect(parsed.kind).toBe('bodyweight')
    expect(parsed.bodyweight).toEqual([expect.objectContaining({ date: '2026-03-10', weight: 75.5 })])
  })

  it('still routes Apple Health XML to bodyweight', () => {
    const xml = '<?xml version="1.0" encoding="UTF-8"?><HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80"/></HealthData>'
    const parsed = parseBodyweight(xml, { unit: 'kg' })
    expect(parsed.kind).toBe('bodyweight')
    expect(parsed.bodyweight).toEqual([expect.objectContaining({ date: '2026-01-05', weight: 80 })])
  })
})

describe('CSV import rejects a calendar date that does not exist', () => {
  it('skips a row dated 31 February instead of filing it under March', () => {
    const csv = [
      'Date,Exercise,Weight,Reps',
      '2026-02-31,Bench Press,80,5',
      '2026-03-02,Bench Press,80,5',
    ].join('\n')
    const parsed = parseWorkoutCSV(csv, builtIns)
    const days = (parsed.workouts || []).map(w => w.date)
    expect(days).toEqual(['2026-03-02'])
    expect(parsed.skipped).toBe(1)
  })
})


describe('an import keeps what it counted after a reload', () => {
  const reloaded = (/** @type {string} */ text) => {
    const S = admit({ unit: 'kg', workouts: [], customEx: [], bodyweight: [] })
    const parsed = /** @type {import('./import-csv.ts').ParsedWorkoutsImport | import('./import-csv.ts').ParsedBodyweightImport} */ (parseImport(text, builtIns, { unit: 'kg' }))
    const { added } = mergeImport(S, parsed)
    return { added, S: admit(JSON.parse(JSON.stringify(S))) }
  }

  it('counts only the weigh-ins that stay', () => {
    const { added, S } = reloaded('Date,Weight\n2026-08-08,80\n2026-08-09,-80\n2026-08-10,0')
    expect(added).toBe(1)
    expect(S.bodyweight).toMatchObject([{ date: '2026-08-08', weight: 80 }])
  })

  it('holds no Set from a row with a negative weight and reps', () => {
    const { added, S } = reloaded('Date,Exercise,Weight,Reps\n2026-08-08,Bench Press,80,5\n2026-08-09,Bench Press,-60,-5')
    expect(added).toBe(1)
    expect(S.workouts).toMatchObject([{ date: '2026-08-08', entries: [{ sets: [{ weight: 80, r: 5 }] }] }])
  })
})

describe('CSV import effort ratings', () => {
  const imported = (column, value) => parseWorkoutCSV(
    `Date,Exercise,Weight,Reps,${column}\n2026-08-08,Bench Press,80,5,${value}`, builtIns).workouts[0].entries[0].sets[0]

  it.each([5, 0.5])('keeps an RPE of %s, below what Sky lets the lifter enter', value => {
    expect(imported('RPE', value).rpe).toBe(value)
  })

  it.each([['RPE', 'rpe'], ['RIR', 'rir']])('caps %s at the top of its scale', (column, field) => {
    expect(imported(column, 12)[field]).toBe(10)
  })

  it('reads an RIR of 0 as a rating and an RPE of 0 as none', () => {
    expect(imported('RIR', 0).rir).toBe(0)
    expect(imported('RPE', 0)).not.toHaveProperty('rpe')
  })

  it.each([['RPE', -1], ['RPE', -0.5], ['RIR', -1], ['RPE', 'hard'], ['RIR', 'hard']])('stores no rating for %s %s', (column, value) => {
    const set = imported(column, value)
    expect(set).not.toHaveProperty('rpe')
    expect(set).not.toHaveProperty('rir')
  })
})

describe('importing the same file again after a kg/lb switch (ADR 0039)', () => {
  const FILES = {
    'names no unit': 'Date,Exercise,Weight,Reps\n2026-08-08,Bench Press,61.25,5\n2026-08-08,Made Up Lift,100,5',
    'is in kg': 'Date,Exercise,Weight (kg),Reps\n2026-08-08,Bench Press,61.25,5\n2026-08-08,Bench Press,60,5',
    'is in lb': 'Date,Exercise,Weight (lbs),Reps\n2026-08-08,Bench Press,100,5\n2026-08-08,Bench Press,33.07,5',
    'mixes kg and lb': 'Date,Exercise,Weight,Weight Unit,Reps\n2026-08-08,Bench Press,61.25,kg,5\n2026-08-08,Bench Press,100,lb,5',
  }
  const parseFor = (S, csv) => parseWorkoutCSV(csv, catalogueOf(S.customEx), { unit: S.unit })
  const importedThenSwitched = (csv, units) => {
    const S = admit({ unit: units[0] })
    mergeImport(S, parseFor(S, csv))
    for (const unit of units.slice(1)) switchUnit(S, unit)
    return admit(JSON.parse(JSON.stringify(S)))
  }

  describe.each(Object.entries(FILES))('a file that %s', (_, csv) => {
    it.each([[['kg', 'lb']], [['lb', 'kg']], [['kg', 'lb', 'kg']], [['lb', 'kg', 'lb']]])('adds nothing after %j', units => {
      const S = importedThenSwitched(csv, units)
      expect(S.workouts).toHaveLength(1)
      const parsed = parseFor(S, csv)

      expect(importPreview(S, parsed)).toEqual({ added: 0, skipped: 1 })
      expect(mergeImport(S, parsed)).toEqual({ added: 0, skipped: 1 })
      expect(S.workouts).toHaveLength(1)
    })
  })

  it('still adds a Workout whose load really differs', () => {
    const S = importedThenSwitched(FILES['is in kg'], ['kg', 'lb'])
    expect(importPreview(S, parseFor(S, FILES['is in kg'].replace('60,5', '60.5,5')))).toEqual({ added: 1, skipped: 0 })
  })

  it('does not take 60 lb for 60 kg when the file names its unit', () => {
    const inKg = 'Date,Exercise,Weight (kg),Reps\n2026-08-08,Bench Press,60,5'
    const S = importedThenSwitched(inKg, ['kg', 'lb'])
    expect(importPreview(S, parseFor(S, inKg.replace('(kg)', '(lbs)')))).toEqual({ added: 1, skipped: 0 })
  })
})
