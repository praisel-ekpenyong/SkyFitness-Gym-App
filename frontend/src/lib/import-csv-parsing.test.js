import { describe, expect, it } from 'vitest'
import { parseImport, importPreview, mergeImport, createAppleHealthBodyweightParser } from './import-csv.ts'
import { catalogueOf, catalogueOfProfile } from './catalogue.ts'
import { actProfile } from './profile-commands.ts'
import { DEF } from './profile/index.ts'

const builtIns = catalogueOf([])
const parse = (lines, opts) => parseImport(lines.join('\n'), builtIns, opts)
const answer = (reading, order) => {
  if (reading.kind !== 'dateOrder') throw new Error('no question was asked')
  return reading.readAs(order)
}
const dayFirst = reading => (reading.kind === 'dateOrder' ? answer(reading, 'day first') : reading)
const first = parsed => parsed.workouts[0]
const hm = ms => { const d = new Date(ms); return [d.getHours(), d.getMinutes(), d.getSeconds()] }

const sourceOf = header => parseImport([header.join(','), header.map(h => (/date/i.test(h) ? '2026-08-08' : /exercise/i.test(h) && !/index|order/i.test(h) ? 'Bench Press' : '1')).join(',')].join('\n'), builtIns).source
const entryIds = text => parseImport(text, builtIns).workouts.flatMap(w => w.entries.map(e => e.id))
const customNames = text => parseImport(text, builtIns).customEx.map(c => c.name)

describe('reading the file as CSV', () => {
  const head = 'Date,Exercise,Weight,Reps'

  it('drops a byte-order mark at the start of the file only', () => {
    expect(entryIds(`\uFEFF${head}\n2026-08-08,Bench Press,80,5`)).toEqual(['0025'])
    expect(customNames(`${head}\n2026-08-08,Zorb\uFEFFPress,80,5`)).toEqual(['zorb\uFEFFpress'])
  })

  it('reads quoted fields with commas, newlines and doubled quotes', () => {
    expect(customNames(`${head}\n2026-08-08,"Zorb, Close Grip",80,5\n2026-08-08,"say ""hi""",80,5\n2026-08-08,"two\nlines",80,5`).toSorted())
      .toEqual(['say "hi"', 'two\nlines', 'zorb, close grip'])
    expect(customNames(`${head}\n2026-08-08,"Zorb","80",5\n2026-08-08,"Zorb B",80,5`).toSorted()).toEqual(['zorb', 'zorb b'])
    expect(customNames(`${head}\n2026-08-08,"x""",80,5`)).toEqual(['x"'])
    expect(customNames(`${head}\n2026-08-08,"a""",80,5\n`)).toEqual(['a"'])
  })

  it('splits rows on LF, CRLF and a lone CR alike', () => {
    for (const eol of ['\n', '\r\n', '\r']) {
      const parsed = parseImport([head, '2026-08-08,Bench Press,80,5', '2026-08-09,Squat,100,5'].join(eol), builtIns)
      expect(parsed.workouts.map(w => [w.date, w.entries[0].id, w.entries[0].sets[0].weight])).toEqual([
        ['2026-08-08', '0025', 80], ['2026-08-09', '0043', 100],
      ])
    }
  })

  it('keeps a line break inside quotes as it was written', () => {
    expect(customNames(`${head}\r\n2026-08-08,"a\r\nb",80,5`)).toEqual(['a\r\nb'])
  })

  it('skips rows with no content and keeps a final row without a line break', () => {
    const parsed = parseImport(`${head}\n\n,,,\n,\n2026-08-08,Bench Press,80,5`, builtIns)
    expect(parsed).toMatchObject({ sets: 1, skipped: 0 })
    expect(parseImport(`${head}\n2026-08-08,Bench Press,80,5\n`, builtIns)).toMatchObject({ sets: 1, skipped: 0 })
    expect(parseImport(`${head}\n2026-08-08,Bench Press,80,5\n,\n`, builtIns)).toMatchObject({ sets: 1, skipped: 0 })
    expect(parseImport(`${head}\n2026-08-08,Bench Press,80,5\n,x`, builtIns).skipped).toBe(1)
    expect(parseImport(`${head}\n,`, builtIns)).toEqual({ error: 'empty' })
  })
})

describe('naming the app that wrote the file', () => {
  it('names the app that wrote the header', () => {
    expect(sourceOf(['title', 'start_time', 'exercise_title', 'set_index', 'weight_kg', 'reps'])).toBe('Hevy')
    expect(sourceOf(['Date', 'Workout Name', 'Exercise Name', 'Set Order'])).toBe('Strong')
    expect(sourceOf(['Date', 'Exercise', 'Category', 'Weight (kg)', 'Kind'])).toBe('FitNotes (iOS)')
    expect(sourceOf(['Date', 'Exercise', 'Category', 'Weight', 'Weight Unit'])).toBe('FitNotes')
    expect(sourceOf(['Date', 'Exercise', 'Category', 'Reps'])).toBe('FitNotes')
  })

  it('needs both columns of a pair before it names an app', () => {
    expect(sourceOf(['Date', 'exercise_title'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise', 'set_index'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise Name'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise', 'Set Order'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise Name', 'Kind'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise Name', 'Weight Unit'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise Name', 'Category'])).toBeNull()
    expect(sourceOf(['Date', 'Exercise'])).toBeNull()
  })

  it('reports the source on the parsed import', () => {
    const parsed = parse(['Date,Exercise,Category,Weight,Reps', '2026-08-08,Bench Press,Chest,80,5'])
    expect(parsed.source).toBe('FitNotes')
    expect(parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,5']).source).toBeNull()
  })
})

describe('header reading', () => {
  it('finds columns however the app punctuates and pads their names', () => {
    const parsed = parse(['Date,Exercise ,Weight (kg),(Reps)', '2026-08-08,Bench Press,80,5'])
    expect(first(parsed).entries[0].sets).toEqual([{ weight: 80, r: 5, done: true }])
  })

  it('uses the first column when two headers mean the same thing', () => {
    const parsed = parse(['Date,Exercise,Weight,Weight,Reps,Reps', '2026-08-08,Bench Press,80,999,5,999'])
    expect(first(parsed).entries[0].sets).toEqual([{ weight: 80, r: 5, done: true }])
    const alias = parse(['Date,Exercise,Exercise Name,Weight,Reps', '2026-08-08,Bench Press,Squat,80,5'])
    expect(first(alias).entries[0].id).toBe('0025')
  })

  it('asks for a date and an exercise column, or says the file is empty', () => {
    expect(parseImport('Date,Exercise,Weight,Reps', builtIns)).toEqual({ error: 'empty' })
    expect(parseImport('Day,Lift,Weight\n2026-08-08,Bench,80', builtIns)).toEqual({ error: 'unrecognised' })
    expect(parseImport('Date,Weight\n2026-08-08,80', builtIns).error).toBeUndefined()
    expect(parseImport('Exercise,Weight\nBench Press,80', builtIns)).toEqual({ error: 'unrecognised' })
  })

  it('takes the day from a start time column when there is no date column', () => {
    const parsed = parse(['Start Time,Exercise,Weight,Reps', '2026-08-08 09:30,Bench Press,80,5'])
    expect(first(parsed).date).toBe('2026-08-08')
    expect(hm(first(parsed).start)).toEqual([9, 30, 0])
  })
})

describe('matching exercise names to the catalogue', () => {
  const idOf = name => {
    const parsed = parse(['Date,Exercise,Weight,Reps', `2026-08-08,${name},50,5`])
    return parsed.customEx.some(c => c.id === first(parsed).entries[0].id) ? null : first(parsed).entries[0].id
  }

  const nameOf = name => builtIns.get(idOf(name))?.name

  it('ignores case, punctuation, filler words and word order', () => {
    expect(idOf('BENCH PRESS')).toBe('0025')
    expect(idOf('Squat (Barbell)')).toBe('0043')
    expect(idOf('Squat [Barbell]')).toBe('0043')
    expect(idOf('Press Bench')).toBe('0025')
    expect(idOf('The Bench Press')).toBe('0025')
    expect(idOf('bench press with')).toBe('0025')
    expect(idOf('  Bench   Press  ')).toBe('0025')
    expect(idOf('Close-Grip Bench Press')).toBe('0030')
  })

  it('reads the usual abbreviations and plurals', () => {
    expect(idOf('DB Curl')).toBe('0294')
    expect(idOf('Pull Ups')).toBe('0652')
  })

  it('matches a shorter name to the one exercise that extends it by up to two words', () => {
    expect(idOf('3 4 sit')).toBe('0001')
    expect(idOf('3 4')).toBe('0001')
    expect(idOf('arms overhead full sit')).toBe('3204')
  })

  it('takes the closest name even when longer ones also fit', () => {
    expect(nameOf('lateral pulldown')).toBe('alternate lateral pulldown')
    expect(nameOf('band biceps curl')).toBe('band alternating biceps curl')
  })

  it('does not guess when the name is three words short, ties, or is empty', () => {
    expect(idOf('arms overhead full')).toBeNull()
    expect(idOf('barbell decline wide grip')).toBeNull()
    expect(idOf('Weird Move')).toBeNull()
  })

  it('prefers the lifter\'s own Custom exercise of the same name', () => {
    const mine = { id: 'cx1', name: 'Bench   Press', bodyPart: 'chest', eq: 'custom', custom: true }
    const parsed = parseImport('Date,Exercise,Weight,Reps\n2026-08-08,bench press,80,5', catalogueOf([mine]))
    expect(first(parsed).entries[0].id).toBe('cx1')
    expect(parsed.created).toBe(0)
  })

  it('does not treat a built-in exercise as the lifter\'s own', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,5'])
    expect(first(parsed).entries[0].id).toBe('0025')
  })
})

