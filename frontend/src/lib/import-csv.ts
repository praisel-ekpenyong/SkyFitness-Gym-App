import { EXDB } from './exercises.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { uid } from './format.ts'
import { readAmount, readDecimal, SET_WEIGHT_CEILING } from './read-number.ts'
import { customExRecord } from './custom-ex-record.ts'
import { readEffort } from './effort-scales.ts'
import { isoOf, parseDay } from './dates.ts'
import { mergeWeighIns, weighInsPreview } from './bodyweight.ts'
import { entryUnit, normalizeWeight, profileUnit, round1 } from './units.ts'
import { sortWorkouts } from './profile/index.ts'
import { isCleanCustomExercise, isGoodWeighIn, isExerciseId, isGoodWorkout, isGoodWorkoutEntry } from './profile/normalize.ts'
import { cleanNote } from './target-config.ts'
import { loggedMode } from './set-row.ts'
import type { Profile, Workout, Entry, SetRow, CustomExercise, WeighIn, Unit } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export interface ParsedWorkoutsImport {
  kind: 'workouts'
  source: string | null
  workouts: Workout[]
  customEx: CustomExercise[]
  matched: number
  matchedSets: number
  created: number
  unmatchedNames: string[]
  sets: number
  skipped: number
  unreadable: number
  warmups: number
  fileUnit: Unit | ''
  mixedUnits: boolean
  converted: boolean
  rpeSets: number
  rirSets: number
  from: string | null
  to: string | null
  error?: undefined
}
export interface ParsedBodyweightImport {
  kind: 'bodyweight'
  source: string | null
  bodyweight: WeighIn[]
  skipped: number
  fileUnit: Unit | ''
  mixedUnits: boolean
  converted: boolean
  from: string
  to: string
  error?: undefined
}
export type DateOrder = 'day first' | 'month first'
interface DateExample { text: string, dayFirst: string, monthFirst: string }
export interface DateOrderQuestion {
  kind: 'dateOrder'
  mixed: boolean
  example: DateExample | null
  readAs: (order: DateOrder) => Exclude<ImportReading, DateOrderQuestion>
  error?: undefined
}
interface ImportError { error: 'empty' | 'unrecognised', kind?: undefined }
export type ImportReading = ParsedWorkoutsImport | ParsedBodyweightImport | DateOrderQuestion | ImportError

export function parseCSV(text: string): string[][] {
  const rows = []
  let row = [], field = '', quoted = false
  const s = String(text).replace(/^\uFEFF/, '')
  for (let i = 0; i < s.length; i++) {
    const c = s[i]
    if (quoted) {
      if (c === '"') { if (s[i + 1] === '"') { field += '"'; i++ } else quoted = false }
      else field += c
    } else if (c === '"') quoted = true
    else if (c === ',') { row.push(field); field = '' }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++
      row.push(field); field = ''
      if (row.some(x => x !== '')) rows.push(row)
      row = []
    } else field += c
  }
  row.push(field)
  if (row.some(x => x !== '')) rows.push(row)
  return rows
}

const norm = (h: string): string => h.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

const COLUMNS: Array<[string, string[]]> = [
  ['exercise', ['exercise', 'exercise name', 'exercise title']],
  ['date', ['date', 'workout date']],
  ['startTime', ['start time']],
  ['endTime', ['end time']],
  ['workoutName', ['workout name', 'title']],
  ['category', ['category', 'body part', 'muscle group']],
  ['weightKg', ['weight kg']],
  ['weightLb', ['weight lbs', 'weight lb']],
  ['weight', ['weight']],
  ['weightUnit', ['weight unit', 'unit']],
  ['reps', ['reps', 'repetitions']],
  ['rpe', ['rpe', 'rpe rating']],
  ['rir', ['rir', 'reps in reserve']],
  ['distanceKm', ['distance km']],
  ['distance', ['distance']],
  ['distanceUnit', ['distance unit']],
  ['seconds', ['seconds', 'duration seconds']],
  ['time', ['time', 'duration']],
  ['setType', ['set type']],
  ['note', ['exercise notes', 'exercise note', 'comment', 'comments', 'notes', 'note']],
]

function mapHeader(header: string[]): Record<string, number> {
  const map: Record<string, number> = {}
  header.forEach((h, i) => {
    const n = norm(h)
    for (const [field, names] of COLUMNS) {
      if (map[field] === undefined && names.includes(n)) { map[field] = i; return }
    }
  })
  return map
}

type Cell = (field: string) => string
const cellsOf = (row: string[], map: Record<string, number>): Cell => field => (map[field] === undefined ? '' : String(row[map[field]] ?? '').trim())

const SUFFIXED = /^(.*[\d.])\s*([a-z]+)$/i
const withSuffix = (text: string): [string, string] => {
  const m = SUFFIXED.exec(text)
  return m ? [m[1], m[2].toLowerCase()] : [text, '']
}

function valueOf(text: string, units: string[], read: (digits: string) => number | null = readAmount): number | null {
  if (!text) return 0
  const [digits, suffix] = withSuffix(text)
  return suffix && !units.includes(suffix) ? null : read(digits)
}

