import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { catalogueOf } from './catalogue.ts'
import { createAppleHealthBodyweightParser, parseImport, mergeImport } from './import-csv.ts'
import { freshProfile, normalizeState } from './profile/index.ts'
import { assertProfileInvariants } from './profile/invariants.ts'
import { normalizeWeight, round1 } from './units.ts'
import { failureInCI, failureOf } from '../test/properties.js'

const NOW = new Date(2026, 0, 5, 12).getTime()
const builtIns = catalogueOf([])
const reload = profile => normalizeState(structuredClone(profile), NOW)

const isRating = (value, isAboveFloor) => value == null || (typeof value === 'number' && isAboveFloor(value) && value <= 10)
const isAmount = value => value == null || (typeof value === 'number' && value >= 0)
const setsOf = profile => profile.workouts.flatMap(workout => workout.entries.flatMap(entry => entry.sets))

const assertSoundSets = profile => {
  assertProfileInvariants(profile)
  for (const set of setsOf(profile)) {
    expect(isAmount(set.weight), `weight ${JSON.stringify(set.weight)}`).toBe(true)
    expect(isAmount(set.r), `reps ${JSON.stringify(set.r)}`).toBe(true)
    expect(isRating(set.rir, rir => rir >= 0), `rir ${JSON.stringify(set.rir)}`).toBe(true)
    expect(isRating(set.rpe, rpe => rpe > 0), `rpe ${JSON.stringify(set.rpe)}`).toBe(true)
  }
}

const numOf = raw => {
  const n = parseFloat(String(raw ?? '').replace(',', '.'))
  return Number.isFinite(n) ? n : 0
}

const ratingValue = (raw, kind) => {
  const text = String(raw ?? '').trim()
  if (!text) return null
  const n = parseFloat(text.replace(',', '.'))
  if (!Number.isFinite(n) || n < 0 || (n === 0 && kind === 'rpe')) return null
  return Math.round(Math.min(10, n) * 100) / 100
}

const ratingCell = fc.constantFrom('', 'x', 'hard', '-1', '-0.5', '0', '0.5', '2', '2.5', '8', '10', '11', '12.5', '100')

const weightCell = fc.oneof(
  { weight: 3, arbitrary: fc.oneof(fc.integer({ min: 1, max: 300 }), fc.integer({ min: 1, max: 3000 }).map(n => n / 10)).map(String) },
  { weight: 1, arbitrary: fc.constantFrom('', '0', '-60', '-0.5', '-1') },
)

const repsCell = fc.oneof(
  { weight: 4, arbitrary: fc.integer({ min: 1, max: 20 }).map(String) },
  { weight: 1, arbitrary: fc.constantFrom('', '0', '-5', '-1') },
)

const rowSpec = fc.record({
  weight: weightCell,
  reps: repsCell,
  rir: ratingCell,
  rpe: ratingCell,
  distance: fc.constantFrom('', '-5', '-0.5'),
  distanceUnit: fc.constantFrom('', 'km', 'mi'),
  time: fc.constantFrom('', '-30', '-5', '-0.5'),
})

const workoutRows = fc.record({
  rows: fc.array(rowSpec, { minLength: 2, maxLength: 5 }),
  flip: fc.boolean(),
}).map(({ rows, flip }) => rows.map((row, i) => ({
  ...row,
  date: '2026-08-08',
  exercise: 'Bench Press',
  unit: i === 0 ? (flip ? 'KG' : 'kg') : i === 1 ? (flip ? 'lb' : 'lbs') : i % 2 === 0 ? 'kg' : 'LB',
})))

const WORKOUT_HEADER = 'Date,Exercise,Weight,Weight Unit,Reps,RIR,RPE,Distance,Distance Unit,Time'
const workoutLine = row => [
  row.date, row.exercise, row.weight, row.unit, row.reps, row.rir, row.rpe, row.distance, row.distanceUnit, row.time,
].join(',')
const workoutText = rows => [WORKOUT_HEADER, ...rows.map(workoutLine)].join('\n')

const rowFromCells = cells => ({
  date: cells[0],
  exercise: cells[1],
  weight: cells[2],
  unit: cells[3],
  reps: cells[4],
  rir: cells[5],
  rpe: cells[6],
  distance: cells[7],
  distanceUnit: cells[8],
  time: cells[9],
})