describe('rows with numbers no set can have', () => {
  it.each([
    ['a negative weight', '-60,5,,'],
    ['negative reps', '60,-5,,'],
    ['negative weight and reps', '-60,-5,,'],
    ['only a negative distance', '0,0,-5,'],
    ['only a negative time', '0,0,,-30'],
    ['a distance with a negative time', ',,5,-30'],
    ['negative reps that round to zero', '60,-0.5,,'],
  ])('skips and counts a row with %s', (_, cells) => {
    const parsed = parse(['Date,Exercise,Weight,Reps,Distance,Time', '2026-08-08,Bench Press,80,5,,', `2026-08-08,Zorb Press,${cells}`])
    expect(parsed).toMatchObject({ sets: 1, skipped: 1, created: 0 })
    expect(first(parsed).entries).toMatchObject([{ id: '0025', sets: [{ weight: 80, r: 5 }] }])
  })
})

describe('creating Custom exercises for names it cannot match', () => {
  it('creates one lowercase Custom exercise per name and counts the rest as matched', () => {
    const parsed = parse([
      'Date,Exercise,Category,Weight,Reps',
      '2026-08-08,Zorb Press,Chest,40,8',
      '2026-08-08,ZORB  press,Chest,40,8',
      '2026-08-08,Bench Press,Chest,80,5',
      '2026-08-08,Alpha Move,Biceps,10,8',
    ])
    expect(parsed.created).toBe(2)
    expect(parsed.customEx.map(c => c.name).toSorted()).toEqual(['alpha move', 'zorb press'])
    expect(parsed.unmatchedNames).toEqual(['Alpha Move', 'Zorb Press'])
    expect(parsed.matched).toBe(1)
    expect(parsed.matchedSets).toBe(1)
    expect(parsed.sets).toBe(4)
    expect(first(parsed).entries.find(e => e.id === parsed.customEx.find(c => c.name === 'zorb press').id).sets).toHaveLength(2)
  })

  it('files the new exercise under its category, or cardio, or upper legs', () => {
    const parsed = parse([
      'Date,Exercise,Category,Weight,Reps,Distance,Time',
      '2026-08-08,Zorb A,Chest,40,8,,',
      '2026-08-08,Zorb B,,,,5,',
      '2026-08-08,Zorb C,,,,,0:20:00',
      '2026-08-08,Zorb D,,40,8,,',
      '2026-08-08,Zorb E,,,8,,0:20:00',
    ])
    const part = n => parsed.customEx.find(c => c.name === n).bodyPart
    expect(part('zorb a')).toBe('chest')
    expect(part('zorb b')).toBe('cardio')
    expect(part('zorb c')).toBe('upper legs')
    expect(part('zorb d')).toBe('upper legs')
    expect(part('zorb e')).toBe('upper legs')
  })
})