const WEIGHT_UNITS = new Map<string, Unit>([['kg', 'kg'], ['kgs', 'kg'], ['lb', 'lb'], ['lbs', 'lb']])

function statedWeight(cell: Cell): { text: string, stated: Unit | '' } {
  const inKg = cell('weightKg')
  if (inKg) return { text: inKg, stated: 'kg' }
  const inLb = cell('weightLb')
  if (inLb) return { text: inLb, stated: 'lb' }
  const named = cell('weightUnit').toLowerCase()
  return { text: cell('weight'), stated: named.startsWith('lb') ? 'lb' : named.startsWith('kg') ? 'kg' : '' }
}

function weightOf(cell: Cell, read: (digits: string) => number | null): { w: number, unit: Unit | '', unread: number } {
  const { text, stated } = statedWeight(cell)
  if (!text) return { w: 0, unit: stated, unread: 0 }
  const [digits, suffix] = withSuffix(text)
  const own = WEIGHT_UNITS.get(suffix) ?? ''
  const clash = suffix !== '' && (!own || (stated !== '' && own !== stated))
  const w = clash ? null : read(digits)
  return { w: w ?? 0, unit: stated || (w === null ? '' : own), unread: w === null ? 1 : 0 }
}

export function detectSource(header: string[]): string | null {
  const h = header.map(norm)
  if (h.includes('exercise title') && h.includes('set index')) return 'Hevy'
  if (h.includes('exercise name') && h.includes('set order')) return 'Strong'
  if (h.includes('exercise') && h.includes('kind')) return 'FitNotes (iOS)'
  if (h.includes('exercise') && h.includes('weight unit')) return 'FitNotes'
  if (h.includes('exercise') && h.includes('category')) return 'FitNotes'
  return null
}

const SYN: Array<[RegExp, string]> = [
  [/\bbb\b/g, 'barbell'], [/\bdb\b/g, 'dumbbell'], [/\bkb\b/g, 'kettlebell'],
  [/\bohp\b/g, 'overhead press'], [/\bbw\b/g, 'body weight'], [/\bbodyweight\b/g, 'body weight'],
  [/\bmachine\b/g, 'lever'], [/\bsmith machine\b/g, 'smith'], [/\bez bar\b/g, 'ez barbell'],
  [/\bpull ups?\b/g, 'pull up'], [/\bchin ups?\b/g, 'chin up'], [/\bpush ups?\b/g, 'push up'],
  [/\bsit ups?\b/g, 'sit up'], [/\bdips?\b/g, 'dip'], [/\braises?\b/g, 'raise'],
  [/\bcurls?\b/g, 'curl'], [/\bpresses\b/g, 'press'], [/\bextensions?\b/g, 'extension'],
  [/\bcables?\b/g, 'cable'], [/\bseated\b/g, 'seated'], [/\bassisted\b/g, 'assisted'],
]
const FILLER = new Set(['the', 'a', 'with', 'and', 'v', 'variation', 'version', 'pulley', 'weighted'])

