import { EXDB } from './exercises.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { uid } from './format.ts'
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

const cellOf = (row: string[], map: Record<string, number>, field: string): string => (map[field] === undefined ? '' : String(row[map[field]] ?? '').trim())

function weightOf(row: string[], map: Record<string, number>): { w: number, unit: Unit | '' } {
  const inKg = cellOf(row, map, 'weightKg')
  if (inKg) return { w: num(inKg), unit: 'kg' }
  const inLb = cellOf(row, map, 'weightLb')
  if (inLb) return { w: num(inLb), unit: 'lb' }
  const named = cellOf(row, map, 'weightUnit').toLowerCase()
  return { w: num(cellOf(row, map, 'weight')), unit: named.startsWith('lb') ? 'lb' : named.startsWith('kg') ? 'kg' : '' }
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

const num = (v: unknown): number => { const n = parseFloat(String(v ?? '').replace(',', '.')); return isFinite(n) ? n : 0 }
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

export function parseWhen(s: string): { d: string, t: number | null } | null {
  const v = String(s || '').trim()
  let m = v.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) return dayAndTime(dayKey(m[1], m[2], m[3]), hm(m[4], m[5], m[6]))
  m = v.match(/^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m && MON[m[2].toLowerCase()]) return dayAndTime(dayKey(m[3], MON[m[2].toLowerCase()], m[1]), hm(m[4], m[5], m[6]))
  m = v.match(/^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{4})(?:,?\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m && MON[m[1].toLowerCase()]) return dayAndTime(dayKey(m[3], MON[m[1].toLowerCase()], m[2]), hm(m[4], m[5], m[6]))
  m = v.match(/^(\d{1,2})[/.](\d{1,2})[/.](\d{4})(?:[, ]+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/)
  if (m) {
    const [, a, b, y] = m
    const day = +a > 12 ? a : +b > 12 ? b : a
    const mon = day === a ? b : a
    return dayAndTime(dayKey(y, mon, day), hm(m[4], m[5], m[6]))
  }
  return null
}
const hm = (h: string | undefined, mi: string | undefined, sec: string | undefined): number | null => (h === undefined ? null : (parseInt(h, 10) || 0) * 3600000 + (parseInt(mi ?? '', 10) || 0) * 60000 + (parseInt(sec ?? '', 10) || 0) * 1000)

function toSeconds(v: unknown): number {
  const s = String(v ?? '').trim()
  if (!s) return 0
  if (s.includes(':')) {
    const p = s.split(':').map(x => parseInt(x, 10) || 0)
    return p.length === 3 ? p[0] * 3600 + p[1] * 60 + p[2] : p[0] * 60 + (p[1] || 0)
  }
  const m = s.match(/(\d+)\s*h/i), mm = s.match(/(\d+)\s*m/i)
  if (m || mm) return (m ? +m[1] * 3600 : 0) + (mm ? +mm[1] * 60 : 0)
  return num(s) * 60
}
function toMinutes(v: unknown): number {
  return Math.round(toSeconds(v) / 60 * 10) / 10
}
const KM = new Map(Object.entries({ m: 0.001, km: 1, cm: 0.00001, in: 0.0000254, ft: 0.0003048, yd: 0.0009144, mi: 1.609344 }))
const toKm = (v: unknown, unit: string): number => num(v) * (KM.get(String(unit || 'km').toLowerCase().trim()) ?? 1)

function remember<T>(cache: Map<string, T>, key: string, find: () => T): T {
  const known = cache.get(key)
  if (known !== undefined) return known
  const found = find()
  cache.set(key, found)
  return found
}

function parseWorkoutCSV(text: string, catalogue: Catalogue, { unit = 'kg' }: { unit?: Unit } = {}): ParsedWorkoutsImport | { error: 'empty' | 'unrecognised', kind?: undefined } {
  const rows = parseCSV(text)
  if (rows.length < 2) return { error: 'empty' }
  const map = mapHeader(rows[0])
  const source = detectSource(rows[0])
  const dateCol = map.date !== undefined ? 'date' : map.startTime !== undefined ? 'startTime' : null
  if (!dateCol || map.exercise === undefined) return { error: 'unrecognised' }

  const resolved: Map<string, string | null> = new Map()
  const byWorkout: Map<string, { d: string, ex: Map<string, Array<SetRow & { u?: string }>>, exNotes: Map<string, string>, name: string, start: number | null, end: number | null }> = new Map()
  const created: Map<string, CustomExercise> = new Map()
  const unmatched: Set<string> = new Set()
  const customByName = new Map(catalogue.all()
    .filter(exercise => exercise.custom || exercise.eq === 'custom')
    .map(exercise => [normalizedExerciseName(exercise.name), exercise.id]))
  let sets = 0, skipped = 0, matched = 0, warmups = 0, rpeSets = 0, rirSets = 0
  let sawLb = false, sawKg = false

  const cell: (r: string[], f: string) => string = (r, f) => cellOf(r, map, f)

  for (let i = 1; i < rows.length; i++) {
    const r = rows[i]
    const name = cell(r, 'exercise')
    let when = parseWhen(cell(r, dateCol))
    if (map.date !== undefined && map.startTime !== undefined) {
      const startValue = cell(r, 'startTime')
      const explicitStart = parseWhen(startValue)
      if (explicitStart?.t != null) when = explicitStart
      else if (startValue) when = parseWhen(`${cell(r, 'date')} ${startValue}`) || when
    }
    if (!name || !when) { skipped++; continue }

    const { w, unit: rowUnit } = weightOf(r, map)
    if (rowUnit === 'lb') sawLb = true
    if (rowUnit === 'kg') sawKg = true

    const reps = Math.round(num(cell(r, 'reps')))
    const secs = num(cell(r, 'seconds'))
    const mins = secs > 0 ? Math.round(secs / 60 * 10) / 10 : toMinutes(cell(r, 'time'))
    const km = map.distanceKm !== undefined && cell(r, 'distanceKm')
      ? num(cell(r, 'distanceKm'))
      : toKm(cell(r, 'distance'), cell(r, 'distanceUnit'))
    if (w < 0 || reps < 0 || Math.max(w, reps, mins, km) <= 0) { skipped++; continue }
    const durationSec = secs > 0 ? secs : toSeconds(cell(r, 'time'))
    const cardioSpeed = km > 0 && mins > 0 ? Math.round(km / (mins / 60) * 10) / 10 : 0
    const mode = loggedMode({
      ...(km > 0 ? { min: mins || 0, speed: cardioSpeed } : {}),
      ...(reps ? { r: reps } : durationSec > 0 ? { sec: durationSec } : {}),
    })
    const warmup = /warm/i.test(cell(r, 'setType'))

    const key = keyOf(name)
    let id = remember(resolved, key, () => customByName.get(normalizedExerciseName(name)) || matchExercise(name, catalogue))
    if (id && !isExerciseId(id)) { skipped++; continue }
    if (warmup) warmups++
    if (id) matched++
    else {
      let c = created.get(key)
      if (!c) {
        c = customExRecord({
          id: 'im' + uid(), name: name.toLowerCase(), tg: '', desc: '',
          bodyPart: CATEGORY_BP.get(cell(r, 'category').toLowerCase()) || (mode === 'cardio' ? 'cardio' : 'upper legs'),
        })
        created.set(key, c)
        unmatched.add(name)
      }
      id = c.id
    }

    const set: SetRow & { u?: string } = mode === 'cardio'
      ? { min: mins || 0, speed: cardioSpeed, done: true, ...(warmup ? { phase: 'warmup' } : {}) }
      : mode === 'time'
        ? { sec: durationSec, weight: w, done: true, u: rowUnit, ...(warmup ? { phase: 'warmup' } : {}) }
        : { weight: w, r: reps || 0, done: true, u: rowUnit, ...(warmup ? { phase: 'warmup' } : {}) }
    if (mode === 'reps') {
      const rir = effortNum(cell(r, 'rir'), 'rir')
      const rpe = rir == null ? effortNum(cell(r, 'rpe'), 'rpe') : null
      if (rir != null) { set.rir = rir; rirSets++ }
      else if (rpe != null) { set.rpe = rpe; rpeSets++ }
    }

    const workoutName = cell(r, 'workoutName')
    const groupKey = when.t != null
      ? `${when.d}\u0000time:${when.t}`
      : workoutName
        ? `${when.d}\u0000name:${workoutName.trim().toLowerCase().replace(/\s+/g, ' ')}`
        : `${when.d}\u0000date`
    let workout = byWorkout.get(groupKey)
    if (!workout) {
      workout = { d: when.d, ex: new Map(), exNotes: new Map(), name: workoutName, start: when.t, end: null }
      byWorkout.set(groupKey, workout)
    }
    const note = cleanNote(cell(r, 'note'))
    if (note) workout.exNotes.set(id, note)
    if (!workout.name) workout.name = workoutName
    if (map.endTime !== undefined) { const e = parseWhen(cell(r, 'endTime')); if (e && e.t != null) workout.end = e.t }
    let exSets = workout.ex.get(id)
    if (!exSets) workout.ex.set(id, exSets = [])
    exSets.push(set)
    sets++
  }

  const fileUnit: Unit | '' = sawLb && !sawKg ? 'lb' : sawKg && !sawLb ? 'kg' : ''
  const mixedUnits = sawLb && sawKg
  const toKg = (x: number): number => normalizeWeight(x, 'lb', 'kg')
  const toLb = (x: number): number => normalizeWeight(x, 'kg', 'lb')
  const convRow = (s: { weight?: number, u?: string }): number => {
    const u = s.u || fileUnit
    const w = s.weight ?? 0
    if (!u || u === unit) return w
    return u === 'lb' ? toKg(w) : toLb(w)
  }
  const converted = (!!fileUnit && fileUnit !== unit) || mixedUnits

  const dates = [...new Set([...byWorkout.values()].map(workout => workout.d))].sort()
  const workouts = [...byWorkout.values()].map(workout => {
    const d = workout.d
    const entries: Entry[] = [...(workout?.ex.entries() ?? [])].map(([id, ss]) => {
      const conv2 = ss.map(({ u, ...s }) => (s.weight !== undefined ? { ...s, weight: convRow({ ...s, u }) } : s))
      const note = workout?.exNotes?.get(id)
      return { id, sets: conv2, target: null, ...(note ? { notes: note } : {}) }
    })
    const midnight = new Date(parseDay(d).setHours(0, 0, 0, 0)).getTime()
    const start = workout?.start != null ? midnight + workout.start : parseDay(d).getTime()
    const end = workout?.end != null ? midnight + workout.end : start
    const w: Workout = {
      id: 'iw' + uid(), date: d, start, end: end > start ? end : start,
      routineId: null, name: workout?.name || 'Imported', bw: null, entries,
    }
    return w
  }).toSorted((a, b) => a.date.localeCompare(b.date) || a.start - b.start)

  return {
    kind: 'workouts', source, workouts, customEx: [...created.values()],
    matched: new Set([...resolved.values()].filter(isExerciseId)).size,
    matchedSets: matched,
    created: created.size, unmatchedNames: [...unmatched].sort(),
    sets, skipped, warmups, fileUnit, mixedUnits, converted, rpeSets, rirSets,
    from: dates[0] || null, to: dates[dates.length - 1] || null,
  }
}

interface RawWeighIn { w: number, t: number | null, unit: Unit | '' }

function finishBodyweight(out: Map<string, RawWeighIn>, unit: Unit, source: string | null, skipped: number = 0): ParsedBodyweightImport | { error: 'unrecognised', kind?: undefined } {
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
    if (attrs.type !== 'HKQuantityTypeIdentifierBodyMass' || !/^[\d.]+$/.test(attrs.value || '')) return null
    const date = attrs.startDate || attrs.creationDate
    if (!date) return null
    const when = parseWhen(date)
    const w = parseFloat(attrs.value)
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
    const record = bodyMassOf(attributesOf(value))
    if (!record) return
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
      return finishBodyweight(out, unit, 'Apple Health')
    },
  }
}