describe('dates and start times', () => {
  const dayOf = value => {
    const parsed = dayFirst(parse(['Date,Exercise,Weight,Reps', `"${value}",Bench Press,80,5`]))
    return !first(parsed) ? null : [first(parsed).date, ...hm(first(parsed).start)]
  }

  it('reads ISO dates with an optional time', () => {
    expect(dayOf('2026-08-08')).toEqual(['2026-08-08', 12, 0, 0])
    expect(dayOf('2026-8-8 7:05')).toEqual(['2026-08-08', 7, 5, 0])
    expect(dayOf('2026-08-08T09:30:15')).toEqual(['2026-08-08', 9, 30, 15])
    expect(dayOf('2026-08-08 09:30:15 +0100')).toEqual(['2026-08-08', 9, 30, 15])
  })

  it('reads day-month-year and month-day-year spelled dates', () => {
    expect(dayOf('8 Aug 2026 09:30')).toEqual(['2026-08-08', 9, 30, 0])
    expect(dayOf('8 August 2026, 17:45:10')).toEqual(['2026-08-08', 17, 45, 10])
    expect(dayOf('Aug 8, 2026 9:30')).toEqual(['2026-08-08', 9, 30, 0])
    expect(dayOf('August 8 2026')[0]).toBe('2026-08-08')
    expect(dayOf('AUG 8, 2026')[0]).toBe('2026-08-08')
    expect(dayOf('8 AUG 2026')[0]).toBe('2026-08-08')
  })

  it('reads a numeric date by whichever part can only be the day', () => {
    expect(dayOf('13/08/2026')[0]).toBe('2026-08-13')
    expect(dayOf('08/13/2026')[0]).toBe('2026-08-13')
    expect(dayOf('12/12/2026')[0]).toBe('2026-12-12')
  })

  it('reads dotted dates and times once the lifter answers day first', () => {
    expect(dayOf('08.09.2026 17:45')).toEqual(['2026-09-08', 17, 45, 0])
    expect(dayOf('8/9/2026, 6:05:07')).toEqual(['2026-09-08', 6, 5, 7])
  })

  describe('in one file', () => {
    const lifts = (...dates) => parse(['Date,Exercise,Weight,Reps', ...dates.map(date => `${date},Bench Press,80,5`)])
    const weighIns = (...dates) => parse(['Date,Weight', ...dates.map(date => `${date},80`)])
    const daysOf = reading => ({ days: (reading.workouts ?? reading.bodyweight).map(row => row.date), skipped: reading.skipped })

    describe.each([['Workouts', lifts], ['weigh-ins', weighIns]])('of %s', (_, read) => {
      it('are all read in the order one date settles, wherever it stands', () => {
        const june = { days: ['2026-06-05', '2026-06-15'], skipped: 0 }
        expect(daysOf(read('06/15/2026', '06/05/2026'))).toEqual(june)
        expect(daysOf(read('06/05/2026', '06/15/2026'))).toEqual(june)
        expect(daysOf(read('05.06.2026', '15.06.2026'))).toEqual(june)
      })

      it('are not read until the lifter says which order, when none settles it', () => {
        const question = read('06/05/2026', '07/08/2026')
        expect(question).toMatchObject({
          kind: 'dateOrder', mixed: false,
          example: { text: '06/05/2026', dayFirst: '2026-05-06', monthFirst: '2026-06-05' },
        })
        expect(daysOf(answer(question, 'day first'))).toEqual({ days: ['2026-05-06', '2026-08-07'], skipped: 0 })
        expect(daysOf(answer(question, 'month first'))).toEqual({ days: ['2026-06-05', '2026-07-08'], skipped: 0 })
      })

      it('need an answer when they contradict each other, and the rows that do not fit are skipped', () => {
        const question = read('06/15/2026', '15/07/2026', '06/05/2026')
        expect(question).toMatchObject({ kind: 'dateOrder', mixed: true, example: { text: '06/05/2026' } })
        expect(daysOf(answer(question, 'month first'))).toEqual({ days: ['2026-06-05', '2026-06-15'], skipped: 1 })
        expect(daysOf(answer(question, 'day first'))).toEqual({ days: ['2026-05-06', '2026-07-15'], skipped: 1 })
        expect(read('06/15/2026', '15/07/2026')).toMatchObject({ kind: 'dateOrder', mixed: true, example: null })
      })

      it('raise no question when both orders give the same day, or the date does not exist', () => {
        expect(daysOf(read('05/05/2026', '2026-06-01'))).toEqual({ days: ['2026-05-05', '2026-06-01'], skipped: 0 })
        expect(daysOf(read('31/04/2026', '2026-06-01'))).toEqual({ days: ['2026-06-01'], skipped: 1 })
      })
    })

    const spans = reading => reading.workouts.map(row => [row.date, new Date(row.start).getHours(), new Date(row.end).getHours()])

    it('take their order from a start time, and keep each end time', () => {
      const parsed = parse(['Start Time,End Time,Exercise,Weight,Reps', '"06/05/2026, 09:00","06/05/2026, 10:00",Bench Press,80,5', '"06/15/2026, 09:00","06/15/2026, 10:00",Bench Press,80,5'])
      expect(spans(parsed)).toEqual([['2026-06-05', 9, 10], ['2026-06-15', 9, 10]])
    })

    it('stay in order beside a separate column of start times', () => {
      const parsed = parse(['Date,Start Time,Exercise,Weight,Reps', '06/05/2026,09:00,Bench Press,80,5', '06/15/2026,09:00,Bench Press,80,5'])
      expect(spans(parsed)).toEqual([['2026-06-05', 9, 9], ['2026-06-15', 9, 9]])
    })

    it('raise no question over an end date, which only gives a time', () => {
      const parsed = parse(['Start Time,End Time,Exercise,Weight,Reps', '2026-06-15 09:00,06/05/2026 10:00,Bench Press,80,5', '2026-06-16 09:00,06/16/2026 10:00,Bench Press,80,5'])
      expect(spans(parsed)).toEqual([['2026-06-15', 9, 10], ['2026-06-16', 9, 10]])
    })

    it.each([
      ['a lift with no numbers', '2026-06-05', 'Date,Exercise,Weight,Reps', '06/05/2026,Bench Press,80,5', '06/15/2026,Bench Press,,'],
      ['a weigh-in with no weight', '2026-06-05', 'Date,Weight', '06/05/2026,80', '06/15/2026,'],
      ['an end after midnight', '2026-06-12', 'Start Time,End Time,Exercise,Weight,Reps', '06/12/2026 23:30,06/13/2026 00:30,Bench Press,80,5'],
    ])('are settled by %s when the imported rows leave the order open', (_, day, ...lines) => {
      expect(daysOf(parse(lines)).days).toEqual([day])
    })

    it('raise no question when a start date does not change the day', () => {
      expect(daysOf(parse(['Date,Start Time,Exercise,Weight,Reps', '2026-06-15,06/05/2026,Bench Press,80,5'])).days).toEqual(['2026-06-15'])
      const contradictory = parse(['Date,Start Time,Exercise,Weight,Reps', '2026-06-15,15/06/2026 09:00,Bench Press,80,5', '2026-06-16,06/16/2026 09:00,Bench Press,80,5'])
      expect(daysOf(contradictory).days).toEqual(['2026-06-15', '2026-06-16'])
    })

    it('are settled by imported rows before any other', () => {
      const parsed = parse(['Date,Exercise,Weight,Reps', '06/15/2026,Bench Press,80,5', '15/06/2026,,,'])
      expect(daysOf(parsed)).toEqual({ days: ['2026-06-15'], skipped: 1 })
      expect(parse(['Date,Weight', '06/05/2026,x'])).toEqual({ error: 'unreadable' })
    })

    it.each([
      ['no exercise name', '15/06/2026,Push,,1,80,5'],
      ['a set order Sky does not know', '15/06/2026,Push,Bench Press,?,80,5'],
    ])('are never contradicted by a skipped row with %s', (_, skipped) => {
      const parsed = parse(['Date,Workout Name,Exercise Name,Set Order,Weight,Reps', '06/15/2026,Push,Bench Press,1,80,5', skipped])
      expect(daysOf(parsed)).toEqual({ days: ['2026-06-15'], skipped: 1 })
    })

    it('keep the profile unit after the answer', () => {
      const question = parse(['Date,Exercise,Weight (kg),Reps', '06/05/2026,Bench Press,100,5'], { unit: 'lb' })
      expect(first(answer(question, 'month first')).entries[0].sets[0].weight).toBe(220.5)
    })
  })

  it('refuses dates that do not exist or are not dates', () => {
    expect(dayOf('2026-02-31')).toBeNull()
    expect(dayOf('31 Feb 2026')).toBeNull()
    expect(dayOf('Foo 8, 2026')).toBeNull()
    expect(dayOf('8 Foo 2026')).toBeNull()
    expect(dayOf('2026-13-01')).toBeNull()
    expect(dayOf('31/04/2026')).toBeNull()
    expect(dayOf('yesterday')).toBeNull()
  })

  it('counts rows with no usable date or no exercise name as skipped', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps',
      '2026-08-08,Bench Press,80,5',
      'nonsense,Bench Press,80,5',
      '2026-08-08,,80,5',
    ])
    expect(parsed.skipped).toBe(2)
    expect(parsed.sets).toBe(1)
  })

  it('keeps a row whose start time cannot be read, on its date', () => {
    const parsed = parse(['Date,Start Time,Exercise,Weight,Reps', '2026-08-08,evening,Bench Press,80,5'])
    expect(parsed).toMatchObject({ sets: 1, skipped: 0 })
    expect(first(parsed).date).toBe('2026-08-08')
  })

  it('prefers a start time that carries its own time over one joined to the date', () => {
    const parsed = parse([
      'Date,Start Time,Exercise,Weight,Reps',
      '2026-08-08,2026-08-08 18:15,Bench Press,80,5',
      '2026-08-09,07:40,Bench Press,80,5',
      '2026-08-10,,Bench Press,80,5',
    ])
    expect(parsed.workouts.map(w => [w.date, ...hm(w.start)])).toEqual([
      ['2026-08-08', 18, 15, 0], ['2026-08-09', 7, 40, 0], ['2026-08-10', 12, 0, 0],
    ])
  })

  it('ends a Workout at its end time and never before it starts', () => {
    const parsed = parse([
      'Date,Start Time,End Time,Exercise,Weight,Reps',
      '2026-08-08,09:00,2026-08-08 10:15,Bench Press,80,5',
      '2026-08-09,09:00,2026-08-09 08:00,Bench Press,80,5',
      '2026-08-10,09:00,,Bench Press,80,5',
      '2026-08-11,09:00,soon,Bench Press,80,5',
    ])
    const [a, b, c, d] = parsed.workouts
    expect(hm(a.end)).toEqual([10, 15, 0])
    expect(b.end).toBe(b.start)
    expect(c.end).toBe(c.start)
    expect(d.end).toBe(d.start)
    expect(a.end - a.start).toBe(75 * 60000)
  })

  it('gives the range of dates and sorts Workouts by date then start', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps',
      '2026-08-10 18:00,Bench Press,80,5',
      '2026-08-08 18:00,Bench Press,80,5',
      '2026-08-08 07:00,Bench Press,80,5',
      '2026-08-09,Bench Press,80,5',
    ])
    expect(parsed.workouts.map(w => [w.date, hm(w.start)[0]])).toEqual([
      ['2026-08-08', 7], ['2026-08-08', 18], ['2026-08-09', 12], ['2026-08-10', 18],
    ])
    expect(parsed.from).toBe('2026-08-08')
    expect(parsed.to).toBe('2026-08-10')
  })

  it('names a Workout after its first row that has a name, else Imported', () => {
    const parsed = parse([
      'Date,Workout Name,Exercise,Weight,Reps',
      '2026-08-08 09:00,,Bench Press,80,5',
      '2026-08-08 09:00,Push,Squat,80,5',
      '2026-08-08 09:00,Pull,Squat,80,5',
      '2026-08-09,,Bench Press,80,5',
    ])
    expect(parsed.workouts.map(w => w.name)).toEqual(['Push', 'Imported'])
  })

  it('keeps an exercise note on its entry and drops an empty one', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps,Notes',
      '2026-08-08,Bench Press,80,5,felt strong',
      '2026-08-08,Squat,100,5,',
    ])
    const [bench, squat] = first(parsed).entries
    expect(bench.notes).toBe('felt strong')
    expect(squat).not.toHaveProperty('notes')
  })
})