function wordsOf(name: string): string[] {
  let k = String(name || '').toLowerCase()
    .replace(/[()[\]]/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
  SYN.forEach(([re, to]) => { k = k.replace(re, to) })
  return k.split(' ').filter(w => w && !FILLER.has(w))
}
const normalizedExerciseName = (name: string): string => String(name || '').trim().toLowerCase().replace(/\s+/g, ' ')

function keyOf(name: string): string {
  const unread = /(?![a-z0-9])[\p{L}\p{M}\p{N}]/u.test(String(name || '').toLowerCase())
  const words = wordsOf(name).sort().join(' ')
  return unread || !words ? normalizedExerciseName(name).normalize() : words
}
const OTHER_SCRIPT = /(?!\p{Script=Latin})\p{L}/u

let INDEX: { exact: Map<string, string>, all: Array<{ id: string, set: Set<string>, n: number }> } | null = null
function buildIndex() {
  if (INDEX) return INDEX
  INDEX = { exact: new Map(), all: [] }
  EXDB.forEach(e => {
    const w = wordsOf(e.name)
    const k = w.slice().sort().join(' ')
    if (INDEX && !INDEX.exact.has(k)) INDEX.exact.set(k, e.id)
    INDEX?.all.push({ id: e.id, set: new Set(w), n: w.length })
  })
  return INDEX
}

const ALIAS_EX: Record<string, string> = {
  'bench press': '0025', 'barbell bench press': '0025', 'flat bench press': '0025',
  'incline bench press': '0047', 'decline bench press': '0033',
  'close grip bench press': '0030', 'close-grip bench press': '0030',
  squat: '0043', 'back squat': '0043', 'barbell squat': '0043', 'front squat': '0042',
  deadlift: '0032', 'romanian deadlift': '0085', rdl: '0085', 'sumo deadlift': '0117',
  'lat pulldown': '2330', 'lat pull down': '2330', pulldown: '2330',
  shrug: '0095', shrugs: '0095',
  'overhead press': '0091', 'military press': '0091', 'shoulder press': '0091', ohp: '0091',
  'barbell row': '0027', 'bent over row': '0027', 'bent-over row': '0027',
  'dumbbell row': '0292', 'one arm dumbbell row': '0292',
  'leg curl': '0586', 'lying leg curl': '0586', 'seated leg curl': '0586',
  'leg press': '0739', 'leg extension': '0585',
  'calf raise': '1372', 'standing calf raise': '1372', 'seated calf raise': '0088',
  'lateral raise': '0334', 'side raise': '0334', 'reverse fly': '0348', 'rear delt fly': '0348',
  'bicep curl': '0294', 'biceps curl': '0294', 'dumbbell curl': '0294',
  'preacher curl': '0070', 'barbell curl': '0031',
  'tricep pushdown': '0241', 'triceps pushdown': '0241', pushdown: '0241',
  skullcrusher: '0060', 'skull crusher': '0060', 'lying triceps extension': '0061',
  lunge: '0054', lunges: '0054', 'cable crossover': '1269', 'cable cross over': '1269',
  'goblet squat': '1760', 'dumbbell goblet squat': '1760', 'kettlebell goblet squat': '0534',
  treadmill: '3666', 'treadmill walk': '3666', 'treadmill run': '3666',
  cycling: '2331', 'cross trainer': '2331', elliptical: '2141',
  'stationary bike': '2138', 'exercise bike': '2138', 'stepmill': '2311',
  'pallof press': '0979', 'cable pallof press': '0979', 'vertical pallof press': '1015',
  'cable core pallof press': '0979', 'core pallof press': '0979',
}

let ALIAS_IDX: Map<string, string> | null = null
const aliasIndex = () => {
  if (!ALIAS_IDX) {
    ALIAS_IDX = new Map()
    for (const k in ALIAS_EX) ALIAS_IDX.set(wordsOf(k).sort().join(' '), ALIAS_EX[k])
  }
  return ALIAS_IDX
}

function matchExercise(name: string, catalogue: Catalogue): string | null {
  const idx = buildIndex()
  const w = wordsOf(name)
  if (!w.length || OTHER_SCRIPT.test(name)) return null
  const sorted = w.slice().sort().join(' ')
  const aliased = aliasIndex().get(sorted)
  if (aliased && catalogue.has(aliased)) return aliased
  const exact = idx.exact.get(sorted)
  if (exact) return exact
  const q = new Set(w)
  let best: string | null = null, bestExtra = Infinity, ties = 0
  for (const c of idx.all) {
    let ok = true
    for (const word of q) if (!c.set.has(word)) { ok = false; break }
    if (!ok) continue
    const extra = c.n - q.size
    if (extra > 2) continue
    if (extra < bestExtra) { best = c.id; bestExtra = extra; ties = 1 }
    else if (extra === bestExtra) ties++
  }
  return ties === 1 ? best : null
}

const CATEGORY_BP = new Map(Object.entries({
  chest: 'chest', back: 'back', lats: 'back', shoulders: 'shoulders', delts: 'shoulders',
  legs: 'upper legs', quads: 'upper legs', hamstrings: 'upper legs', glutes: 'upper legs',
  calves: 'lower legs', abs: 'waist', core: 'waist', obliques: 'waist',
  arms: 'upper arms', biceps: 'upper arms', triceps: 'upper arms', forearms: 'lower arms',
  cardio: 'cardio', 'full body': 'upper legs', olympic: 'upper legs', neck: 'neck',
}))

const setWeight = (digits: string): number | null => readAmount(digits, SET_WEIGHT_CEILING)
const effortNum = (raw: string, kind: 'rir' | 'rpe'): number | null => {
  const n = readEffort(raw, kind)
  return n === null ? null : Math.round(n * 100) / 100
}
const dayKey = (y: number | string, m: number | string, d: number | string): string | null => {
  const date = new Date(+y, +m - 1, +d)
  return date.getMonth() === +m - 1 && date.getDate() === +d ? isoOf(date) : null
}
const dayAndTime = (d: string | null, t: number | null) => (d ? { d, t } : null)
const MON: Record<string, number> = { jan: 1, feb: 2, mar: 3, apr: 4, may: 5, jun: 6, jul: 7, aug: 8, sep: 9, oct: 10, nov: 11, dec: 12 }

const NUMERIC_DATE = /^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[, ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/

interface DayReadings { text: string, dayFirst: string | null, monthFirst: string | null }

const bothWays = (text: string, read: (order: DateOrder) => When | null = order => parseWhen(text, order)): DayReadings =>
  ({ text, dayFirst: read('day first')?.d ?? null, monthFirst: read('month first')?.d ?? null })

function ordersIn(readings: DayReadings[]) {
  const settled = new Set<DateOrder>()
  let example: DateExample | null = null
  for (const { text, dayFirst, monthFirst } of readings) {
    if (dayFirst === monthFirst) continue
    if (!monthFirst) settled.add('day first')
    else if (!dayFirst) settled.add('month first')
    else example ??= { text: text.split(/[, ]/)[0], dayFirst, monthFirst }
  }
  return { settled, example }
}

function readInOneOrder<T>(imported: DayReadings[], everyDate: string[], readAs: (order: DateOrder) => T) {
  const { settled, example } = ordersIn(imported)
  const mixed = settled.size > 1
  const orders = [...(settled.size ? settled : ordersIn(everyDate.map(date => bothWays(date))).settled)]
  if (mixed || (example && orders.length !== 1)) return { kind: 'dateOrder' as const, mixed, example, readAs }
  return readAs(orders.length === 1 ? orders[0] : 'day first')
}

export function parseWhen(s: string, order: DateOrder): { d: string, t: number | null } | null {
  const v = String(s || '').trim()
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) return dayAndTime(dayKey(m[1], m[2], m[3]), hm(m[4], m[5], m[6]))
  m = v.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m && MON[m[2].toLowerCase()]) return dayAndTime(dayKey(m[3], MON[m[2].toLowerCase()], m[1]), hm(m[4], m[5], m[6]))
  m = v.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m && MON[m[1].toLowerCase()]) return dayAndTime(dayKey(m[3], MON[m[1].toLowerCase()], m[2]), hm(m[4], m[5], m[6]))
  m = v.match(NUMERIC_DATE)
  if (m) {
    const [, a, b, y] = m
    return dayAndTime(order === 'day first' ? dayKey(y, b, a) : dayKey(y, a, b), hm(m[4], m[5], m[6]))
  }
  return null
}
const hm = (h: string | undefined, mi: string | undefined, sec: string | undefined): number | null => (h === undefined ? null : (parseInt(h, 10) || 0) * 3600000 + (parseInt(mi ?? '', 10) || 0) * 60000 + (parseInt(sec ?? '', 10) || 0) * 1000)