const rowWeight = row => numOf(row.weight)
const rowReps = row => Math.round(numOf(row.reps))
const rowKept = row => {
  const weight = rowWeight(row)
  const reps = rowReps(row)
  return !(weight < 0 || reps < 0 || (weight <= 0 && reps <= 0))
}
const rowUnit = row => (String(row.unit).toLowerCase().startsWith('lb') ? 'lb' : 'kg')
const effortOfRow = row => {
  const rir = ratingValue(row.rir, 'rir')
  if (rir != null) return { rir }
  const rpe = ratingValue(row.rpe, 'rpe')
  return rpe != null ? { rpe } : {}
}

const expectedSets = (rows, profileUnit) => rows.filter(rowKept).map(row => {
  const from = rowUnit(row)
  const weight = rowWeight(row)
  return {
    weight: from === profileUnit ? weight : normalizeWeight(weight, from, profileUnit),
    r: rowReps(row) || 0,
    done: true,
    ...effortOfRow(row),
  }
})

const importedWorkoutCsv = parse => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), workoutRows),
  ([profileUnit, rows]) => {
    const text = workoutText(rows)
    const parsed = parse(text, builtIns, { unit: profileUnit })
    const expected = expectedSets(rows, profileUnit)
    expect(parsed.kind).toBe('workouts')
    expect(parsed.sets).toBe(expected.length)
    expect(parsed.skipped).toBe(rows.length - expected.length)
    expect(parsed.rirSets).toBe(expected.filter(set => set.rir != null).length)
    expect(parsed.rpeSets).toBe(expected.filter(set => set.rpe != null).length)

    const profile = { ...freshProfile(), unit: profileUnit }
    const merged = mergeImport(profile, parsed)
    expect(merged).toEqual({ added: parsed.workouts.length, skipped: 0 })
    const admitted = reload(profile)
    expect(admitted.unit).toBe(profileUnit)
    expect(admitted.workouts).toHaveLength(parsed.workouts.length)
    assertSoundSets(admitted)
    expect(setsOf(admitted)).toEqual(expected)
  },
)

const blanksEffortWhenRirIsInvalid = (text, catalogue, opts) => {
  const parsed = /** @type {import('./import-csv.ts').ParsedWorkoutsImport} */ (parseImport(text, catalogue, opts))
  if (parsed.kind !== 'workouts') return parsed
  const rows = text.split('\n').slice(1).map(line => rowFromCells(line.split(','))).filter(rowKept)
  const stored = parsed.workouts.flatMap(workout => workout.entries.flatMap(entry => entry.sets))
  rows.forEach((row, i) => {
    if (String(row.rir).trim() !== '' && ratingValue(row.rir, 'rir') == null) {
      delete stored[i].rir
      delete stored[i].rpe
    }
  })
  return parsed
}

describe('CSV workout import', () => {
  it('keeps only usable rows and imported Sets sound after merging and reloading', async () => {
    expect(await failureOf(importedWorkoutCsv(parseImport))).toBeNull()
  })

  it('catches an import that blanks effort when RIR is present but invalid beside a valid RPE', async () => {
    expect(await failureInCI(importedWorkoutCsv(blanksEffortWhenRirIsInvalid))).toContain('Property failed after')
  })
})

const bodyweightDate = fc.constantFrom('2026-08-08', '2026-08-09', '2026-08-10')
const validBodyweight = fc.oneof(
  fc.integer({ min: 1, max: 300 }).map(String),
  fc.integer({ min: 10, max: 3000 }).map(n => n / 10).map(String),
)
const nonPositiveBodyweight = fc.constantFrom('0', '-80', '-0.5', '', 'x')
const anyBodyweight = fc.oneof(
  { weight: 4, arbitrary: validBodyweight },
  { weight: 1, arbitrary: nonPositiveBodyweight },
)
const bodyweightRowSpec = fc.record({ date: bodyweightDate, weight: anyBodyweight })

const bodyweightRows = fc.record({
  first: fc.record({ date: bodyweightDate, weight: validBodyweight }),
  second: fc.record({ date: bodyweightDate, weight: validBodyweight }),
  third: fc.record({ date: bodyweightDate, weight: nonPositiveBodyweight }),
  rest: fc.array(bodyweightRowSpec, { maxLength: 4 }),
  flip: fc.boolean(),
}).map(({ first, second, third, rest, flip }) => [
  { ...first, unit: flip ? 'KG' : 'kg' },
  { ...second, unit: flip ? 'lbs' : 'lb' },
  { ...third, unit: flip ? 'lb' : 'kg' },
  ...rest.map((row, i) => ({ ...row, unit: i % 2 === 0 ? (flip ? 'lbs' : 'KG') : (flip ? 'kg' : 'LB') })),
])