describe('durations and distances', () => {
  const cardio = (cells, header = 'Date,Exercise,Distance,Distance Unit,Time,Seconds') => {
    const parsed = parse([header, `2026-08-08,Treadmill,${cells}`])
    return first(parsed).entries[0].sets[0]
  }

  it('reads a clock, hours and minutes, or plain minutes', () => {
    expect(cardio('5,km,0:30:00,').min).toBe(30)
    expect(cardio('5,km,1:30:00,').min).toBe(90)
    expect(cardio('5,km,10:30,').min).toBe(10.5)
    expect(cardio('5,km,10:15,').min).toBe(10.3)
    expect(cardio('5,km,1h 30m,').min).toBe(90)
    expect(cardio('5,km,2h,').min).toBe(120)
    expect(cardio('5,km,45m,').min).toBe(45)
    expect(cardio('5,km,1H,').min).toBe(60)
    expect(cardio('5,km,45,').min).toBe(45)
    expect(cardio('5,km,12.34,').min).toBe(12.3)
    expect(cardio('5,km,"12,5",').min).toBe(12.5)
  })

  it('prefers a seconds column to the time column', () => {
    expect(cardio('5,km,0:10:00,1800')).toEqual({ min: 30, speed: 10, done: true })
    expect(cardio('5,km,,100').min).toBe(1.7)
  })

  it('works speed out in km an hour from the distance and its unit', () => {
    expect(cardio('5,km,0:30:00,')).toEqual({ min: 30, speed: 10, done: true })
    expect(cardio('5,,0:30:00,').speed).toBe(10)
    expect(cardio('3,mi,0:30:00,').speed).toBe(9.7)
    expect(cardio('3, MI ,0:30:00,').speed).toBe(9.7)
    expect(cardio('1000,m,0:30:00,').speed).toBe(2)
    expect(cardio('5,furlong,0:30:00,').speed).toBe(10)
    expect(cardio('0,km,0:30:00,')).toEqual({ sec: 1800, weight: 0, done: true })
  })

  it('uses a distance in km column when the row has one', () => {
    const parsed = parse([
      'Date,Exercise,Distance Km,Distance,Distance Unit,Time',
      '2026-08-08,Treadmill,5,99,mi,0:30:00',
      '2026-08-09,Treadmill,,5,km,0:30:00',
    ])
    expect(parsed.workouts.map(w => w.entries[0].sets[0].speed)).toEqual([10, 10])
  })

  it('does not call a set cardio when it has reps, or has no time and no distance', () => {
    const withReps = parse(['Date,Exercise,Reps,Time', '2026-08-08,Bench Press,8,0:10:00'])
    expect(first(withReps).entries[0].sets[0]).toEqual({ weight: 0, r: 8, done: true })
    const distanceOnly = parse(['Date,Exercise,Distance,Distance Unit', '2026-08-08,Treadmill,5,km'])
    expect(first(distanceOnly).entries[0].sets[0]).toEqual({ min: 0, speed: 0, done: true })
  })

  it('skips a row with no weight, reps, time or distance', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps,Time,Distance',
      '2026-08-08,Bench Press,,,,',
      '2026-08-08,Bench Press,0,0,0,0',
      '2026-08-08,Bench Press,80,,,',
      '2026-08-08,Bench Press,,5,,',
      '2026-08-08,Treadmill,,,0:10:00,',
      '2026-08-08,Treadmill,,,,3',
    ])
    expect(parsed.skipped).toBe(2)
    expect(parsed.sets).toBe(4)
  })

  it('rounds reps and reads a decimal comma in weight and reps', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,"82,5",7.6'])
    expect(first(parsed).entries[0].sets).toEqual([{ weight: 82.5, r: 8, done: true }])
  })
})

describe('weight units', () => {
  it('keeps weights as written when the file uses the Profile unit', () => {
    const parsed = parse(['Date,Exercise,Weight,Weight Unit,Reps', '2026-08-08,Bench Press,100,kg,5'], { unit: 'kg' })
    expect(parsed).toMatchObject({ fileUnit: 'kg', mixedUnits: false, converted: false })
    expect(first(parsed).entries[0].sets[0].weight).toBe(100)
  })

  it('converts a pound file to the Profile unit, and a kilogram file the other way', () => {
    const lb = parse(['Date,Exercise,Weight,Weight Unit,Reps', '2026-08-08,Bench Press,225,lbs,5'], { unit: 'kg' })
    expect(lb).toMatchObject({ fileUnit: 'lb', mixedUnits: false, converted: true })
    expect(first(lb).entries[0].sets[0].weight).toBeCloseTo(102, 0)
    const kg = parse(['Date,Exercise,Weight,Weight Unit,Reps', '2026-08-08,Bench Press,100,kg,5'], { unit: 'lb' })
    expect(kg).toMatchObject({ fileUnit: 'kg', converted: true })
    expect(first(kg).entries[0].sets[0].weight).toBe(220.5)
    const same = parse(['Date,Exercise,Weight,Weight Unit,Reps', '2026-08-08,Bench Press,225,lb,5'], { unit: 'lb' })
    expect(same.converted).toBe(false)
    expect(first(same).entries[0].sets[0].weight).toBe(225)
  })

  it('reads the unit from a kg or lbs weight column', () => {
    const parsed = parse([
      'Date,Exercise,Weight (kg),Weight (lbs),Reps',
      '2026-08-08,Bench Press,100,,5',
      '2026-08-09,Bench Press,,225,5',
    ], { unit: 'kg' })
    expect(parsed).toMatchObject({ fileUnit: '', mixedUnits: true, converted: true })
    const [a, b] = parsed.workouts.map(w => w.entries[0].sets[0].weight)
    expect(a).toBe(100)
    expect(b).toBeCloseTo(102, 0)
  })

  it('converts each row by its own unit when a file mixes them', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Weight Unit,Reps',
      '2026-08-08,Bench Press,100,kg,5',
      '2026-08-09,Bench Press,225,lb,5',
    ], { unit: 'lb' })
    expect(parsed.mixedUnits).toBe(true)
    const [a, b] = parsed.workouts.map(w => w.entries[0].sets[0].weight)
    expect(a).toBe(220.5)
    expect(b).toBe(225)
  })

  it('leaves weights alone when the file names no unit', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,100,5'], { unit: 'lb' })
    expect(parsed).toMatchObject({ fileUnit: '', mixedUnits: false, converted: false })
    expect(first(parsed).entries[0].sets[0].weight).toBe(100)
  })

  it('does not convert a set that has no weight', () => {
    const parsed = parse(['Date,Exercise,Weight,Weight Unit,Time', '2026-08-08,Treadmill,,kg,0:10:00'], { unit: 'lb' })
    expect(first(parsed).entries[0].sets[0]).toEqual({ sec: 600, weight: 0, done: true })
  })
})

describe('grouping rows into Workouts', () => {
  it('groups untimed rows by day, and by name only when there is one', () => {
    const parsed = parse([
      'Date,Workout Name,Exercise,Weight,Reps',
      '2026-08-08,Push,Bench Press,80,5',
      '2026-08-08,Pull,Squat,80,5',
      '2026-08-08,,Squat,80,5',
      '2026-08-08,,Bench Press,80,5',
    ])
    expect(parsed.workouts.map(w => w.name).toSorted()).toEqual(['Imported', 'Pull', 'Push'])
    expect(parsed.workouts.find(w => w.name === 'Imported').entries.map(e => e.id).toSorted()).toEqual(['0025', '0043'])
  })

  it('does not merge a timed row with an untimed one on the same day', () => {
    const parsed = parse([
      'Date,Exercise,Weight,Reps',
      '2026-08-08 09:00,Bench Press,80,5',
      '2026-08-08,Bench Press,80,5',
    ])
    expect(parsed.workouts).toHaveLength(2)
  })
})