const CLOCK = /^(\d+):(\d{1,2})(?::(\d{1,2}(?:\.\d+)?))?$/
const SPAN = /^(?:(\d+(?:[.,]\d+)?)\s*h(?:rs?|ours?)?)?\s*(?:(\d+(?:[.,]\d+)?)\s*m(?:ins?|inutes?)?)?\s*(?:(\d+(?:[.,]\d+)?)\s*s(?:ecs?|econds?)?)?$/i

function unsignedSeconds(s: string): number | null {
  const clock = CLOCK.exec(s)
  if (clock) {
    const [, a, b, c] = clock
    return c === undefined ? +a * 60 + +b : +a * 3600 + +b * 60 + +c
  }
  const span = SPAN.exec(s)
  const [, h, m, sec] = span ?? []
  if (h || m || sec) return (readDecimal(h ?? '0') ?? 0) * 3600 + (readDecimal(m ?? '0') ?? 0) * 60 + (readDecimal(sec ?? '0') ?? 0)
  const minutes = readAmount(s)
  return minutes === null ? null : minutes * 60
}

function toSeconds(text: string): number | null {
  if (!text) return 0
  const seconds = unsignedSeconds(text.replace(/^[+-]\s*/, ''))
  return seconds !== null && text.startsWith('-') ? -seconds : seconds
}
const toMinutes = (seconds: number): number => Math.round(seconds / 60 * 10) / 10

const KM = new Map(Object.entries({ m: 0.001, km: 1, cm: 0.00001, in: 0.0000254, ft: 0.0003048, yd: 0.0009144, mi: 1.609344 }))
const SMALL_UNITS = new Set(['m', 'cm', 'in', 'ft', 'yd'])

function kmOf(cell: Cell): number | null {
  const inKm = cell('distanceKm')
  if (inKm) return valueOf(inKm, ['km'], readDecimal)
  const stated = cell('distanceUnit').toLowerCase()
  const text = cell('distance')
  const [, suffix] = withSuffix(text)
  const from = stated || (KM.has(suffix) ? suffix : 'km')
  const value = valueOf(text, [from], SMALL_UNITS.has(from) ? readAmount : readDecimal)
  return value === null ? null : value * (KM.get(from) ?? 1)
}

function remember<T>(cache: Map<string, T>, key: string, find: () => T): T {
  const known = cache.get(key)
  if (known !== undefined) return known
  const found = find()
  cache.set(key, found)
  return found
}

type When = NonNullable<ReturnType<typeof parseWhen>>
type ReadSet = SetRow & { u?: Unit | '' }

interface ImportedRow {
  name: string
  when: When
  end: number | null
  workoutName: string
  note: string | undefined
  category: string
  mode: ReturnType<typeof loggedMode>
  set: ReadSet
}
interface RowReading { unit: Unit | '', unreadable: number, row: ImportedRow | null }
interface PlacedRow { id: string, row: ImportedRow }
interface WorkoutGroup {
  d: string
  name: string
  start: number | null
  end: number | null
  ex: Map<string, ReadSet[]>
  exNotes: Map<string, string>
}

const clockOf = (value: string): number | null => (parseWhen(value, 'day first') ?? parseWhen(value, 'month first'))?.t ?? null

function whenOf(cell: Cell, dateCol: string, order: DateOrder): When | null {
  const when = parseWhen(cell(dateCol), order)
  if (dateCol !== 'date') return when
  const startValue = cell('startTime')
  const explicitStart = parseWhen(startValue, order)
  if (explicitStart?.t != null) return explicitStart
  return startValue ? parseWhen(`${cell('date')} ${startValue}`, order) || when : when
}

