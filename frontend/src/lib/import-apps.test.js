import { describe, expect, it } from 'vitest'
import { mergeImport, parseImport, sameStartCount } from './import-csv.ts'
import { catalogueOf } from './catalogue.ts'
import { DEF } from './profile/index.ts'

const builtIns = catalogueOf([])
/** @returns {any} */
const read = lines => parseImport(lines.join('\n'), builtIns, { unit: 'kg' })
const setsOf = parsed => parsed.workouts.flatMap(w => w.entries.flatMap(e => e.sets))
const clock = ms => { const d = new Date(ms); return [d.getHours(), d.getMinutes()] }

const STRONG = 'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE'
const strongRow = (order, { weight = '0.0', reps = '0', seconds = '0.0', notes = '' } = {}) =>
  `2026-01-12 18:00:00,"Push",1h 5m,"Bench Press (Barbell)",${order},${weight},${reps},0,${seconds},"${notes}","",`

describe('a Strong file with commas', () => {
  it('leaves out rest timers without calling them skipped rows', () => {
    const parsed = read([STRONG, strongRow(1, { weight: '60.0', reps: '10.0' }), strongRow('Rest Timer', { seconds: '90.0' }), strongRow(2, { weight: '60.0', reps: '8.0' })])
    expect(parsed).toMatchObject({ source: 'Strong', sets: 2, skipped: 0, unreadable: 0 })
    expect(setsOf(parsed)).toEqual([{ weight: 60, r: 10, done: true }, { weight: 60, r: 8, done: true }])
  })

  it('never takes the length of the workout for the length of a set', () => {
    const parsed = read([STRONG, strongRow(1, { weight: '100.0' }), strongRow(2)])
    expect(setsOf(parsed)).toEqual([{ weight: 100, r: 0, done: true }])
    expect(parsed.skipped).toBe(1)
  })

  it('reads W as a warm-up, and D and F as Work sets', () => {
    const set = { weight: '60.0', reps: '5.0' }
    const parsed = read([STRONG, strongRow('W', set), strongRow('D', set), strongRow('F', set), strongRow(1, set)])
    expect(setsOf(parsed).map(s => s.phase)).toEqual(['warmup', undefined, undefined, undefined])
    expect(parsed.warmups).toBe(1)
  })

  it('counts a row type it does not know as skipped', () => {
    const parsed = read([STRONG, strongRow(1, { weight: '60.0', reps: '5.0' }), strongRow('Cool Down', { seconds: '300' })])
    expect(parsed).toMatchObject({ sets: 1, skipped: 1 })
  })

  it('reads every set of a long exercise', () => {
    const parsed = read([STRONG, ...Array.from({ length: 12 }, (_, i) => strongRow(i + 1, { weight: '60.0', reps: '5.0' }))])
    expect(parsed).toMatchObject({ sets: 12, skipped: 0 })
  })

  it('keeps a note with its own exercise and day, and out of the empty cells of a set', () => {
    const row = (day, exercise, order, note = '') => `2026-01-${day} 18:00:00,Push,1h,${exercise},${order},,5,,,${note},,`
    const parsed = read([STRONG, row(12, 'Push Up', 'Note', '8'), row(12, 'Push Up', 1), row(12, 'Pull Up', 1), row(13, 'Push Up', 1)])
    expect(parsed.workouts.map(w => w.entries.map(e => e.notes))).toEqual([['8', undefined], [undefined]])
    expect(setsOf(parsed)).toEqual(Array(3).fill({ weight: 0, r: 5, done: true }))
    expect(parsed.unreadable).toBe(0)
  })

  it('still reads a hold from its seconds', () => {
    expect(setsOf(read([STRONG, strongRow(1, { seconds: '45.0' })]))).toEqual([{ sec: 45, weight: 0, done: true }])
  })
})