describe('Apple Health body weight', () => {
  const record = (attrs) => `<Record ${Object.entries(attrs).map(([k, v]) => `${k}="${v}"`).join(' ')}/>`
  const body = { type: 'HKQuantityTypeIdentifierBodyMass', unit: 'kg', startDate: '2026-08-08 07:30:00 +0100', value: '80.5' }
  const xml = (...records) => `<?xml version="1.0"?>\n<HealthData>${records.join('\n')}</HealthData>`
  const weights = (text, opts) => parseImport(text, builtIns, opts)

  it('counts the body-mass records it cannot use as skipped, and no other record', () => {
    const unusable = ['80,5', '1 000', '80-90', '-3', '0'].map(value => record({ ...body, value }))
    const height = record({ ...body, type: 'HKQuantityTypeIdentifierHeight', value: 'tall' })
    const parsed = weights(xml(record(body), ...unusable, record({ ...body, startDate: 'whenever' }), height))
    expect(parsed).toMatchObject({ skipped: 6, bodyweight: [{ weight: 80.5 }] })
  })

  it('reads body-mass records and ignores other records and other XML', () => {
    const parsed = weights(xml(record(body), record({ ...body, type: 'HKQuantityTypeIdentifierHeight', value: '180' })))
    expect(parsed.kind).toBe('bodyweight')
    expect(parsed.bodyweight).toHaveLength(1)
    expect(parsed.bodyweight[0]).toMatchObject({ date: '2026-08-08', weight: 80.5 })
    expect(parsed).toMatchObject({ source: 'Apple Health', fileUnit: 'kg', converted: false, from: '2026-08-08', to: '2026-08-08' })
  })

  it('skips records with a bad value, no date or an unreadable date', () => {
    const records = [
      record({ ...body, value: 'abc' }),
      record({ ...body, value: '' }),
      record({ ...body, value: '-80' }),
      record({ ...body, startDate: undefined }),
      record({ ...body, startDate: 'whenever' }),
      record({ ...body, startDate: '2026-08-09 07:00:00 +0100' }),
    ]
    const parsed = weights(xml(...records.map(r => r.replace(' startDate="undefined"', ''))))
    expect(parsed.bodyweight.map(b => b.date)).toEqual(['2026-08-09'])
  })

  it('ignores a reading of 0, even after a good one that day', () => {
    const zero = record({ ...body, startDate: '2026-08-08 20:00:00 +0100', value: '0' })
    expect(weights(xml(record(body), zero))).toMatchObject({ bodyweight: [{ date: '2026-08-08', weight: 80.5 }] })
    expect(weights(xml(zero))).toEqual({ error: 'unreadable' })
  })

  it('falls back to the creation date', () => {
    const { startDate, ...rest } = body
    const parsed = weights(xml(record({ ...rest, creationDate: '2026-08-07 07:00:00 +0100' })))
    expect(parsed.bodyweight[0].date).toBe('2026-08-07')
  })

  it('keeps the last reading of a day and lists days in order', () => {
    const parsed = weights(xml(
      record({ ...body, startDate: '2026-08-09 07:00:00 +0100', value: '81' }),
      record({ ...body, startDate: '2026-08-08 07:00:00 +0100', value: '80' }),
      record({ ...body, startDate: '2026-08-08 20:00:00 +0100', value: '79' }),
    ))
    expect(parsed.bodyweight.map(b => [b.date, b.weight])).toEqual([['2026-08-08', 79], ['2026-08-09', 81]])
    expect(parsed).toMatchObject({ from: '2026-08-08', to: '2026-08-09' })
  })

  it('converts pounds to the Profile unit', () => {
    const parsed = weights(xml(record({ ...body, unit: 'lb', value: '180' })), { unit: 'kg' })
    expect(parsed).toMatchObject({ fileUnit: 'lb', converted: true })
    expect(parsed.bodyweight[0].weight).toBeCloseTo(81.6, 1)
    const kept = weights(xml(record({ ...body, unit: 'lb', value: '180' })), { unit: 'lb' })
    expect(kept).toMatchObject({ fileUnit: 'lb', converted: false })
    expect(kept.bodyweight[0].weight).toBe(180)
  })

  describe('a file that mixes kg and lb', () => {
    const inKg = record({ ...body, startDate: '2026-08-08 07:00:00 +0100', value: '80' })
    const inLb = record({ ...body, unit: 'lb', startDate: '2026-08-09 07:00:00 +0100', value: '180' })
    const readers = {
      'read whole': weights,
      'streamed in small chunks': (text, opts) => {
        const parser = createAppleHealthBodyweightParser(opts)
        for (const chunk of text.match(/[^]{1,7}/g)) parser.write(chunk)
        return parser.finish()
      },
    }

    it.each(Object.entries(readers))('converts each weigh-in from its own unit, %s', (_, read) => {
      for (const text of [xml(inKg, inLb), xml(inLb, inKg)]) {
        expect(read(text, { unit: 'kg' })).toMatchObject({ bodyweight: [{ weight: 80 }, { weight: 81.6 }] })
        expect(read(text, { unit: 'lb' })).toMatchObject({ bodyweight: [{ weight: 176.4 }, { weight: 180 }] })
      }
    })

    it('says so, unless only one unit is left after keeping the last reading of each day', () => {
      expect(weights(xml(inKg, inLb), { unit: 'kg' })).toMatchObject({ fileUnit: '', mixedUnits: true, converted: true })
      const replaced = inLb.replace('2026-08-09 07', '2026-08-08 06')
      expect(weights(xml(replaced, inKg), { unit: 'kg' })).toMatchObject({ fileUnit: 'kg', mixedUnits: false, converted: false })
    })
  })

  it('stamps each weigh-in with the time it was taken', () => {
    const parsed = weights(xml(record(body)))
    expect(parsed.bodyweight[0].t).toBe(new Date('2026-08-08 07:30:00 +0100').getTime())
  })

  it('stamps a weigh-in at noon of its day when the timestamp cannot be turned into a time', () => {
    const parsed = weights(xml(record({ ...body, startDate: '13/08/2026' })))
    expect(parsed.bodyweight[0]).toMatchObject({ date: '2026-08-13', t: new Date(2026, 7, 13, 12).getTime() })
  })

  it('reads single-quoted attributes and attributes that contain a greater-than sign', () => {
    const parsed = weights(xml(`<Record type='HKQuantityTypeIdentifierBodyMass' unit="kg" sourceName="a > b" startDate='2026-08-08 07:30:00 +0100' value="80"/>`))
    expect(parsed.bodyweight[0].weight).toBe(80)
    const doubleInSingle = weights(xml(`<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" sourceName='say "x>y"' startDate="2026-08-08 07:30:00 +0100" value="80"/>`))
    expect(doubleInSingle.bodyweight[0].weight).toBe(80)
  })

  it('skips comments and CDATA that hide records', () => {
    const hidden = record({ ...body, value: '1' })
    const parsed = weights(xml(`<!-- ${hidden} -->`, `<![CDATA[ ${hidden} ]]>`, `<!-- a -- b -->`, record(body)))
    expect(parsed.bodyweight.map(b => b.weight)).toEqual([80.5])
  })

  it('does not stop a comment on a part of its closing marker', () => {
    const hidden = record({ ...body, value: '1' })
    const parsed = weights(xml(`<!-- -> --x> ${hidden} -->`, record(body)))
    expect(parsed.bodyweight.map(b => b.weight)).toEqual([80.5])
  })

  it('refuses XML that is not well formed', () => {
    expect(() => weights(xml(record(body)).replace('</HealthData>', ''))).toThrow('Malformed Apple Health XML')
    expect(() => weights(xml(record(body)).replace('</HealthData>', '</Other>'))).toThrow('Malformed Apple Health XML')
    expect(() => weights('<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" ')).toThrow('Malformed Apple Health XML')
    expect(() => weights('<HealthData><!-- open HKQuantityTypeIdentifierBodyMass ')).toThrow('Malformed Apple Health XML')
    expect(() => weights('<HealthData><1/></HealthData> HKQuantityTypeIdentifierBodyMass')).toThrow('Malformed Apple Health XML')
  })

  it('says unreadable when no body-mass record can be read', () => {
    expect(weights(xml(record({ ...body, value: 'abc' })))).toEqual({ error: 'unreadable' })
  })

  it('does not close an element that is only a prefix of another, and ignores self-closing ones', () => {
    const parsed = weights(`<HealthData><Me/><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:30:00" value="80"/></HealthData>`)
    expect(parsed.bodyweight).toHaveLength(1)
    expect(() => weights('<A><AB></A></AB> HKQuantityTypeIdentifierBodyMass')).toThrow('Malformed Apple Health XML')
  })
})