function measuresOf(cell: Cell) {
  const { w, unit, unread } = weightOf(cell, setWeight)
  const secsRead = valueOf(cell('seconds'), ['s', 'sec', 'secs', 'seconds'])
  const repsRead = valueOf(cell('reps'), ['rep', 'reps'])
  const timeRead = toSeconds(cell('time'))
  const kmRead = kmOf(cell)
  const secs = secsRead ?? 0
  const reps = repsRead ?? 0
  const time = timeRead ?? 0
  return {
    w, unit,
    reps: reps < 0 ? reps : Math.round(reps),
    mins: toMinutes(secs > 0 ? secs : time),
    durationSec: secs > 0 ? secs : time,
    km: kmRead ?? 0,
    unreadable: unread + [secsRead, repsRead, timeRead, kmRead].filter(value => value === null).length,
  }
}

type Measures = ReturnType<typeof measuresOf>

const hasUsableNumbers = ({ w, reps, mins, km }: Measures): boolean => !(w < 0 || reps < 0 || (km > 0 && mins < 0) || Math.max(w, reps, mins, km) <= 0)

function effortOfRow(cell: Cell): Pick<SetRow, 'rir' | 'rpe'> {
  const rir = effortNum(cell('rir'), 'rir')
  if (rir != null) return { rir }
  const rpe = effortNum(cell('rpe'), 'rpe')
  return rpe != null ? { rpe } : {}
}

function setFrom({ w, unit, reps, mins, durationSec, km }: Measures, cell: Cell): { mode: ImportedRow['mode'], set: ReadSet } {
  const speed = km > 0 && mins > 0 ? Math.round(km / (mins / 60) * 10) / 10 : 0
  const mode = loggedMode({
    ...(km > 0 ? { min: mins || 0, speed } : {}),
    ...(reps ? { r: reps } : durationSec > 0 ? { sec: durationSec } : {}),
  })
  const phase: Pick<SetRow, 'phase'> = /warm/i.test(cell('setType')) ? { phase: 'warmup' } : {}
  if (mode === 'cardio') return { mode, set: { min: mins || 0, speed, done: true, ...phase } }
  if (mode === 'time') return { mode, set: { sec: durationSec, weight: w, done: true, u: unit, ...phase } }
  return { mode, set: { weight: w, r: reps || 0, done: true, u: unit, ...phase, ...effortOfRow(cell) } }
}

function readRow(cell: Cell, dateCol: string, order: DateOrder): RowReading | null {
  const name = cell('exercise')
  const when = whenOf(cell, dateCol, order)
  if (!name || !when) return null
  const measures = measuresOf(cell)
  const { unit, unreadable } = measures
  if (!hasUsableNumbers(measures)) return { unit, unreadable, row: null }
  const { mode, set } = setFrom(measures, cell)
  return {
    unit, unreadable,
    row: {
      name, when, mode, set,
      end: clockOf(cell('endTime')),
      workoutName: cell('workoutName'),
      note: cleanNote(cell('note')),
      category: cell('category'),
    },
  }
}

const customFor = ({ name, category, mode }: ImportedRow): CustomExercise => customExRecord({
  id: 'im' + uid(), name: name.toLowerCase(), tg: '', desc: '',
  bodyPart: CATEGORY_BP.get(category.toLowerCase()) || (mode === 'cardio' ? 'cardio' : 'upper legs'),
})

function customExercisesByName(catalogue: Catalogue) {
  const exact: Map<string, string> = new Map()
  const sameWords: Map<string, string> = new Map()
  for (const { id, name, custom, eq } of catalogue.all()) {
    if (!custom && eq !== 'custom') continue
    exact.set(normalizedExerciseName(name), id)
    if (!sameWords.has(keyOf(name))) sameWords.set(keyOf(name), id)
  }
  return { exact, sameWords }
}

function placeRows(rows: ImportedRow[], catalogue: Catalogue) {
  const resolved: Map<string, string | null> = new Map()
  const created: Map<string, CustomExercise> = new Map()
  const unmatched: Set<string> = new Set()
  const customs = customExercisesByName(catalogue)
  const matched: Set<string> = new Set()
  const placed: PlacedRow[] = []
  let matchedSets = 0

  for (const row of rows) {
    const key = keyOf(row.name)
    const known = customs.exact.get(normalizedExerciseName(row.name))
      ?? remember(resolved, key, () => matchExercise(row.name, catalogue) ?? customs.sameWords.get(key) ?? null)
    if (known && !isExerciseId(known)) continue
    if (known) {
      matched.add(known)
      matchedSets++
      placed.push({ id: known, row })
      continue
    }
    const custom = remember(created, key, () => {
      unmatched.add(row.name)
      return customFor(row)
    })
    placed.push({ id: custom.id, row })
  }

  return {
    placed, matchedSets,
    matched: matched.size,
    customEx: [...created.values()],
    unmatchedNames: [...unmatched].sort(),
  }
}

function groupKeyOf({ when, workoutName }: ImportedRow): string {
  if (when.t != null) return `${when.d}\u0000time:${when.t}`
  return workoutName
    ? `${when.d}\u0000name:${workoutName.trim().toLowerCase().replace(/\s+/g, ' ')}`
    : `${when.d}\u0000date`
}