describe('a Strong file with semicolons', () => {
  const ANDROID = 'Workout #;Date;Workout Name;Duration (sec);Exercise Name;Set Order;Weight (kg);Reps;RPE;Distance (meters);Seconds;Notes;Workout Notes'

  it('reads its sets, its notes and its distances in metres', () => {
    const parsed = read([ANDROID,
      '"1";"2026-01-12 18:00:00";"Push";"3900";"Bench Press (Barbell)";"Note";"";"";"";"";"";"Elbows in";""',
      '"1";"2026-01-12 18:00:00";"Push";"3900";"Bench Press (Barbell)";"1";"62.5";"10";"8";"";"";"";""',
      '"1";"2026-01-12 18:00:00";"Push";"3900";"Bench Press (Barbell)";"Rest Timer";"";"";"";"";"90.0";"";""',
      '"1";"2026-01-12 18:00:00";"Push";"3900";"Treadmill";"1";"";"";"";"5000";"1800";"";""'])
    expect(parsed).toMatchObject({ source: 'Strong', sets: 2, skipped: 0, fileUnit: 'kg' })
    expect(parsed.workouts[0].entries[0].notes).toBe('Elbows in')
    expect(setsOf(parsed)).toEqual([{ weight: 62.5, r: 10, done: true, rpe: 8 }, { min: 30, speed: 10, done: true }])
  })

  it('reads a comma in a number as a decimal comma', () => {
    const parsed = read(['Date;Workout Name;Exercise Name;Set Order;Weight;Weight Unit;Reps;RPE;Distance;Distance Unit;Seconds;Notes;Workout Notes;Workout Duration',
      '2026-01-12 18:00:00;"Push";"Lateral Raise (Dumbbell)";1;1,125;kg;12;;0;;0;"";"";1h 5m',
      '2026-01-12 18:00:00;"Push";"Lateral Raise (Dumbbell)";2;12,5;kg;0;;0;;0;"8,5; easy";"";1h 5m'])
    expect(setsOf(parsed)).toEqual([{ weight: 1.125, r: 12, done: true }, { weight: 12.5, r: 0, done: true }])
    expect(parsed.workouts[0].entries[0].notes).toBe('8,5; easy')
  })

  it('does not split a comma file on a semicolon inside a header or a name', () => {
    const parsed = read(['Date,Exercise,"Notes; mine",Weight,Reps', '2026-01-12,"Zorb; wide",x,60,5'])
    expect(parsed.customEx.map(c => c.name)).toEqual(['zorb; wide'])
  })
})

describe('a FitNotes file', () => {
  it('reads the weights under the older Weight (kgs) heading', () => {
    const parsed = read(['Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
      '2026-01-12,Flat Barbell Bench Press,Chest,60.0,10,,,,felt good',
      '2026-01-12,Rowing Machine,Cardio,,,2000.0,m,0:08:00,'])
    expect(parsed).toMatchObject({ source: 'FitNotes', sets: 2, fileUnit: 'kg' })
    expect(setsOf(parsed)).toEqual([{ weight: 60, r: 10, done: true }, { min: 8, speed: 15, done: true }])
    expect(parsed.workouts[0].entries[0].notes).toBe('felt good')
  })

  it('reads whichever weight column the iOS app filled in', () => {
    const parsed = read(['Date,Exercise,Category,Weight (kg),Weight (lbs),Reps,Distance,Distance Unit,Time,Notes,Kind',
      '2026-01-12,Bench Press,Chest,60,,10,,,,,wr', '2026-01-12,Bench Press,Chest,,100,10,,,,,wr'])
    expect(parsed).toMatchObject({ source: 'FitNotes (iOS)', mixedUnits: true })
    expect(setsOf(parsed).map(s => s.weight)).toEqual([60, 45.4])
  })

  it('does not claim a file with columns FitNotes never writes, and still reads them', () => {
    const parsed = read(['Date,Exercise,Category,Weight,Reps,RPE', '2026-01-12,Bench Press,Chest,60,10,8'])
    expect(parsed.source).toBeNull()
    expect(setsOf(parsed)).toEqual([{ weight: 60, r: 10, done: true, rpe: 8 }])
  })
})

describe('an inch mark in a name', () => {
  const names = parsed => parsed.customEx.map(c => c.name)

  it.each([['Zorb 12" Bar', 'zorb 12" bar'], ['"Zorb 12"" Bar"', 'zorb 12" bar'], [' "Zorb, wide"', 'zorb, wide']])('reads %s and every row after it', (written, name) => {
    const parsed = read(['Date,Exercise,Category,Weight (kgs),Reps,Distance,Distance Unit,Time,Comment',
      `2026-01-12,${written},Chest,60,10,,,,`, '2026-01-12,Squat,Legs,100,5,,,,', '2026-01-13,Squat,Legs,100,5,,,,'])
    expect(parsed).toMatchObject({ source: 'FitNotes', sets: 3, skipped: 0 })
    expect(names(parsed)).toEqual([name])
  })
})

