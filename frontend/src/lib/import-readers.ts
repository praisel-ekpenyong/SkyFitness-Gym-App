import type { Delimiter } from './import-table.ts'

const FIELDS = [
  'exercise', 'date', 'startTime', 'endTime', 'workoutName', 'category',
  'weightKg', 'weightLb', 'weight', 'weightUnit', 'reps', 'rpe', 'rir',
  'distanceKm', 'distanceM', 'distanceMi', 'distance', 'distanceUnit',
  'seconds', 'time', 'setType', 'note',
] as const
export type Field = typeof FIELDS[number]
export type Cell = (field: Field) => string
type RowKind = 'set' | 'warmup' | 'note' | 'aside' | 'unknown'
type Columns = Partial<Record<Field, string[]>>

interface AppReader {
  source: string | null
  columns: Columns
  recognises: (header: string[]) => boolean
  kindOf: (cell: Cell) => RowKind
}

export interface SetRowCells { cell: Cell, kind: 'set' | 'warmup' | 'unknown' }

const WEIGHTS: Columns = {
  weightKg: ['weight kg', 'weight kgs'],
  weightLb: ['weight lbs', 'weight lb'],
  weight: ['weight'],
  weightUnit: ['weight unit'],
}
const DISTANCES: Columns = {
  distanceKm: ['distance km'],
  distanceM: ['distance meters', 'distance m'],
  distanceMi: ['distance miles', 'distance mi'],
  distance: ['distance'],
  distanceUnit: ['distance unit'],
}

const has = (...names: string[]) => (header: string[]): boolean => names.every(name => header.includes(name))
const warmupIf = (test: RegExp) => (cell: Cell): RowKind => (test.test(cell('setType')) ? 'warmup' : 'set')

const STRONG_KINDS = new Map<string, RowKind>([
  ['', 'set'], ['d', 'set'], ['f', 'set'], ['w', 'warmup'], ['rest timer', 'aside'], ['note', 'note'],
])
const strongKind = (cell: Cell): RowKind => {
  const order = cell('setType').toLowerCase()
  return /^\d+$/.test(order) ? 'set' : STRONG_KINDS.get(order) ?? 'unknown'
}

const HEVY: AppReader = {
  source: 'Hevy',
  columns: {
    exercise: ['exercise title'], date: ['date'], startTime: ['start time'], endTime: ['end time'], workoutName: ['title'],
    ...WEIGHTS, ...DISTANCES,
    reps: ['reps'], rpe: ['rpe'], seconds: ['duration seconds'], setType: ['set type'], note: ['exercise notes'],
  },
  recognises: has('exercise title', 'set index'),
  kindOf: warmupIf(/^warm/i),
}

const STRONG: AppReader = {
  source: 'Strong',
  columns: {
    exercise: ['exercise name'], date: ['date'], workoutName: ['workout name'],
    ...WEIGHTS, ...DISTANCES,
    reps: ['reps'], rpe: ['rpe'], seconds: ['seconds'], setType: ['set order'], note: ['notes'],
  },
  recognises: has('exercise name', 'set order', 'date'),
  kindOf: strongKind,
}

const FITNOTES_COLUMNS: Columns = {
  exercise: ['exercise'], date: ['date'], category: ['category'],
  ...WEIGHTS, ...DISTANCES,
  reps: ['reps'], time: ['time'], note: ['comment', 'notes'],
}
const onlyIn = (columns: Columns, unused: string[]) => (header: string[]): boolean => {
  const known = new Set([...Object.values(columns).flat(), ...unused])
  return header.every(name => known.has(name))
}
const fitNotes = (source: string, marker: string, unused: string[]): AppReader => ({
  source,
  columns: FITNOTES_COLUMNS,
  recognises: header => has('exercise', 'date', marker)(header) && onlyIn(FITNOTES_COLUMNS, unused)(header),
  kindOf: () => 'set',
})

const ANY_APP: AppReader = {
  source: null,
  columns: {
    exercise: ['exercise', 'exercise name', 'exercise title'],
    date: ['date', 'workout date'], startTime: ['start time'], endTime: ['end time'],
    workoutName: ['workout name', 'title'], category: ['category', 'body part', 'muscle group'],
    ...WEIGHTS, weightUnit: ['weight unit', 'unit'], ...DISTANCES,
    reps: ['reps', 'repetitions'], rpe: ['rpe', 'rpe rating'], rir: ['rir', 'reps in reserve'],
    seconds: ['seconds', 'duration seconds'], time: ['time', 'duration'], setType: ['set type'],
    note: ['exercise notes', 'exercise note', 'comment', 'comments', 'notes', 'note'],
  },
  recognises: () => true,
  kindOf: warmupIf(/warm/i),
}

const READERS = [HEVY, STRONG, fitNotes('FitNotes (iOS)', 'kind', ['kind']), fitNotes('FitNotes', 'category', []), ANY_APP]

const TEXT_FIELDS = new Set<Field>(['exercise', 'date', 'startTime', 'endTime', 'workoutName', 'category', 'weightUnit', 'distanceUnit', 'setType', 'note'])
const DECIMAL_COMMA = /^([+-]?\d+),(\d+)(?=\s*[a-z]*$)/i

const norm = (heading: string): string => heading.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim()

export interface ReadTable { source: string | null, has: (field: Field) => boolean, cells: Cell[], sets: () => SetRowCells[] }

function placesIn(header: string[], columns: Columns): Map<Field, number> {
  const places = new Map<Field, number>()
  header.forEach((name, i) => {
    const field = FIELDS.find(key => columns[key]?.includes(name))
    if (field && !places.has(field)) places.set(field, i)
  })
  return places
}

function setsOf(cells: Cell[], kindOf: AppReader['kindOf']): SetRowCells[] {
  const notes = new Map<string, string>()
  const placeOf = (cell: Cell): string => JSON.stringify([cell('date'), cell('workoutName'), cell('exercise')])
  const sets: SetRowCells[] = []
  for (const cell of cells) {
    const kind = kindOf(cell)
    if (kind === 'aside') continue
    if (kind === 'note') {
      if (cell('note')) notes.set(placeOf(cell), cell('note'))
      continue
    }
    const note = notes.get(placeOf(cell)) ?? ''
    sets.push({ kind, cell: note ? field => cell(field) || (field === 'note' ? note : '') : cell })
  }
  return sets
}

export function readTable([heading, ...lines]: string[][], delimiter: Delimiter): ReadTable {
  const header = heading.map(norm)
  const { source, columns, kindOf } = READERS.find(reader => reader.recognises(header)) ?? ANY_APP
  const places = placesIn(header, columns)
  const cells = lines.map((row): Cell => field => {
    const place = places.get(field)
    const text = place === undefined ? '' : (row[place] ?? '').trim()
    return delimiter === ';' && !TEXT_FIELDS.has(field) ? text.replace(DECIMAL_COMMA, '$1.$2') : text
  })
  return { source, has: field => places.has(field), cells, sets: () => setsOf(cells, kindOf) }
}