function addToGroup(group: WorkoutGroup, { id, row }: PlacedRow): void {
  if (row.note) group.exNotes.set(id, row.note)
  if (!group.name) group.name = row.workoutName
  if (row.end != null) group.end = row.end
  const sets = group.ex.get(id)
  if (sets) sets.push(row.set)
  else group.ex.set(id, [row.set])
}

function groupRows(placed: PlacedRow[]): WorkoutGroup[] {
  const groups: Map<string, WorkoutGroup> = new Map()
  for (const item of placed) {
    const { when, workoutName } = item.row
    const group = remember(groups, groupKeyOf(item.row), () => ({
      d: when.d, name: workoutName, start: when.t, end: null, ex: new Map<string, ReadSet[]>(), exNotes: new Map<string, string>(),
    }))
    addToGroup(group, item)
  }
  return [...groups.values()]
}

function unitsOf(readings: RowReading[]): { fileUnit: Unit | '', mixedUnits: boolean } {
  const units = new Set(readings.map(reading => reading.unit).filter(unit => unit !== ''))
  const mixedUnits = units.size > 1
  const [fileUnit = ''] = mixedUnits ? [] : units
  return { fileUnit, mixedUnits }
}

const inUnit = ({ u, ...set }: ReadSet, fileUnit: Unit | '', unit: Unit): SetRow => {
  const from = u || fileUnit
  if (set.weight === undefined || !from || from === unit) return set
  return { ...set, weight: normalizeWeight(set.weight, from, unit) }
}

function workoutOf(group: WorkoutGroup, fileUnit: Unit | '', unit: Unit): Workout {
  const entries: Entry[] = [...group.ex].map(([id, sets]) => {
    const note = group.exNotes.get(id)
    return { id, sets: sets.map(set => inUnit(set, fileUnit, unit)), target: null, ...(note ? { notes: note } : {}) }
  })
  const midnight = new Date(parseDay(group.d).setHours(0, 0, 0, 0)).getTime()
  const start = group.start != null ? midnight + group.start : parseDay(group.d).getTime()
  const end = group.end != null ? midnight + group.end : start
  return {
    id: 'iw' + uid(), date: group.d, start, end: end > start ? end : start,
    routineId: null, name: group.name || 'Imported', bw: null, entries,
  }
}

function workoutsImport(readings: RowReading[], lines: number, source: string | null, catalogue: Catalogue, unit: Unit): ParsedWorkoutsImport {
  const { placed, ...exercises } = placeRows(readings.map(reading => reading.row).filter(row => row !== null), catalogue)
  const { fileUnit, mixedUnits } = unitsOf(readings)
  const workouts = groupRows(placed)
    .map(group => workoutOf(group, fileUnit, unit))
    .toSorted((a, b) => a.date.localeCompare(b.date) || a.start - b.start)
  const sets = placed.map(item => item.row.set)

  return {
    kind: 'workouts', source, workouts, ...exercises,
    created: exercises.customEx.length,
    sets: sets.length, skipped: lines - sets.length,
    unreadable: readings.reduce((sum, reading) => sum + reading.unreadable, 0),
    warmups: sets.filter(set => set.phase === 'warmup').length,
    fileUnit, mixedUnits, converted: mixedUnits || (!!fileUnit && fileUnit !== unit),
    rpeSets: sets.filter(set => set.rpe != null).length,
    rirSets: sets.filter(set => set.rir != null).length,
    from: workouts[0]?.date ?? null, to: workouts.at(-1)?.date ?? null,
  }
}

const dayTextOf = (cell: Cell, dateCol: string): string => (parseWhen(cell('startTime'), 'day first')?.t != null ? cell('startTime') : cell(dateCol))
const isUsableLift = (cell: Cell): boolean => !!cell('exercise') && hasUsableNumbers(measuresOf(cell))
const isUsableWeighIn = (cell: Cell): boolean => weightOf(cell, readDecimal).w > 0

function parseWorkoutCSV(text: string, catalogue: Catalogue, { unit = 'kg' }: { unit?: Unit } = {}): ParsedWorkoutsImport | DateOrderQuestion | ImportError {
  const [header, ...lines] = parseCSV(text)
  if (!lines.length) return { error: 'empty' }
  const map = mapHeader(header)
  const dateCol = map.date !== undefined ? 'date' : map.startTime !== undefined ? 'startTime' : null
  if (!dateCol || map.exercise === undefined) return { error: 'unrecognised' }

  const cellsByRow = lines.map(cells => cellsOf(cells, map))
  const imported = cellsByRow.filter(isUsableLift).map(cell => bothWays(dayTextOf(cell, dateCol), order => whenOf(cell, dateCol, order)))
  const everyDate = cellsByRow.flatMap(cell => [cell('date'), cell('startTime'), cell('endTime')])
  return readInOneOrder(imported, everyDate, order => {
    const readings = cellsByRow.map(cell => readRow(cell, dateCol, order)).filter(reading => reading !== null)
    return workoutsImport(readings, lines.length, detectSource(header), catalogue, unit)
  })
}

interface RawWeighIn { w: number, t: number | null, unit: Unit | '' }