function parseBodyweight(text: string, { unit = 'kg' }: { unit?: Unit } = {}): ParsedBodyweightImport | { error: 'empty' | 'unrecognised', kind?: undefined } {
  const s = String(text)
  if (s.includes('HKQuantityTypeIdentifierBodyMass')) {
    const parser = createAppleHealthBodyweightParser({ unit })
    parser.write(s)
    return parser.finish()
  }

  const out: Map<string, RawWeighIn> = new Map()
  const rows = parseCSV(s)
  if (rows.length < 2) return { error: 'empty' }
  const map = mapHeader(rows[0])
  const dCol = map.date ?? map.startTime
  if ((map.weightKg ?? map.weightLb ?? map.weight) === undefined || dCol === undefined) return { error: 'unrecognised' }
  let skipped = 0
  for (let i = 1; i < rows.length; i++) {
    const when = parseWhen(String(rows[i][dCol] ?? ''))
    const { w, unit: rowUnit } = weightOf(rows[i], map)
    if (!when || !(w > 0)) { skipped++; continue }
    const t = when.t != null
      ? new Date(parseDay(when.d).setHours(0, 0, 0, 0)).getTime() + when.t
      : parseDay(when.d).getTime()
    out.set(when.d, { w, t, unit: rowUnit })
  }
  return finishBodyweight(out, unit, null, skipped)
}

export function parseImport(text: string, catalogue: Catalogue, opts?: { unit?: Unit }): ParsedWorkoutsImport | ParsedBodyweightImport | { error: 'empty' | 'unrecognised', kind?: undefined } {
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