describe('a Hevy file', () => {
  it('reads a hold as time, and skips and counts a date in another language', () => {
    const parsed = read(['title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg,reps,distance_km,duration_seconds,rpe',
      'Core,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Front Plank,,,0,normal,,,,60,',
      'Core,"3 févr. 2026, 18:00","3 févr. 2026, 19:05",,Front Plank,,,0,normal,,,,60,'])
    expect(setsOf(parsed)).toEqual([{ sec: 60, weight: 0, done: true }])
    expect(parsed.skipped).toBe(1)
  })

  it('reads pounds and miles', () => {
    const parsed = read(['title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_lbs,reps,distance_miles,duration_seconds,rpe',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Bench Press (Barbell),,,0,warmup,100,10,,,',
      'Push,"12 Jan 2026, 18:00","12 Jan 2026, 19:05",,Treadmill,,,0,normal,,,1,600,'])
    expect(parsed).toMatchObject({ source: 'Hevy', warmups: 1, fileUnit: 'lb' })
    expect(setsOf(parsed)).toEqual([{ weight: 45.4, r: 10, done: true, phase: 'warmup' }, { min: 10, speed: 9.7, done: true }])
    expect(clock(parsed.workouts[0].end)).toEqual([19, 5])
  })
})

describe('a file from an app Sky does not know', () => {
  it.each([
    [{ 'Workout Date': '2026-01-13', Exercise: 'Zorb', Reps: 5 }, { date: '2026-01-13' }],
    [{ Title: 'Legs' }, { name: 'Legs' }],
    [{ Category: 'Chest', RPE: 8 }, { bodyPart: 'chest' }],
    [{ 'Body Part': 'Chest' }, { bodyPart: 'chest' }],
    [{ 'Muscle Group': 'Chest' }, { bodyPart: 'chest' }],
    [{ 'Weight (lb)': 100 }, { set: { weight: 45.4 } }],
    [{ Date: '2026-01-12', Exercise: 'Zorb', Repetitions: 7 }, { set: { r: 7 } }],
    [{ 'RPE Rating': 8 }, { set: { rpe: 8 } }],
    [{ 'Reps in Reserve': 2 }, { set: { rir: 2 } }],
    [{ Reps: '', 'Duration (seconds)': 45 }, { set: { sec: 45 } }],
    [{ Reps: '', Duration: '0:00:45' }, { set: { sec: 45 } }],
    [{ Reps: '', Seconds: 1800, 'Distance (m)': 5000 }, { set: { min: 30, speed: 10 } }],
    [{ Reps: '', Seconds: 600, 'Distance (mi)': 1 }, { set: { min: 10, speed: 9.7 } }],
    [{ 'Exercise Notes': 'Elbows in' }, { notes: 'Elbows in' }],
    [{ 'Exercise Note': 'Elbows in' }, { notes: 'Elbows in' }],
    [{ Comments: 'Elbows in' }, { notes: 'Elbows in' }],
    [{ Note: 'Elbows in' }, { notes: 'Elbows in' }],
  ])('reads %j', (columns, expected) => {
    const row = 'Exercise' in columns ? columns : { Date: '2026-01-12', Exercise: 'Zorb', Reps: 5, ...columns }
    const parsed = read([Object.keys(row).join(','), Object.values(row).join(',')])
    const [{ date, name, entries: [{ notes, sets: [set] }] }] = parsed.workouts
    expect({ date, name, notes, set, bodyPart: parsed.customEx[0].bodyPart }).toMatchObject(expected)
  })
})