function finishBodyweight(out: Map<string, RawWeighIn>, unit: Unit, source: string | null, skipped: number): ParsedBodyweightImport | { error: 'unrecognised', kind?: undefined } {
  const units = new Set([...out.values()].map(item => item.unit).filter(u => u !== ''))
  const mixedUnits = units.size > 1
  const [fileUnit = ''] = mixedUnits ? [] : units
  const bodyweight = [...out].toSorted(([a], [b]) => a.localeCompare(b)).map(([d, item]) => ({
    date: d, weight: round1(normalizeWeight(item.w, item.unit || fileUnit || unit, unit)), t: item.t || parseDay(d).getTime(),
  })).filter(isGoodWeighIn)
  if (!bodyweight.length) return { error: 'unrecognised' }
  return {
    kind: 'bodyweight', source, bodyweight, skipped: skipped + out.size - bodyweight.length,
    fileUnit, mixedUnits, converted: mixedUnits || (!!fileUnit && fileUnit !== unit),
    from: bodyweight[0].date, to: bodyweight[bodyweight.length - 1].date,
  }
}

export function createAppleHealthBodyweightParser({ unit = 'kg' }: { unit?: Unit } = {}): { write: (chunk: string) => void, finish: () => ParsedBodyweightImport | { error: 'unrecognised', kind?: undefined } } {
  const out: Map<string, RawWeighIn> = new Map()
  let tag: string | null = null
  let quote = ''
  let skipMarker = ''
  let skipTail = ''
  const elements: string[] = []
  let finished = false
  let skipped = 0

  const inspectTag = (value: string) => {
    if (value.startsWith('<?') || value.startsWith('<!')) return null
    const closing = value.match(/^<\/([A-Za-z_][\w:.-]*)\s*>$/)
    if (closing) {
      if (elements.pop() !== closing[1]) throw new SyntaxError('Malformed Apple Health XML')
      return null
    }
    const opening = value.match(/^<([A-Za-z_][\w:.-]*)(?:\s+[\s\S]*?)?\s*\/?>$/)
    if (!opening) throw new SyntaxError('Malformed Apple Health XML')
    const name = opening[1]
    const selfClosing = /\/\s*>$/.test(value)
    if (!selfClosing) elements.push(name)
    return { name, selfClosing }
  }

  const attributesOf = (value: string): Record<string, string> => {
    const attrs: Record<string, string> = {}
    const attrPattern = /(?:^|\s)([A-Za-z_:][\w:.-]*)\s*=\s*(?:"([^"]*)"|'([^']*)')/g
    let match
    while ((match = attrPattern.exec(value))) attrs[match[1]] = match[2] ?? match[3]
    return attrs
  }

  const bodyMassOf = (attrs: Record<string, string>) => {
    if (!/^[\d.]+$/.test(attrs.value || '')) return null
    const date = attrs.startDate || attrs.creationDate
    if (!date) return null
    const when = parseWhen(date, 'day first')
    const w = (readDecimal(attrs.value) ?? 0)
    if (!when || !(w > 0)) return null
    return {
      d: when.d,
      w,
      t: new Date(date).getTime() || null,
      unit: attrs.unit,
    }
  }

  const consumeTag = (value: string) => {
    const info = inspectTag(value)
    if (!info || info.name !== 'Record') return
    const attrs = attributesOf(value)
    if (attrs.type !== 'HKQuantityTypeIdentifierBodyMass') return
    const record = bodyMassOf(attrs)
    if (!record) { skipped++; return }
    out.set(record.d, { w: record.w, t: record.t, unit: !record.unit ? '' : /lb/i.test(record.unit) ? 'lb' : 'kg' })
  }

  return {
    write(chunk: string) {
      if (finished) throw new Error('Apple Health parser is already finished')
      for (const char of String(chunk)) {
        if (skipMarker) {
          skipTail = (skipTail + char).slice(-skipMarker.length)
          if (skipTail === skipMarker) { skipMarker = ''; skipTail = '' }
          continue
        }
        if (tag === null) {
          if (char === '<') tag = '<'
          continue
        }
        tag += char
        if (tag === '<!--') { tag = null; skipMarker = '-->'; continue }
        if (tag === '<![CDATA[') { tag = null; skipMarker = ']]>'; continue }
        if (quote) {
          if (char === quote) quote = ''
        } else if (char === '"' || char === "'") quote = char
        else if (char === '>') {
          consumeTag(tag)
          tag = null
        }
      }
    },
    finish() {
      if (finished) throw new Error('Apple Health parser is already finished')
      finished = true
      if (tag !== null || skipMarker || elements.length) throw new SyntaxError('Malformed Apple Health XML')
      return finishBodyweight(out, unit, 'Apple Health', skipped)
    },
  }
}

function weighInsImport(cellsByRow: Cell[], dateCol: string, order: DateOrder, unit: Unit): ReturnType<typeof finishBodyweight> {
  const out: Map<string, RawWeighIn> = new Map()
  let skipped = 0
  for (const cell of cellsByRow) {
    const when = parseWhen(cell(dateCol), order)
    const { w, unit: rowUnit } = weightOf(cell, readDecimal)
    if (!when || !(w > 0)) { skipped++; continue }
    const t = when.t != null
      ? new Date(parseDay(when.d).setHours(0, 0, 0, 0)).getTime() + when.t
      : parseDay(when.d).getTime()
    out.set(when.d, { w, t, unit: rowUnit })
  }
  return finishBodyweight(out, unit, null, skipped)
}