const BODYWEIGHT_HEADER = 'Date,Weight,Unit'
const bodyweightText = rows => [BODYWEIGHT_HEADER, ...rows.map(row => [row.date, row.weight, row.unit].join(','))].join('\n')

const bodyweightRowsFromText = text => text.split('\n').slice(1).map(line => {
  const cells = line.split(',')
  return { date: cells[0], weight: cells[1], unit: cells[2] }
})

const expectedWeighIns = (rows, profileUnit) => {
  const latest = new Map()
  for (const row of rows) {
    const weight = numOf(row.weight)
    if (!(weight > 0)) continue
    latest.set(row.date, { weight, unit: rowUnit(row) })
  }
  return [...latest.entries()].toSorted(([a], [b]) => a.localeCompare(b)).map(([date, { weight, unit }]) => ({
    date,
    weight: round1(normalizeWeight(weight, unit, profileUnit)),
  }))
}

const importedBodyweightCsv = parse => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), bodyweightRows),
  ([profileUnit, rows]) => {
    const parsed = parse(bodyweightText(rows), builtIns, { unit: profileUnit })
    const expected = expectedWeighIns(rows, profileUnit)
    const rawSkipped = rows.filter(row => !(numOf(row.weight) > 0)).length
    expect(parsed.kind).toBe('bodyweight')
    expect(parsed.skipped).toBe(rawSkipped)
    expect(parsed.bodyweight.map(({ date, weight }) => ({ date, weight }))).toEqual(expected)

    const profile = { ...freshProfile(), unit: profileUnit }
    const merged = mergeImport(profile, parsed)
    expect(merged).toEqual({ added: expected.length, skipped: 0 })
    const admitted = reload(profile)
    expect(admitted.bodyweight.every(row => row.weight > 0)).toBe(true)
    expect(admitted.bodyweight.map(({ date, weight }) => ({ date, weight }))).toEqual(expected)
    expect(merged.added).toBe(admitted.bodyweight.length)
    expect(admitted.bodyweight).toHaveLength(expected.length)
  },
)

const keepsNonPositiveWeighIns = (text, catalogue, opts) => {
  const parsed = /** @type {import('./import-csv.ts').ParsedBodyweightImport} */ (parseImport(text, catalogue, opts))
  if (parsed.kind !== 'bodyweight') return parsed
  for (const row of bodyweightRowsFromText(text)) {
    if (!(numOf(row.weight) > 0)) parsed.bodyweight.push({ date: row.date, weight: numOf(row.weight) })
  }
  return parsed
}

describe('CSV weigh-in import', () => {
  it('stores only positive weigh-ins and matches the last valid row for each day', async () => {
    expect(await failureOf(importedBodyweightCsv(parseImport))).toBeNull()
  })

  it('catches an import that keeps non-positive weigh-ins', async () => {
    expect(await failureInCI(importedBodyweightCsv(keepsNonPositiveWeighIns))).toContain('Property failed after')
  })
})

const AH_DAY0 = '2026-08-08 07:00:00 +0100'
const AH_DAY1 = '2026-08-09 07:00:00 +0100'
const AH_DAY2 = '2026-08-10 07:00:00 +0100'
const ahDays = [AH_DAY0, AH_DAY1, AH_DAY2]
const ahDay = fc.constantFrom(...ahDays)
const ahUnit = fc.constantFrom('kg', 'KG', 'lb', 'lbs', 'LB')
const positiveAhValue = fc.oneof(
  fc.integer({ min: 1, max: 300 }).map(String),
  fc.integer({ min: 10, max: 3000 }).map(n => n / 10).map(String),
)
const badAhValue = fc.constantFrom('0', '0.0', '-80', '-0.5', 'abc', '', 'none')
const anyAhValue = fc.oneof(
  { weight: 3, arbitrary: positiveAhValue },
  { weight: 1, arbitrary: badAhValue },
)
const ahRecord = fc.record({ day: ahDay, unit: ahUnit, value: anyAhValue })

const appleHealthRecords = fc.record({
  flip: fc.boolean(),
  firstWeight: positiveAhValue,
  secondWeight: positiveAhValue,
  duplicateWhich: fc.constantFrom(0, 1),
  duplicateUnit: ahUnit,
  duplicateValue: anyAhValue,
  badDay: ahDay,
  badUnit: ahUnit,
  badValue: badAhValue,
  rest: fc.array(ahRecord, { maxLength: 3 }),
}).map(({ flip, firstWeight, secondWeight, duplicateWhich, duplicateUnit, duplicateValue, badDay, badUnit, badValue, rest }) => [
  { day: AH_DAY0, unit: flip ? 'lb' : 'kg', value: firstWeight },
  { day: AH_DAY1, unit: flip ? 'kg' : 'lb', value: secondWeight },
  { day: duplicateWhich === 0 ? AH_DAY0 : AH_DAY1, unit: duplicateUnit, value: duplicateValue },
  { day: badDay, unit: badUnit, value: badValue },
  ...rest,
])