describe('body weight in a CSV', () => {
  it('reads a date and weight column, with the unit from a kg or lbs header', () => {
    const kg = parse(['Date,Weight (kg)', '2026-08-08,80.5', '2026-08-09,80'], { unit: 'kg' })
    expect(kg).toMatchObject({ kind: 'bodyweight', source: null, fileUnit: 'kg', converted: false, from: '2026-08-08', to: '2026-08-09' })
    expect(kg.bodyweight.map(b => b.weight)).toEqual([80.5, 80])
    const lb = parse(['Date,Weight (lbs)', '2026-08-08,180'], { unit: 'kg' })
    expect(lb).toMatchObject({ fileUnit: 'lb', converted: true })
    expect(lb.bodyweight[0].weight).toBeCloseTo(81.6, 1)
    const plain = parse(['Date,Weight', '2026-08-08,80.44'], { unit: 'kg' })
    expect(plain).toMatchObject({ fileUnit: '', converted: false })
    expect(plain.bodyweight[0].weight).toBe(80.4)
  })

  it('reads each row in the unit its Unit column names', () => {
    const lb = ['Date,Weight,Unit', '2026-08-08,176.4,lbs']
    expect(parse(lb, { unit: 'kg' })).toMatchObject({ fileUnit: 'lb', converted: true, bodyweight: [{ weight: 80 }] })
    expect(parse(lb, { unit: 'lb' })).toMatchObject({ fileUnit: 'lb', converted: false, bodyweight: [{ weight: 176.4 }] })
    expect(parse(['Date,Weight,Weight Unit', '2026-08-08,80,kg'], { unit: 'lb' })).toMatchObject({ fileUnit: 'kg', converted: true, bodyweight: [{ weight: 176.4 }] })
    expect(parse([...lb, '2026-08-09,80,KG'], { unit: 'kg' })).toMatchObject({ mixedUnits: true, bodyweight: [{ weight: 80 }, { weight: 80 }] })
  })

  it('reads a row with no unit in the one unit the rest of the file names', () => {
    expect(parse(['Date,Weight,Unit', '2026-08-08,176.4,lb', '2026-08-09,180,'], { unit: 'kg' })).toMatchObject({ bodyweight: [{ weight: 80 }, { weight: 81.6 }] })
  })

  it('takes the weight from whichever of the kg and lbs columns a row fills in', () => {
    expect(parse(['Date,Weight (kg),Weight (lbs)', '2026-08-08,80,', '2026-08-09,,180'], { unit: 'kg' })).toMatchObject({ mixedUnits: true, bodyweight: [{ weight: 80 }, { weight: 81.6 }] })
  })

  it('takes the day from a start time column and stamps the time of day', () => {
    const parsed = parse(['Start Time,Weight', '2026-08-08 07:30,80'])
    expect(parsed.bodyweight[0]).toMatchObject({ date: '2026-08-08' })
    expect(hm(parsed.bodyweight[0].t)).toEqual([7, 30, 0])
    const dateOnly = parse(['Date,Weight', '2026-08-08,80'])
    expect(dateOnly.bodyweight[0].t).toBe(new Date(2026, 7, 8, 12).getTime())
  })

  it('skips rows with no date or no weight, and keeps the last row of a day', () => {
    const parsed = parse(['Date,Weight', 'later,80', '2026-08-08,', '2026-08-08,0', '2026-08-08,81', '2026-08-08,82'])
    expect(parsed.bodyweight.map(b => [b.date, b.weight])).toEqual([['2026-08-08', 82]])
    expect(parsed).toMatchObject({ skipped: 3 })
  })

  it('imports no weigh-in that is not above 0, and keeps the good one from the same day', () => {
    const parsed = parse(['Date,Weight', '2026-08-08,80', '2026-08-08,-80', '2026-08-09,-80', '2026-08-10,0.04'])
    expect(parsed).toMatchObject({ skipped: 3, bodyweight: [{ date: '2026-08-08', weight: 80 }], from: '2026-08-08', to: '2026-08-08' })
    expect(parseImport('Date,Weight\n2026-08-08,-80', builtIns)).toEqual({ error: 'unreadable' })
  })

  it('says unrecognised or empty when the columns or rows are missing', () => {
    expect(parseImport('Date,Weight', builtIns)).toEqual({ error: 'empty' })
    expect(parseImport('Date,Reps\n2026-08-08,5', builtIns)).toEqual({ error: 'unrecognised' })
    expect(parseImport('Weight,Reps\n80,5', builtIns)).toEqual({ error: 'unrecognised' })
    expect(parseImport('Date,Weight\nlater,80', builtIns)).toEqual({ error: 'unreadable' })
  })

  it('treats leading markup as body weight, not as a workout CSV', () => {
    expect(parseImport('  <html>', builtIns)).toEqual({ error: 'empty' })
  })
})