function parseBodyweight(text: string, { unit = 'kg' }: { unit?: Unit } = {}): ParsedBodyweightImport | DateOrderQuestion | ImportError {
  const s = String(text)
  if (s.includes('HKQuantityTypeIdentifierBodyMass')) {
    const parser = createAppleHealthBodyweightParser({ unit })
    parser.write(s)
    return parser.finish()
  }

  const rows = parseCSV(s)
  if (rows.length < 2) return { error: 'empty' }
  const [header, ...lines] = rows
  const map = mapHeader(header)
  const dateCol = map.date !== undefined ? 'date' : 'startTime'
  if ((map.weightKg ?? map.weightLb ?? map.weight) === undefined || map[dateCol] === undefined) return { error: 'unrecognised' }
  const cellsByRow = lines.map(cells => cellsOf(cells, map))
  const imported = cellsByRow.filter(isUsableWeighIn).map(cell => bothWays(cell(dateCol)))
  return readInOneOrder(imported, cellsByRow.map(cell => cell(dateCol)), order => weighInsImport(cellsByRow, dateCol, order, unit))
}

export function parseImport(text: string, catalogue: Catalogue, opts?: { unit?: Unit }): ImportReading {
  const s = String(text)
  if (s.includes('HKQuantityTypeIdentifier')) return parseBodyweight(s, opts)
  const asWorkouts = parseWorkoutCSV(s, catalogue, opts)
  if (!asWorkouts.error) return asWorkouts
  const asWeights = parseBodyweight(s, opts)
  return asWeights.error ? asWorkouts : asWeights
}

const LOAD_KEYS = new Set(['unit', 'weight'])

const withoutLoads = (value: unknown, workout: boolean = false): unknown => {
  if (Array.isArray(value)) return value.map(item => withoutLoads(item))
  if (!value || typeof value !== 'object') return value
  const record = value as Record<string, unknown>
  return Object.fromEntries(Object.keys(record).toSorted()
    .filter(key => !LOAD_KEYS.has(key) && !(workout && key === 'id'))
    .map(key => [key, withoutLoads(record[key])]))
}

interface Load { weight: number, unit: Unit }

const loadsOf = (workout: Workout, fallback: Unit): Load[] => (workout.entries || []).flatMap(entry => (entry.sets || [])
  .map(set => ({ weight: set.weight ?? 0, unit: set.unit ?? entryUnit(entry, workout, fallback) })))

const sameLoad = (a: Load, b: Load): boolean => normalizeWeight(a.weight, a.unit, b.unit) === b.weight
  || normalizeWeight(b.weight, b.unit, a.unit) === a.weight

const freshWorkouts = (state: Profile, parsed: ParsedWorkoutsImport): Workout[] => {
  const unit = profileUnit(state)
  const namesNoUnit = !parsed.fileUnit && !parsed.mixedUnits
  const have: Map<string, Load[][]> = new Map()
  const addIfNew: (workout: Workout) => boolean = workout => {
    const key = JSON.stringify(withoutLoads(workout, true))
    const loads = loadsOf(workout, unit)
    const seen = have.get(key) ?? []
    const known = seen.some(other => other.every((load, i) => sameLoad(load, loads[i])
      || (namesNoUnit && load.weight === loads[i].weight)))
    if (!known) have.set(key, [...seen, loads])
    return !known
  }
  for (const workout of state.workouts || []) addIfNew(workout)
  return parsed.workouts.filter(addIfNew)
}

export function importPreview(state: Profile, parsed: ParsedWorkoutsImport | ParsedBodyweightImport): { added: number, skipped: number } {
  if (parsed.kind === 'bodyweight') return weighInsPreview(state, parsed.bodyweight)
  const fresh = freshWorkouts(state, parsed)
  return { added: fresh.length, skipped: parsed.workouts.length - fresh.length }
}

export const hasOnlyGoodRows = (parsed: ParsedWorkoutsImport | ParsedBodyweightImport): boolean => parsed.kind === 'bodyweight'
  ? parsed.bodyweight.every(isGoodWeighIn)
  : parsed.customEx.every(isCleanCustomExercise)
    && parsed.workouts.every(w => isGoodWorkout(w) && w.entries.every(isGoodWorkoutEntry))

export function mergeImport(S: Profile, parsed: ParsedWorkoutsImport | ParsedBodyweightImport): { added: number, skipped: number } {
  if (parsed.kind === 'bodyweight') return mergeWeighIns(S, parsed.bodyweight)
  const fresh = sortWorkouts(freshWorkouts(S, parsed))
  const used = new Set(fresh.flatMap(w => (w.entries || []).map(e => e.id)))
  const catalogue = catalogueOfProfile(S)
  const customs = parsed.customEx.filter(c => used.has(c.id) && !catalogue.has(c.id))
  S.customEx = [...(S.customEx || []), ...customs]
  S.workouts = sortWorkouts([...(S.workouts || []), ...fresh])
  return { added: fresh.length, skipped: parsed.workouts.length - fresh.length }
}