describe('dates with AM and PM, short years and dashes', () => {
  const at = (...dates) => read(['Date,Exercise,Weight (kg),Reps', ...dates.map(d => `"${d}",Bench Press,60,5`)])

  it.each([
    ['06/15/2026 5:30 PM', [17, 30]], ['06/15/2026 5:30 AM', [5, 30]], ['06/15/2026 12:05 am', [0, 5]],
    ['06/15/2026 12:05 PM', [12, 5]], ['Jun 15, 2026, 5:30 PM', [17, 30]], ['15 Jun 2026, 5:30 p.m.', [17, 30]],
    ['15 Jun 2026, 5:30 PM', [17, 30]], ['06-15-2026 5:30 PM', [17, 30]],
    ['2026-06-15 5:30:10 PM', [17, 30]], ['15/06/26 5:30:10 PM', [17, 30]], ['06/15/2026 17:30', [17, 30]],
  ])('reads the time in %s', (text, time) => {
    const { start } = at(text).workouts[0]
    expect(clock(start)).toEqual(time)
    expect(new Date(start).getDate()).toBe(15)
  })

  it('reads the name of every month', () => {
    const names = ['Jan', 'February', 'Mar', 'April', 'May', 'June', 'Jul', 'August', 'Sept', 'Oct', 'November', 'Dec']
    expect(at(...names.map(name => `15 ${name} 2026`)).workouts.map(w => w.date))
      .toEqual(names.map((_, i) => `2026-${String(i + 1).padStart(2, '0')}-15`))
  })

  it('keeps a morning and an evening session apart', () => {
    expect(at('06/15/2026 5:30 AM', '06/15/2026 5:30 PM').workouts).toHaveLength(2)
  })

  it.each(['06/15/26', '06-15-2026', '6.15.26', '06/15/26 5:30 PM'])('reads %s and lets it settle the order of the file', text => {
    expect(at(text, '06/05/2026').workouts.map(w => w.date)).toEqual(['2026-06-05', '2026-06-15'])
  })

  it('leaves out a year of any other length', () => {
    expect(at('06/15/2026', '06/15/202', '06/15/20261')).toMatchObject({ sets: 1, skipped: 2 })
  })
})

describe('a weigh-in file with nothing readable in it', () => {
  it('says so, and not that its columns are unknown', () => {
    expect(read(['Date,Weight', '2026-01-12,x'])).toEqual({ error: 'unreadable' })
    expect(read(['<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-01-05 08:00:00 +0000" value="80,5"/></HealthData>'])).toEqual({ error: 'unreadable' })
    expect(read(['Day,Mass', '2026-01-12,80'])).toEqual({ error: 'unrecognised' })
  })
})

describe('a file that names no unit', () => {
  const lines = ['Date,Exercise,Weight,Reps', '2026-01-12,Bench Press,100,5']

  it('can be read again in the unit the lifter names', () => {
    const parsed = read(lines)
    expect(setsOf(parsed)[0].weight).toBe(100)
    expect(parsed.readIn('lb')).toMatchObject({ fileUnit: 'lb', converted: true })
    expect(setsOf(parsed.readIn('lb'))[0].weight).toBe(45.4)
    expect(read(['Date,Weight', '2026-01-12,180']).readIn('lb').bodyweight[0].weight).toBe(81.6)
  })

  it('can still be read again when one of its sets has no weight', () => {
    const parsed = read([...lines, '2026-01-12,Push Up,,10'])
    expect(setsOf(parsed.readIn('lb')).map(set => set.weight)).toEqual([45.4, 0])
  })

  it('offers no choice when a unit is stated or nothing was weighed', () => {
    expect(read(['Date,Exercise,Weight (kg),Reps', '2026-01-12,Bench Press,100,5']).readIn).toBeUndefined()
    expect(read(['Date,Exercise,Reps', '2026-01-12,Push Up,10']).readIn).toBeUndefined()
    expect(read(['Date,Weight (kg)', '2026-01-12,80']).readIn).toBeUndefined()
  })
})

describe('a Workout that differs from one already logged at the same start', () => {
  it('is counted, and neither one is changed', () => {
    const profile = { ...structuredClone(DEF), workouts: [], customEx: [] }
    const file = reps => read([STRONG, strongRow(1, { weight: '60.0', reps })])
    mergeImport(profile, file('10'))
    expect(sameStartCount(profile, file('10'))).toBe(0)
    expect(sameStartCount(profile, file('8'))).toBe(1)
    mergeImport(profile, file('8'))
    expect(setsOf(profile).map(s => s.r).toSorted((a, b) => a - b)).toEqual([8, 10])
  })
})