describe('previewing and merging an import', () => {
  const csv = ['Date,Exercise,Weight,Reps', '2026-08-08,Zorb Press,40,8', '2026-08-09,Zorb Press,40,8', '2026-08-09,Zorb Press,40,8']
  const fresh = () => ({ unit: 'kg', workouts: [], customEx: [], bodyweight: [] })

  it('counts new Workouts and skips ones already in the Profile', () => {
    const S = fresh()
    const parsed = parse(csv)
    expect(importPreview(S, parsed)).toEqual({ added: 2, skipped: 0 })
    expect(mergeImport(S, parsed)).toEqual({ added: 2, skipped: 0 })
    expect(S.workouts).toHaveLength(2)
    const again = parseImport(csv.join('\n'), catalogueOfProfile(S))
    expect(importPreview(S, again)).toEqual({ added: 0, skipped: 2 })
    expect(mergeImport(S, again)).toEqual({ added: 0, skipped: 2 })
    expect(S.workouts).toHaveLength(2)
  })

  it('treats two Workouts in one import with the same content as one', () => {
    const same = parse(['Date,Exercise,Weight,Reps', '2026-08-08 09:00,Bench Press,80,5', '2026-08-08 09:00,Bench Press,80,5'])
    expect(same.workouts).toHaveLength(1)
    const parsed = { ...parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,5']) }
    parsed.workouts = [parsed.workouts[0], { ...parsed.workouts[0], id: 'other' }]
    expect(importPreview(fresh(), parsed)).toEqual({ added: 1, skipped: 1 })
  })

  it('tells a Workout apart by every field of its sets, but not by its id', () => {
    const S = fresh()
    mergeImport(S, parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,5']))
    expect(importPreview(S, parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,6']))).toEqual({ added: 1, skipped: 0 })
    expect(importPreview(S, parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,80,5']))).toEqual({ added: 0, skipped: 1 })
  })

  it('adds only the Custom exercises the new Workouts use', () => {
    const S = fresh()
    const parsed = parse(csv)
    const unused = { id: 'unused', name: 'unused', bodyPart: 'chest', eq: 'custom', custom: true }
    parsed.customEx.push(unused)
    mergeImport(S, parsed)
    expect(S.customEx.map(c => c.name)).toEqual(['zorb press'])
    mergeImport(S, parseImport(csv.join('\n'), catalogueOfProfile(S)))
    expect(S.customEx).toHaveLength(1)
  })

  it('does not add a Custom exercise the Profile already has', () => {
    const parsed = parse(csv)
    const S = { ...fresh(), customEx: [parsed.customEx[0]] }
    mergeImport(S, parsed)
    expect(S.customEx).toHaveLength(1)
  })

  it('previews and merges weigh-ins', () => {
    const S = fresh()
    const parsed = parse(['Date,Weight', '2026-08-08,80'])
    expect(importPreview(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(mergeImport(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(S.bodyweight).toHaveLength(1)
  })
})

describe('edges found by mutation testing', () => {
  const dayOf = value => {
    const parsed = dayFirst(parse(['Date,Exercise,Weight,Reps', `"${value}",Bench Press,80,5`]))
    return first(parsed) ? first(parsed).date : null
  }
  const seconds = time => first(parse(['Date,Exercise,Time', `2026-08-08,Treadmill,"${time}"`])).entries[0].sets[0].sec

  it('does not read a date that has text in front of it', () => {
    for (const bad of ['x2026-08-08', 'x 8 Aug 2026', 'x Aug 8, 2026', 'x 08/09/2026']) expect(dayOf(bad)).toBeNull()
  })

  it('reads dates with extra spaces or a dotted month', () => {
    expect(dayOf('8   Aug 2026')).toBe('2026-08-08')
    expect(dayOf('Aug   8 2026')).toBe('2026-08-08')
    expect(dayOf('8 Aug. 2026')).toBe('2026-08-08')
    expect(dayOf('Aug. 8, 2026')).toBe('2026-08-08')
    expect(dayOf('8/9/2026  6:05')).toBe('2026-09-08')
  })

  it('adds up hours, minutes and seconds in a clock time', () => {
    expect(seconds('1:00:30')).toBe(3630)
    expect(seconds('10h 15m')).toBe(36900)
    expect(seconds('1 h 5 m')).toBe(3900)
  })

  it('keeps a weight with no reps as a strength set', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Bench Press,50,'])
    expect(first(parsed).entries[0].sets).toEqual([{ weight: 50, r: 0, done: true }])
  })

  it('marks a cardio warm-up', () => {
    const parsed = parse(['Date,Exercise,Distance,Time,Set Type', '2026-08-08,Treadmill,2,0:10:00,Warm-up'])
    expect(first(parsed).entries[0].sets).toEqual([{ min: 10, speed: 12, done: true, phase: 'warmup' }])
    expect(parsed.warmups).toBe(1)
  })

  it('does not take a unit that only ends in kg', () => {
    const parsed = parse(['Date,Exercise,Weight,Weight Unit,Reps', '2026-08-08,Bench Press,100,pkg,5'], { unit: 'lb' })
    expect(parsed).toMatchObject({ fileUnit: '', converted: false })
  })

  it('reads an RPE written with a decimal comma', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps,RPE', '2026-08-08,Bench Press,80,5,"7,5"'])
    expect(first(parsed).entries[0].sets[0].rpe).toBe(7.5)
  })

  it('files one Custom exercise for names that differ only in word order', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Zorb Press,40,8', '2026-08-08,Press Zorb,40,8'])
    expect(parsed.created).toBe(1)
  })

  it('finds a built-in exercise when its words are given in another order', () => {
    expect(first(parse(['Date,Exercise,Weight,Reps', '2026-08-08,bike air,0,10'])).entries[0].id).toBe('0003')
  })

  it('finds the lifter\'s own exercise whether it is flagged custom or has the custom equipment', () => {
    const flagged = { id: 'c1', name: 'Zorb One', bodyPart: 'chest', custom: true }
    const equipped = { id: 'c2', name: 'Zorb Two', bodyPart: 'chest', eq: 'custom' }
    const builtInLike = { id: 'c3', name: 'Zorb Three', bodyPart: 'chest', eq: 'barbell' }
    const text = 'Date,Exercise,Weight,Reps\n2026-08-08,Zorb One,1,1\n2026-08-08,Zorb Two,1,1\n2026-08-08,Zorb Three,1,1'
    const ids = first(parseImport(text, catalogueOf([flagged, equipped, builtInLike]))).entries.map(e => e.id)
    expect(ids.slice(0, 2)).toEqual(['c1', 'c2'])
    expect(ids[2]).not.toBe('c3')
  })

  it('merges into a Profile that has no Workouts or Custom exercises yet', () => {
    const parsed = parse(['Date,Exercise,Weight,Reps', '2026-08-08,Zorb Press,40,8'])
    const S = { unit: 'kg' }
    expect(importPreview(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(mergeImport(S, parsed)).toEqual({ added: 1, skipped: 0 })
    expect(S.workouts).toHaveLength(1)
    expect(S.customEx).toHaveLength(1)
    const noEntries = { ...parsed, workouts: [{ ...parsed.workouts[0], id: 'bare', entries: undefined }], customEx: [] }
    expect(mergeImport({ unit: 'kg' }, noEntries)).toEqual({ added: 1, skipped: 0 })
  })
})

describe('the Apple Health parser, chunk by chunk', () => {
  const unitless = '<Record type="HKQuantityTypeIdentifierBodyMass" startDate="2026-08-08 07:00:00 +0100" value="180"/>'
  const written = (chunks, opts) => {
    const parser = createAppleHealthBodyweightParser(opts)
    for (const chunk of chunks) parser.write(chunk)
    return parser
  }

  it('reads records split across chunks, including inside comments and CDATA', () => {
    const rec = '<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:00:00 +0100" value="80"/>'
    const text = `<H><!-- a --><![CDATA[ <x> ]]>${rec}</H>`
    const parsed = written(text.split(''), {}).finish()
    expect(parsed.bodyweight.map(b => b.weight)).toEqual([80])
  })

  it('leaves the unit open when a record names none', () => {
    const parsed = written([`<H>${unitless}</H>`], { unit: 'kg' }).finish()
    expect(parsed).toMatchObject({ fileUnit: '', converted: false })
    expect(parsed.bodyweight[0].weight).toBe(180)
  })

  it('refuses a write or a second finish once it has finished', () => {
    const parser = written(['<H></H>'])
    parser.finish()
    expect(() => parser.write('x')).toThrow('Apple Health parser is already finished')
    expect(() => parser.finish()).toThrow('Apple Health parser is already finished')
  })

  it('refuses an unfinished tag, comment or element on its own', () => {
    expect(() => written(['<Record type="a" ']).finish()).toThrow('Malformed Apple Health XML')
    expect(() => written(['<!-- open ']).finish()).toThrow('Malformed Apple Health XML')
    expect(() => written(['<![CDATA[ open ']).finish()).toThrow('Malformed Apple Health XML')
    expect(() => written(['<A>']).finish()).toThrow('Malformed Apple Health XML')
  })

  it('keeps a greater-than sign inside a single-quoted value', () => {
    const rec = `<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" sourceName='a > b' startDate="2026-08-08 07:00:00 +0100" value="80"/>`
    expect(written([`<H>${rec}</H>`]).finish().bodyweight[0].weight).toBe(80)
  })

  it('skips a body-mass value that is not a plain number', () => {
    const rec = value => `<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:00:00 +0100" value="${value}"/>`
    for (const bad of ['80kg', 'x80', '8 0']) expect(written([`<H>${rec(bad)}</H>`]).finish()).toEqual({ error: 'unreadable' })
  })
})

describe('date spellings and unit columns at the edges', () => {
  const dayOf = value => {
    const parsed = dayFirst(parse(['Date,Exercise,Weight,Reps', `"${value}",Bench Press,80,5`]))
    return first(parsed) ? [first(parsed).date, ...hm(first(parsed).start)] : null
  }

  it('reads month-name dates with wide gaps, a two-digit day and a spaced time', () => {
    expect(dayOf('8 Aug   2026')[0]).toBe('2026-08-08')
    expect(dayOf('Aug 18, 2026')[0]).toBe('2026-08-18')
    expect(dayOf('8 Aug 2026  09:30')).toEqual(['2026-08-08', 9, 30, 0])
    expect(dayOf('Aug 8, 2026  9:30')).toEqual(['2026-08-08', 9, 30, 0])
  })

  it('does not read a one-digit second as part of the time', () => {
    expect(dayOf('Aug 8, 2026 9:30:5')).toEqual(['2026-08-08', 9, 30, 0])
  })

  it('reads the twelfth month over twelve as December', () => {
    expect(dayOf('12/13/2026')[0]).toBe('2026-12-13')
  })

  it('reads the plain weight column when both unit columns are empty', () => {
    const parsed = parse([
      'Date,Exercise,Weight (kg),Weight (lbs),Weight,Weight Unit,Reps',
      '2026-08-08,Bench Press,,,80,kg,5',
    ], { unit: 'kg' })
    expect(first(parsed).entries[0].sets).toEqual([{ weight: 80, r: 5, done: true }])
    expect(parsed).toMatchObject({ fileUnit: 'kg', converted: false })
  })

  it('keeps an earlier end time when a later row names only the end date', () => {
    const parsed = parse([
      'Date,Start Time,End Time,Exercise,Weight,Reps',
      '2026-08-08,09:00,2026-08-08 10:15,Bench Press,80,5',
      '2026-08-08,09:00,2026-08-08,Squat,100,5',
    ])
    expect(hm(first(parsed).end)).toEqual([10, 15, 0])
  })
})

describe('Apple Health tag spellings at the edges', () => {
  const xmlWeights = text => parseImport(text, builtIns, { unit: 'kg' })

  it('reads past the document type an iPhone writes at the top of its export', () => {
    const parsed = xmlWeights(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE HealthData [
<!-- HealthKit Export Version: 14 -->
<!ELEMENT HealthData (ExportDate,Me,(Record|Correlation)*)>
<!ATTLIST HealthData
  locale CDATA #REQUIRED
>
<!-- Note: Any Records that appear as children of a correlation also appear as top-level records in this document. -->
]>
<HealthData locale="en_GB">
 <ExportDate value="2026-08-09 10:00:00 +0100"/>
 <Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:30:00 +0100" value="80"/>
</HealthData>`)
    expect(parsed).toMatchObject({ bodyweight: [{ date: '2026-08-08', weight: 80 }] })
  })

  it('reads a spaced self-close and a closing tag with space before its bracket', () => {
    const parsed = xmlWeights('<HealthData><Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:30:00 +0100" value="80" / ></HealthData >')
    expect(parsed.bodyweight[0].weight).toBe(80)
  })

  it('reads attributes written with spaces around the equals sign', () => {
    const parsed = xmlWeights('<HealthData><Record type = "HKQuantityTypeIdentifierBodyMass" unit = "kg" startDate = "2026-08-08 07:30:00 +0100" value = "80"/></HealthData>')
    expect(parsed.bodyweight[0].weight).toBe(80)
  })

  it('does not let a stray bracket end a comment or CDATA section early', () => {
    const hidden = '<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-09 07:30:00 +0100" value="1"/>'
    const real = '<Record type="HKQuantityTypeIdentifierBodyMass" unit="kg" startDate="2026-08-08 07:30:00 +0100" value="80"/>'
    const parsed = xmlWeights(`<HealthData><!-- > ${hidden} --><![CDATA[ > ${hidden} ]]>${real}</HealthData>`)
    expect(parsed.bodyweight.map(b => b.weight)).toEqual([80])
  })
})

describe('cells that name a property every object has', () => {
  it('files the exercise as an uncategorised one, in a row the import command accepts', () => {
    const parsed = /** @type {import('./import-csv.ts').ParsedWorkoutsImport} */ (parse(['Date,Exercise,Category,Weight,Reps', '2026-08-08,Zorb A,constructor,40,8']))
    expect(parsed.customEx.map(c => c.bodyPart)).toEqual(['upper legs'])
    expect(actProfile(structuredClone(DEF), { type: 'importHistory', parsed }, 0)).toMatchObject({ ok: true, added: 1 })
  })

  it('reads an unknown distance unit as kilometres', () => {
    const parsed = /** @type {import('./import-csv.ts').ParsedWorkoutsImport} */ (parse(['Date,Exercise,Distance,Distance Unit,Time', '2026-08-08,Treadmill,5,constructor,0:30:00']))
    expect(parsed.workouts[0].entries[0].sets[0]).toMatchObject({ min: 30, speed: 10 })
  })
})

describe('reading a value whole or not at all', () => {
  const read = (header, row) => parse([`Date,Exercise,${header}`, `2026-08-08,Bench Press,${row}`])
  const setOf = (header, row) => first(read(header, row)).entries[0].sets[0]

  it.each(['1 000', "1'000", '1.234.567', '1,000,5', '0.500,5', '8-10', '5x5', '~60', '60+5'])('leaves the weight %s blank, keeps the reps and counts it', text => {
    const parsed = read('Weight,Reps', `"${text}",5`)
    expect(first(parsed).entries[0].sets[0]).toMatchObject({ weight: 0, r: 5 })
    expect(parsed).toMatchObject({ unreadable: 1 })
  })

  it('reads a unit that matches the column, or names one the file does not state', () => {
    expect(setOf('Weight (kg),Reps', '60kg,5').weight).toBe(60)
    expect(setOf('Weight (lbs),Reps', '135 lbs,5').weight).toBe(61.2)
    expect(setOf('Weight,Reps', '135lb,5').weight).toBe(61.2)
  })

  it('leaves a weight blank when its unit disagrees with the column', () => {
    const parsed = read('Weight (kg),Reps', '135lb,5')
    expect(first(parsed).entries[0].sets[0]).toMatchObject({ weight: 0, r: 5 })
    expect(parsed).toMatchObject({ unreadable: 1 })
  })

  it('counts an unreadable rep count and keeps the weight', () => {
    const parsed = read('Weight,Reps', '80,8-10')
    expect(first(parsed).entries[0].sets[0]).toMatchObject({ weight: 80, r: 0 })
    expect(parsed).toMatchObject({ unreadable: 1 })
  })

  it.each(['-30', '-30 min', '-0:30', '-1:30', '-1h 5m'])('skips a row whose distance comes with the negative time %s', time => {
    const parsed = read('Distance (km),Time', `5,${time}`)
    expect(parsed).toMatchObject({ sets: 0, skipped: 1 })
  })

  it('reads seconds, minutes and hours written as such', () => {
    expect(['45s', '2m', '1h 30m', '1.5h', '1:30'].map(time => setOf('Time', time).sec)).toEqual([45, 120, 5400, 5400, 90])
  })
})

describe('reading a comma in an amount', () => {
  const setOf = (header, row) => first(parse([`Date,Exercise,${header}`, `2026-08-08,Bench Press,${row}`])).entries[0].sets[0]
  const weightAs = text => setOf('Weight,Reps', `"${text}",5`).weight

  it('reads a comma before three digits as a thousands separator', () => {
    expect(['1,000', '1,000.5', '1,000,000', '+1,000', '1,500', '1,000 kg'].map(weightAs))
      .toEqual([1000, 1000.5, 1000000, 1000, 1500, 1000])
    expect(setOf('Weight,Reps', '80,"1,000"').r).toBe(1000)
    expect(setOf('Weight (kg),Reps', '"1,000",5').weight).toBe(1000)
    expect(setOf('Exercise Notes,Seconds', ',"1,800"').sec).toBe(1800)
  })

  it('reads a lone comma as a decimal point when the thousands would pass 2000 in a set weight', () => {
    expect(['2,000', '2,001', '62,500', '62,500 kg', '12,500.5'].map(weightAs))
      .toEqual([2000, 2.001, 62.5, 62.5, 12500.5])
    expect(setOf('Weight (lbs),Reps', '"62,500",5').weight).toBe(28.3)
    expect(setOf('Weight,Reps', '80,"2,500"').r).toBe(2500)
    expect(setOf('Exercise Notes,Seconds', ',"3,600"').sec).toBe(3600)
  })

  it('reads a number with both separators by whichever comes last', () => {
    expect(['1.000,5', '12.500,25', '1.000.000,5', '1.000'].map(weightAs))
      .toEqual([1000.5, 12500.25, 1000000.5, 1])
    expect(setOf('Distance (km),Time', '"1.000,5",60:00').speed).toBe(1000.5)
    expect(setOf('Distance,Time', '"1,000.5",60:00').speed).toBe(1000.5)
  })

  it('reads any other comma as a decimal point', () => {
    expect(['62,5', '62,25', '0,125', '00,500', '1,0000'].map(weightAs))
      .toEqual([62.5, 62.25, 0.125, 0.5, 1])
  })

  it('reads thousands in a small distance unit and three decimals in a large one', () => {
    const minutes = (distance, unit) => setOf('Distance,Distance Unit,Time', `"${distance}",${unit},60:00`).speed
    expect(minutes('1,500', 'm')).toBe(1.5)
    expect(minutes('5,280', 'ft')).toBe(1.6)
    expect(minutes('1,500', 'km')).toBe(1.5)
    expect(minutes('1,500', 'mi')).toBe(2.4)
    expect(minutes('1,500', '')).toBe(1.5)
    expect(setOf('Distance (km),Time', '"1,500",60:00').speed).toBe(1.5)
  })

  it('reads a comma in a body weight as a decimal point, as no body weighs a thousand', () => {
    expect(parse(['Date,Weight', '2026-08-08,"82,500"'])).toMatchObject({ bodyweight: [{ weight: 82.5 }] })
  })
})
