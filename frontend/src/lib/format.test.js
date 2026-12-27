import { describe, it, expect, vi } from 'vitest'
import { barWidth, fmtDur, durPart, fmtLoad, fmtNum, fmtVol, fmtSigned, sentenceCase, exCount, uid, ACCENT_KEYS, fmtSec, fmtElapsed, exLine } from './format.ts'
import { todayISO, isoOf, fmtDate, weekKey, mondayOf, localTZ } from './dates.ts'
import { effortColumn, setLabel, setReading, setsLabel } from './set-label.ts'
import { EXDB } from './exercises.ts'
import { catalogueOf } from './catalogue.ts'

const builtIns = catalogueOf([])

const BARBELL_BENCH = EXDB.find(e => e.bodyPart === 'chest' && e.eq === 'barbell')?.id || '0025'
const CARDIO = EXDB.find(e => e.bodyPart === 'cardio')?.id || '2330'
const BW = EXDB.find(e => e.eq === 'body weight')?.id || '0047'

describe('format utility module', () => {
  describe('dates and ISO strings', () => {
    it('generates valid YYYY-MM-DD for todayISO and isoOf', () => {
      const today = todayISO()
      expect(today).toMatch(/^\d{4}-\d{2}-\d{2}$/)

      const specificDate = new Date(2026, 4, 9)
      expect(isoOf(specificDate)).toBe('2026-05-09')
    })

    it('formats dates consistently', () => {
      const short = fmtDate('2026-08-24', false)
      expect(short).toContain('24')
      expect(short).toContain('Aug')

      const long = fmtDate('2026-08-24', true)
      expect(long).toContain('Mon')
      expect(long).toContain('24')
    })
  })

  describe('durations and numbers', () => {
    it('formats duration in minutes and hours', () => {
      expect(fmtDur(45000)).toBe('0 min')
      expect(fmtDur(120000)).toBe('2 min')
      expect(fmtDur(3600000)).toBe('1h 0m')
      expect(fmtDur(5400000)).toBe('1h 30m')
    })

    it('durPart filters out sub-minute noise', () => {
      expect(durPart(30000)).toEqual([])
      expect(durPart(59999)).toEqual([])
      expect(durPart(60000)).toEqual(['1 min'])
      expect(durPart(120000)).toEqual(['2 min'])
    })

    it('fmtNum and fmtVol format numeric quantities and units', () => {
      expect(fmtNum(60)).toBe('60')
      expect(fmtNum(62.5)).toBe('62.5')
      expect(fmtVol(12000, 'kg')).toContain('12')
      expect(fmtVol(12000, 'kg')).toContain('kg')
    })

    it('fmtNum puts a thousands separator in every count and load', () => {
      expect(fmtNum(1324)).toBe('1,324')
      expect(fmtNum(16910)).toBe('16,910')
      expect(fmtNum(1234.56)).toBe('1,234.6')
      expect(fmtVol(8200, 'kg')).toBe('8,200\u00a0kg')
      expect(fmtVol(8200, 'kg')).not.toMatch(/\d kg/)
    })

    it('exCount formats plural forms correctly', () => {
      expect(exCount(1)).toBe('1 exercise')
      expect(exCount(5)).toBe('5 exercises')
    })
  })

  describe('fmtSigned: the one way a signed figure is written', () => {
    it('writes a loss with the U+2212 minus sign, never a hyphen or an en dash', () => {
      expect(fmtSigned(-0.2)).toBe('−0.2')
      expect(fmtSigned(-15)).toBe('−15')
      expect(fmtSigned(-0.2)).not.toMatch(/[-–]/)
    })

    it('writes a gain with an explicit plus', () => {
      expect(fmtSigned(2.5)).toBe('+2.5')
      expect(fmtSigned(15)).toBe('+15')
    })

    it('gives zero, and anything that rounds to it, no sign at all', () => {
      expect(fmtSigned(0)).toBe('0')
      expect(fmtSigned(-0)).toBe('0')
      expect(fmtSigned(0.04)).toBe('0')
      expect(fmtSigned(-0.04)).toBe('0')
      expect(fmtSigned(-20000, n => fmtVol(n, 'kg'))).toBe('−20,000\u00a0kg')
      expect(fmtSigned(-30000, fmtDur)).toBe('0 min')
    })

    it('keeps the thousands separator and the one-decimal rounding of fmtNum', () => {
      expect(fmtSigned(1250)).toBe('+1,250')
      expect(fmtSigned(-1234.56)).toBe('−1,234.6')
    })

    it('signs whatever the magnitude formatter writes: volume, duration, percent', () => {
      expect(fmtSigned(-2500, n => fmtVol(n, 'kg'))).toBe('−2,500\u00a0kg')
      expect(fmtSigned(-5400000, fmtDur)).toBe('−1h 30m')
      expect(fmtSigned(12, n => fmtNum(n) + '%')).toBe('+12%')
    })

    it('treats junk as zero', () => {
      expect(fmtSigned(undefined)).toBe('0')
      expect(fmtSigned(NaN)).toBe('0')
      expect(fmtSigned(null)).toBe('0')
    })
  })

  describe('sentenceCase: dataset names as labels', () => {
    it('lifts only the first letter, never each word', () => {
      expect(sentenceCase('body weight')).toBe('Body weight')
      expect(sentenceCase('leverage machine')).toBe('Leverage machine')
      expect(sentenceCase('Upper back')).toBe('Upper back')
      expect(sentenceCase('')).toBe('')
      expect(sentenceCase(null)).toBe('')
      expect(sentenceCase(undefined)).toBe('')
    })

    it('keeps the names that are not ordinary words', () => {
      expect(sentenceCase('ez barbell')).toBe('EZ barbell')
      expect(sentenceCase('bosu ball')).toBe('BOSU ball')
      expect(sentenceCase('skierg machine')).toBe('SkiErg machine')
      expect(sentenceCase('cable side bend crunch (bosu ball)')).toBe('Cable side bend crunch (BOSU ball)')
      expect(sentenceCase('ez-bar curl')).toBe('EZ-bar curl')
    })

    it('never capitalises a unit', () => {
      expect(sentenceCase('60 kg')).toBe('60 kg')
      expect(sentenceCase('kg')).toBe('kg')
      expect(sentenceCase('lb')).toBe('lb')
    })
  })

  describe('weekKey ISO calendar week calculations', () => {
    it('computes ISO week keys for dates throughout the year', () => {
      expect(weekKey('2026-01-05')).toBe('2026-2')
      expect(weekKey('2026-08-24')).toBe('2026-35')
      expect(weekKey('2026-12-28')).toBe('2026-53')
    })
  })

  describe('mondayOf', () => {
    it('gives the Monday of the ISO week holding a day, across month and year ends', () => {
      expect(mondayOf('2026-07-01')).toBe('2026-06-29')
      expect(mondayOf('2026-06-29')).toBe('2026-06-29')
      expect(mondayOf('2026-07-05')).toBe('2026-06-29')
      expect(mondayOf('2027-01-01')).toBe('2026-12-28')
    })
  })

  describe('localTZ, uid, and ACCENT_KEYS', () => {
    it('returns a valid IANA timezone string or fallback', () => {
      const tz = localTZ()
      expect(typeof tz).toBe('string')
      expect(tz.length).toBeGreaterThan(0)
    })

    it('uid never repeats, even for ids made in the same millisecond with the same random part', () => {
      vi.spyOn(Date, 'now').mockReturnValue(new Date(2100, 0, 1).getTime())
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      const ids = Array.from({ length: 1000 }, uid)
      vi.restoreAllMocks()
      expect(new Set(ids).size).toBe(1000)
    })

    it('uid made after a reload does not repeat one from before it, even with the same random part', async () => {
      vi.spyOn(Math, 'random').mockReturnValue(0.5)
      const firstIdAt = async time => {
        vi.resetModules()
        vi.spyOn(Date, 'now').mockReturnValue(time)
        const { uid: freshUid } = await import('./format.ts')
        return freshUid()
      }
      const before = await firstIdAt(new Date(2026, 0, 1).getTime())
      const after = await firstIdAt(new Date(2026, 0, 2).getTime())
      vi.restoreAllMocks()
      expect(after).not.toBe(before)
    })

    it('generates unique non-empty random IDs', () => {
      const id1 = uid()
      const id2 = uid()
      expect(id1).not.toBe(id2)
      expect(typeof id1).toBe('string')
    })

    it('names the five accents as keys, never colours', () => {
      expect(ACCENT_KEYS).toEqual(['lime', 'sky', 'violet', 'pink', 'teal'])
    })
  })

  describe('fmtSec time formatting', () => {
    it('formats seconds into mm:ss format', () => {
      expect(fmtSec(0)).toBe('0:00')
      expect(fmtSec(9)).toBe('0:09')
      expect(fmtSec(45)).toBe('0:45')
      expect(fmtSec(90)).toBe('1:30')
      expect(fmtSec(605)).toBe('10:05')
      expect(fmtSec(0.5)).toBe('0:01')
      expect(fmtSec(59.5)).toBe('1:00')
    })

    it('guards against null, negative, and non-numeric inputs', () => {
      expect(fmtSec(-10)).toBe('0:00')
      expect(fmtSec(null)).toBe('0:00')
      expect(fmtSec(undefined)).toBe('0:00')
      expect(fmtSec(NaN)).toBe('0:00')
    })
  })

  describe('fmtElapsed time formatting', () => {
    it('floors elapsed seconds so the clock never shows time that has not passed', () => {
      expect(fmtElapsed(0.5)).toBe('0:00')
      expect(fmtElapsed(59.5)).toBe('0:59')
      expect(fmtElapsed(60.4)).toBe('1:00')
      expect(fmtElapsed(-1)).toBe('0:00')
    })

    it('shows hours once a workout passes an hour', () => {
      expect(fmtElapsed(3599)).toBe('59:59')
      expect(fmtElapsed(3600)).toBe('1:00:00')
      expect(fmtElapsed(98645)).toBe('27:24:05')
    })
  })

  describe('loads', () => {
    it('keeps the quarter kilo in a weight', () => {
      expect(fmtLoad(81.25)).toBe('81.25')
      expect(fmtLoad(1002.5)).toBe('1,002.5')
      expect(fmtLoad(80)).toBe('80')
      expect(fmtVol(81.25, 'kg')).toBe('81.25\u00a0kg')
      expect(setLabel(BARBELL_BENCH, { weight: 81.25, r: 5, done: true }, builtIns)).toBe('81.25×5')
    })

    it('counts one rep in the singular', () => {
      expect(fmtVol(1, 'reps')).toBe('1\u00a0rep')
      expect(fmtVol(2, 'reps')).toBe('2\u00a0reps')
      expect(fmtVol(1, 'kg')).toBe('1\u00a0kg')
    })
  })

  describe('setsLabel', () => {
    const sets = (/** @type {object[]} */ ...rows) => rows.map(row => ({ r: 0, done: true, ...row }))
    const BENCH = { weight: 62.5, r: 10 }

    it('says a repeated set once, with its weight first', () => {
      expect(setsLabel(BARBELL_BENCH, sets(BENCH, BENCH, BENCH, BENCH), builtIns, 'kg')).toBe('62.5 kg, 4 × 10')
      expect(setsLabel(BARBELL_BENCH, sets({ ...BENCH, rir: 2 }, { ...BENCH, rir: 2 }), builtIns, 'kg')).toBe('62.5 kg, 2 × 10 (RIR 2)')
    })

    it('lists every set as soon as one differs, in weight, reps or effort', () => {
      expect(setsLabel(BARBELL_BENCH, sets(BENCH, { ...BENCH, r: 8 }), builtIns, 'kg')).toBe('62.5×10, 62.5×8')
      expect(setsLabel(BARBELL_BENCH, sets(BENCH, { ...BENCH, rir: 1 }), builtIns, 'kg')).toBe('62.5×10, 62.5×10 (RIR 1)')
    })

    it('leaves a single set as it was', () => {
      expect(setsLabel(BARBELL_BENCH, sets(BENCH), builtIns, 'kg')).toBe('62.5×10')
      expect(setsLabel(BARBELL_BENCH, [], builtIns, 'kg')).toBe('')
    })

    it('names a weight only when there is one', () => {
      const body = { id: BW, bodyweight: true }
      expect(setsLabel(BW, sets({ weight: 0, r: 15 }, { weight: 0, r: 15 }), builtIns, 'kg', body)).toBe('2 × 15')
      expect(setsLabel(BW, sets({ weight: 10, r: 8 }, { weight: 10, r: 8 }), builtIns, 'kg', body)).toBe('+10 kg, 2 × 8')
      expect(setsLabel(BW, sets({ sec: 60 }, { sec: 60 }), builtIns, 'kg', { id: BW, mode: 'time' })).toBe('2 × 1:00')
      expect(setsLabel(CARDIO, sets({ min: 20, speed: 10 }, { min: 20, speed: 10 }), builtIns, 'kg')).toBe('2 × 20 min @ 10 km/h')
    })
  })

  describe('setLabel and exLine', () => {
    it('setLabel formats reps, bodyweight, timed, and cardio sets', () => {
      expect(setLabel(BARBELL_BENCH, { weight: 80, r: 10 }, builtIns)).toBe('80×10')
      expect(setLabel(BW, { weight: 0, r: 15 }, builtIns, { bodyweight: true })).toBe('15')
      expect(setLabel(BW, { weight: 10, r: 12 }, builtIns, { bodyweight: true })).toBe('+10 × 12')
      expect(setLabel(BARBELL_BENCH, { sec: 45, weight: 0 }, builtIns, { mode: 'time' })).toBe('0:45')
      expect(setLabel(CARDIO, { min: 20, speed: 10 }, builtIns)).toBe('20 min @ 10 km/h')
    })

    it('setReading spells the unit out for reps, bodyweight, timed and cardio sets', () => {
      const read = (id, set, cfg = null) => setReading(id, set, builtIns, 'kg', cfg).replaceAll('\u00a0', ' ')
      expect(read(BARBELL_BENCH, { weight: 80, r: 10, rir: 2 })).toBe('80 kg × 10')
      expect(read(BW, { weight: 0, r: 15 })).toBe('15 reps')
      expect(read(BW, { weight: 0, r: 1 })).toBe('1 rep')
      expect(read(BW, { weight: 10, r: 12 })).toBe('+10 kg × 12')
      expect(read(BARBELL_BENCH, { sec: 45, weight: 0 }, { mode: 'time' })).toBe('0:45')
      expect(read(BARBELL_BENCH, { sec: 45, weight: 10 }, { mode: 'time' })).toBe('0:45 · 10 kg')
      expect(read(CARDIO, { min: 20, speed: 10 })).toBe('20 min @ 10 km/h')
    })

    it.each([
      ['RIR alone', [{ rir: 2 }, { rir: 0 }], 'RIR', ['2', '0']],
      ['RPE alone, with a dash for a set not rated', [{ rpe: 8.5 }, {}], 'RPE', ['8.5', '—']],
      ['both scales, each cell naming its own', [{ rir: 2 }, { rpe: 8 }, {}], 'Effort', ['RIR 2', 'RPE 8', '—']],
    ])('effortColumn reads %s', (_, rated, head, cells) => {
      const sets = rated.map(effort => ({ weight: 80, r: 10, done: true, ...effort }))
      const column = effortColumn(sets)
      expect(column.head).toBe(head)
      expect(sets.map(column.cell)).toEqual(cells)
    })

    it('effortColumn gives no column when no set is rated', () => {
      expect(effortColumn([{ weight: 80, r: 10, done: true }])).toBeNull()
    })

    it('setLabel reads bodyweight from the Target it is given, not the catalogue', () => {
      expect(setLabel(BW, { weight: 10, r: 12 }, builtIns, { bodyweight: false })).toBe('10×12')
    })

    it('setLabel finds the exercise from its id argument when the Target carries no id', () => {
      expect(setLabel(BW, { weight: 10, r: 12 }, builtIns, { mode: 'reps' })).toBe('+10 × 12')
    })

    it('setLabel appends RIR or RPE effort tags', () => {
      expect(setLabel(BARBELL_BENCH, { weight: 100, r: 5, rir: 2 }, builtIns)).toBe('100×5 (RIR 2)')
      expect(setLabel(BARBELL_BENCH, { weight: 100, r: 5, rpe: 8.5 }, builtIns)).toBe('100×5 (RPE 8.5)')
    })

    it('exLine formats planned routine exercise lines', () => {
      expect(exLine({ sets: 3, reps: 10, weight: 60 }, 'kg', builtIns)).toBe('3 × 10 · 60 kg')
      expect(exLine({ sets: 3, sec: 45, mode: 'time' }, 'kg', builtIns)).toBe('3 × 0:45')
      expect(exLine({ sets: 1, min: 20, speed: 9, mode: 'cardio' }, 'kg', builtIns)).toBe('20 min @ 9 km/h')
      expect(exLine({ sets: 1, min: 20, speed: 0, mode: 'cardio' }, 'kg', builtIns)).toBe('20 min @ 0 km/h')
      expect(exLine({ sets: 1, min: 20, mode: 'cardio' }, 'kg', builtIns)).toBe('20 min @ 8 km/h')
      expect(exLine({ sets: 3, reps: 16, weight: 0, side: true }, 'kg', builtIns)).toBe('3 × 16 · 8/side')
    })

    it('exLine repeats a multi-set cardio line and keeps its own minutes and seconds', () => {
      expect(exLine({ sets: 3, min: 30, speed: 9, mode: 'cardio' }, 'kg', builtIns)).toBe('3 × 30 min @ 9 km/h')
      expect(exLine({ sets: 1, min: 0, speed: 9, mode: 'cardio' }, 'kg', builtIns)).toBe('20 min @ 9 km/h')
      expect(exLine({ sets: 2, sec: 30, mode: 'time' }, 'kg', builtIns)).toBe('2 × 0:30')
      expect(exLine({ sets: 1, sec: 0, mode: 'time' }, 'kg', builtIns)).toBe('1 × 0:45')
    })
  })
})

describe('barWidth', () => {
  it('reads a share of the whole as a whole percent', () => {
    expect(barWidth(1, 4)).toBe('25%')
    expect(barWidth(2, 3)).toBe('67%')
    expect(barWidth(0, 5)).toBe('0%')
  })

  it('stops at a full bar when the value passes the whole', () => {
    expect(barWidth(30, 20)).toBe('100%')
  })
})