const appleHealthRecordXml = row =>
  `<Record type="HKQuantityTypeIdentifierBodyMass" unit="${row.unit}" startDate="${row.day}" value="${row.value}"/>`
const appleHealthXml = records =>
  `<?xml version="1.0"?>\n<HealthData>${records.map(appleHealthRecordXml).join('\n')}</HealthData>`

const ahWeightOf = raw => {
  if (!/^[\d.]+$/.test(raw)) return null
  const weight = parseFloat(raw)
  return weight > 0 ? weight : null
}
const ahUnitOf = unit => (/lb/i.test(unit) ? 'lb' : 'kg')
const expectedAppleHealth = (records, profileUnit) => {
  const latest = new Map()
  for (const row of records) {
    const weight = ahWeightOf(row.value)
    if (weight == null) continue
    latest.set(row.day.slice(0, 10), { weight, unit: ahUnitOf(row.unit) })
  }
  return [...latest.entries()].toSorted(([a], [b]) => a.localeCompare(b)).map(([date, { weight, unit }]) => ({
    date,
    weight: round1(normalizeWeight(weight, unit, profileUnit)),
  }))
}

const chunkSizes = fc.array(fc.integer({ min: 1, max: 23 }), { minLength: 1, maxLength: 12 })
const readChunks = (text, opts, sizes) => {
  const parser = createAppleHealthBodyweightParser(opts)
  for (let at = 0, i = 0; at < text.length; i++) {
    const size = sizes[i % sizes.length]
    parser.write(text.slice(at, at + size))
    at += size
  }
  return parser.finish()
}

const defaultAppleHealthReader = {
  whole: (text, opts) => parseImport(text, builtIns, opts),
  chunks: (text, opts, sizes) => readChunks(text, opts, sizes),
}

const assertAppleHealthImport = (parsed, expected, profileUnit) => {
  expect(parsed.kind).toBe('bodyweight')
  expect(parsed.source).toBe('Apple Health')
  expect(parsed.bodyweight.every(row => row.weight > 0)).toBe(true)
  expect(parsed.bodyweight.some(row => 'unit' in row)).toBe(false)
  expect(parsed.bodyweight.map(({ date, weight }) => ({ date, weight }))).toEqual(expected)

  const profile = { ...freshProfile(), unit: profileUnit }
  const merged = mergeImport(profile, parsed)
  expect(merged).toEqual({ added: expected.length, skipped: 0 })
  const admitted = reload(profile)
  assertProfileInvariants(admitted)
  expect(admitted.bodyweight.every(row => row.weight > 0)).toBe(true)
  expect(admitted.bodyweight.some(row => 'unit' in row)).toBe(false)
  expect(admitted.bodyweight.map(({ date, weight }) => ({ date, weight }))).toEqual(expected)
  expect(merged.added).toBe(admitted.bodyweight.length)
  expect(admitted.bodyweight).toHaveLength(expected.length)
}

const importedAppleHealth = reader => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), appleHealthRecords, chunkSizes),
  ([profileUnit, records, sizes]) => {
    const text = appleHealthXml(records)
    const expected = expectedAppleHealth(records, profileUnit)
    const opts = { unit: profileUnit }
    assertAppleHealthImport(reader.whole(text, opts), expected, profileUnit)
    assertAppleHealthImport(reader.chunks(text, opts, sizes), expected, profileUnit)
  },
)

const withLastRecordUnit = text => {
  const units = [...text.matchAll(/unit="([^"]*)"/g)].map(match => match[1])
  const last = units.at(-1)
  return text.replace(/unit="[^"]*"/g, `unit="${last}"`)
}
const lastRecordUnitForAll = {
  whole: (text, opts) => parseImport(withLastRecordUnit(text), builtIns, opts),
  chunks: (text, opts, sizes) => readChunks(withLastRecordUnit(text), opts, sizes),
}

describe('Apple Health body-weight import', () => {
  it('converts each record with its own unit, keeps the last valid reading of a day and adds no unit stamp', async () => {
    expect(await failureOf(importedAppleHealth(defaultAppleHealthReader))).toBeNull()
  })

  it('catches a parser that applies the last record unit to every reading', async () => {
    expect(await failureInCI(importedAppleHealth(lastRecordUnitForAll))).toContain('Property failed after')
  })
})
