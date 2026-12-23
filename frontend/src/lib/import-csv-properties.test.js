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
    for (const field of ['weight', 'r', 'sec', 'min', 'speed']) {
      expect(isAmount(set[field]), `${field} ${JSON.stringify(set[field])}`).toBe(true)
    }
    expect(isRating(set.rir, rir => rir >= 0), `rir ${JSON.stringify(set.rir)}`).toBe(true)
    expect(isRating(set.rpe, rpe => rpe > 0), `rpe ${JSON.stringify(set.rpe)}`).toBe(true)
  }
}

/** @typedef {{ text: string, value: number | null }} Cell */
/** @typedef {{ text: string, value: 'kg' | 'lb' }} UnitCell */

/** @param {string} text @param {number | null} value @returns {Cell} */
const cell = (text, value) => ({ text, value })

/** @type {fc.Arbitrary<UnitCell>} */
const unitCell = fc.oneof(
  fc.constantFrom('kg', 'KG').map(text => ({ text, value: /** @type {const} */ ('kg') })),
  fc.constantFrom('lb', 'lbs', 'LB').map(text => ({ text, value: /** @type {const} */ ('lb') })),
)

const amountCell = (/** @type {fc.Arbitrary<number>} */ arbitrary) => arbitrary.map(value => cell(String(value), value))
const negativeCells = [cell('-60', null), cell('-5', null), cell('-1', null)]
const zeroCell = fc.constantFrom(cell('', 0), cell('0', 0))

/** @type {fc.Arbitrary<Cell>} */
const weightCell = fc.oneof(
  { weight: 3, arbitrary: amountCell(fc.oneof(fc.integer({ min: 1, max: 300 }), fc.integer({ min: 1, max: 3000 }).map(n => n / 10))) },
  { weight: 1, arbitrary: fc.oneof(zeroCell, fc.constantFrom(...negativeCells, cell('-0.5', null))) },
)

/** @type {fc.Arbitrary<Cell>} */
const repsCell = fc.oneof(
  { weight: 4, arbitrary: amountCell(fc.integer({ min: 1, max: 20 })) },
  { weight: 1, arbitrary: fc.oneof(zeroCell, fc.constantFrom(...negativeCells, cell('-0.5', null))) },
)

const rating = (text, rir, rpe = rir) => ({ text, rir, rpe })
const RATINGS = [
  rating('', null), rating('x', null), rating('hard', null), rating('-1', null), rating('-0.5', null),
  rating('0', 0, null), rating('0.5', 0.5), rating('2', 2), rating('2.5', 2.5), rating('8', 8), rating('10', 10),
  rating('11', 10), rating('12.5', 10), rating('100', 10),
]
const ratingCell = fc.constantFrom(...RATINGS)

const effortOf = (rir, rpe) => {
  if (rir.rir != null) return { rir: rir.rir }
  return rpe.rpe != null ? { rpe: rpe.rpe } : {}
}

const liftRow = fc.record({
  unit: unitCell,
  weight: weightCell,
  reps: repsCell,
  rir: ratingCell,
  rpe: ratingCell,
  distance: fc.constantFrom('', '-5', '-0.5'),
  distanceUnit: fc.constantFrom('', 'km', 'mi'),
  time: fc.constantFrom('', '-30', '-5', '-0.5'),
}).map(({ unit, weight, reps, rir, rpe, distance, distanceUnit, time }) => {
  const usable = weight.value != null && reps.value != null && (weight.value > 0 || reps.value > 0)
  return {
    id: '0025',
    unit: unit.value,
    cells: ['Bench Press', weight.text, unit.text, reps.text, rir.text, rpe.text, distance, distanceUnit, time],
    set: usable ? { weight: weight.value, r: reps.value, done: true, ...effortOf(rir, rpe) } : null,
  }
})

const holdCell = fc.constantFrom(
  cell('0:45', 45), cell('1:30', 90), cell('2', 120), cell('2m', 120), cell('1:00:00', 3600),
  cell('', null), cell('-30', null), cell('-5', null), cell('-0.5', null),
)

const holdSet = (weight, reps, sec) => {
  if (weight == null || reps == null) return null
  if (sec != null) return { sec, weight, done: true }
  return weight > 0 ? { weight, r: 0, done: true } : null
}

const timedRow = fc.record({
  unit: unitCell,
  weight: weightCell,
  reps: fc.constantFrom(cell('', 0), cell('0', 0), cell('-5', null)),
  time: holdCell,
  distance: fc.constantFrom('', '-5', '-0.5'),
}).map(({ unit, weight, reps, time, distance }) => ({
  id: '2135',
  unit: unit.value,
  cells: ['Front Plank', weight.text, unit.text, reps.text, '', '', distance, '', time.text],
  set: holdSet(weight.value, reps.value, time.value),
}))

const cardio = (distance, distanceUnit, time, set) => ({ distance, distanceUnit, time, set })
const cardioSet = (min, speed) => ({ min, speed, done: true })

const cardioRow = fc.record({
  unit: unitCell,
  weight: fc.constantFrom(cell('', 0), cell('-5', null)),
  effort: fc.constantFrom(
    cardio('5', 'km', '30:00', cardioSet(30, 10)),
    cardio('3', 'mi', '0:30:00', cardioSet(30, 9.7)),
    cardio('1500', 'm', '10:00', cardioSet(10, 9)),
    cardio('2', '', '', cardioSet(0, 0)),
    cardio('-5', 'km', '30:00', { sec: 1800, weight: 0, done: true }),
    cardio('5', 'km', '-30', null),
    cardio('-0.5', 'mi', '-30', null),
    cardio('-5', 'km', '', null),
    cardio('', '', '-5', null),
  ),
}).map(({ unit, weight, effort }) => ({
  id: '3666',
  unit: unit.value,
  cells: ['Treadmill', weight.text, unit.text, '', '', '', effort.distance, effort.distanceUnit, effort.time],
  set: weight.value == null ? null : effort.set,
}))

const workoutRows = fc.array(
  fc.oneof({ weight: 3, arbitrary: liftRow }, { weight: 1, arbitrary: timedRow }, { weight: 1, arbitrary: cardioRow }),
  { minLength: 2, maxLength: 6 },
)

const WORKOUT_HEADER = 'Date,Exercise,Weight,Weight Unit,Reps,RIR,RPE,Distance,Distance Unit,Time'
const workoutText = rows => [WORKOUT_HEADER, ...rows.map(row => ['2026-08-08', ...row.cells].join(','))].join('\n')

const expectedEntries = (rows, profileUnit) => {
  const entries = new Map()
  for (const { id, unit, set } of rows) {
    if (!set) continue
    const converted = 'weight' in set ? { ...set, weight: normalizeWeight(set.weight, unit, profileUnit) } : set
    entries.set(id, [...(entries.get(id) ?? []), converted])
  }
  return [...entries].map(([id, sets]) => ({ id, sets }))
}

const importedWorkoutCsv = parse => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), workoutRows),
  ([profileUnit, rows]) => {
    const parsed = parse(workoutText(rows), builtIns, { unit: profileUnit })
    const expected = expectedEntries(rows, profileUnit)
    const sets = expected.flatMap(entry => entry.sets)
    expect(parsed.kind, 'parsed kind').toBe('workouts')
    expect(parsed.sets, 'kept Set count').toBe(sets.length)
    expect(parsed.skipped, 'skipped row count').toBe(rows.length - sets.length)
    expect(parsed.rirSets, 'rir Set count').toBe(sets.filter(set => set.rir != null).length)
    expect(parsed.rpeSets, 'rpe Set count').toBe(sets.filter(set => set.rpe != null).length)

    const profile = { ...freshProfile(), unit: profileUnit }
    const merged = mergeImport(profile, parsed)
    expect(merged).toEqual({ added: sets.length ? 1 : 0, skipped: 0 })
    const admitted = reload(profile)
    expect(admitted.unit).toBe(profileUnit)
    assertSoundSets(admitted)
    expect(
      admitted.workouts.flatMap(workout => workout.entries.map(({ id, sets: stored }) => ({ id, sets: stored }))),
      'stored Sets',
    ).toEqual(expected)
  },
)

const INVALID_RIR = new Set(RATINGS.filter(({ text, rir }) => text !== '' && rir == null).map(({ text }) => text))

const blanksEffortWhenRirIsInvalid = (text, catalogue, opts) => {
  const rows = text.split('\n').map(line => line.split(','))
  for (const cells of rows) if (INVALID_RIR.has(cells[5])) cells[6] = ''
  return parseImport(rows.map(cells => cells.join(',')).join('\n'), catalogue, opts)
}

describe('CSV workout import', () => {
  it('keeps only usable rows and imported Sets sound after merging and reloading', async () => {
    expect(await failureOf(importedWorkoutCsv(parseImport))).toBeNull()
  })

  it('catches an import that blanks effort when RIR is present but invalid beside a valid RPE', async () => {
    const report = await failureInCI(importedWorkoutCsv(blanksEffortWhenRirIsInvalid))
    expect(report).toContain('Property failed after')
    expect(report).toContain('rpe Set count')
  })
})

const expectedWeighIns = (readings, profileUnit) => {
  const latest = new Map()
  for (const { date, unit, value } of readings) {
    if (value != null) latest.set(date, { value, unit })
  }
  return [...latest]
    .toSorted(([a], [b]) => a.localeCompare(b))
    .map(([date, { value, unit }]) => ({ date, weight: round1(normalizeWeight(value, unit, profileUnit)) }))
}

const datedWeights = bodyweight => bodyweight.map(({ date, weight }) => ({ date, weight }))

const assertWeighInImport = (parsed, expected, profileUnit) => {
  expect(parsed.kind, 'parsed kind').toBe('bodyweight')
  expect(datedWeights(parsed.bodyweight), 'parsed weigh-ins').toEqual(expected)
  expect(parsed.bodyweight.some(row => 'unit' in row), 'unit stamp').toBe(false)

  const profile = { ...freshProfile(), unit: profileUnit }
  const merged = mergeImport(profile, parsed)
  expect(merged).toEqual({ added: expected.length, skipped: 0 })
  const admitted = reload(profile)
  assertProfileInvariants(admitted)
  expect(admitted.bodyweight.some(row => 'unit' in row), 'stored unit stamp').toBe(false)
  expect(datedWeights(admitted.bodyweight), 'stored weigh-ins').toEqual(expected)
}

const bodyweightDate = fc.constantFrom('2026-08-08', '2026-08-09', '2026-08-10')
/** @type {fc.Arbitrary<Cell>} */
const validWeighIn = amountCell(fc.oneof(
  fc.integer({ min: 1, max: 300 }),
  fc.integer({ min: 10, max: 3000 }).map(n => n / 10),
))
const REFUSED_WEIGH_INS = [
  { text: '0', stored: 0 }, { text: '-80', stored: -80 }, { text: '-0.5', stored: -0.5 }, { text: '', stored: 0 }, { text: 'x', stored: 0 },
]
const refusedWeighIn = fc.constantFrom(...REFUSED_WEIGH_INS.map(({ text }) => cell(text, null)))
const bodyweightRow = (/** @type {fc.Arbitrary<Cell>} */ weight) => fc.record({ date: bodyweightDate, unit: unitCell, weight })
  .map(row => ({ date: row.date, unit: row.unit.value, value: row.weight.value, cells: [row.date, row.weight.text, row.unit.text] }))

const bodyweightRows = fc.tuple(
  bodyweightRow(validWeighIn),
  bodyweightRow(validWeighIn),
  bodyweightRow(refusedWeighIn),
  fc.array(bodyweightRow(fc.oneof({ weight: 4, arbitrary: validWeighIn }, { weight: 1, arbitrary: refusedWeighIn })), { maxLength: 4 }),
).map(([first, second, refused, rest]) => [first, second, refused, ...rest])

const BODYWEIGHT_HEADER = 'Date,Weight,Unit'
const bodyweightText = rows => [BODYWEIGHT_HEADER, ...rows.map(row => row.cells.join(','))].join('\n')

const importedBodyweightCsv = parse => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), bodyweightRows),
  ([profileUnit, rows]) => {
    const parsed = parse(bodyweightText(rows), builtIns, { unit: profileUnit })
    assertWeighInImport(parsed, expectedWeighIns(rows, profileUnit), profileUnit)
    expect(parsed.skipped, 'skipped row count').toBe(rows.filter(row => row.value == null).length)
  },
)

const keepsNonPositiveWeighIns = (text, catalogue, opts) => {
  const parsed = /** @type {import('./import-csv.ts').ParsedBodyweightImport} */ (parseImport(text, catalogue, opts))
  if (parsed.kind !== 'bodyweight') return parsed
  for (const line of text.split('\n').slice(1)) {
    const [date, weight] = line.split(',')
    const refused = REFUSED_WEIGH_INS.find(row => row.text === weight)
    if (refused) parsed.bodyweight.push({ date, weight: refused.stored })
  }
  return parsed
}

describe('CSV weigh-in import', () => {
  it('stores only positive weigh-ins and matches the last valid row for each day', async () => {
    expect(await failureOf(importedBodyweightCsv(parseImport))).toBeNull()
  })

  it('catches an import that keeps non-positive weigh-ins', async () => {
    const report = await failureInCI(importedBodyweightCsv(keepsNonPositiveWeighIns))
    expect(report).toContain('Property failed after')
    expect(report).toContain('parsed weigh-ins')
  })
})

const AH_DAY0 = '2026-08-08'
const AH_DAY1 = '2026-08-09'
const ahDay = fc.constantFrom(AH_DAY0, AH_DAY1, '2026-08-10')
const badAhValue = fc.constantFrom('0', '0.0', '-80', '-0.5', 'abc', '', 'none').map(text => cell(text, null))
const anyAhValue = fc.oneof(
  { weight: 3, arbitrary: validWeighIn },
  { weight: 1, arbitrary: badAhValue },
)
const ahRecord = (/** @type {fc.Arbitrary<string>} */ date, /** @type {fc.Arbitrary<Cell>} */ value) => fc.record({ date, unit: unitCell, weight: value })
  .map(({ date: day, unit, weight }) => ({ date: day, unit: unit.value, unitText: unit.text, value: weight.value, text: weight.text }))

const appleHealthRecords = fc.tuple(
  ahRecord(fc.constant(AH_DAY0), validWeighIn),
  ahRecord(fc.constant(AH_DAY1), validWeighIn),
  ahRecord(fc.constantFrom(AH_DAY0, AH_DAY1), anyAhValue),
  ahRecord(ahDay, badAhValue),
  fc.array(ahRecord(ahDay, anyAhValue), { maxLength: 3 }),
).map(([first, second, duplicate, bad, rest]) => [first, second, duplicate, bad, ...rest])

const appleHealthRecordXml = row =>
  `<Record type="HKQuantityTypeIdentifierBodyMass" unit="${row.unitText}" startDate="${row.date} 07:00:00 +0100" value="${row.text}"/>`
const appleHealthXml = records =>
  `<?xml version="1.0"?>\n<HealthData>${records.map(appleHealthRecordXml).join('\n')}</HealthData>`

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

const importedAppleHealth = reader => fc.property(
  fc.tuple(fc.constantFrom('kg', 'lb'), appleHealthRecords, chunkSizes),
  ([profileUnit, records, sizes]) => {
    const text = appleHealthXml(records)
    const expected = expectedWeighIns(records, profileUnit)
    const opts = { unit: profileUnit }
    for (const parsed of [reader.whole(text, opts), reader.chunks(text, opts, sizes)]) {
      expect(parsed.source).toBe('Apple Health')
      assertWeighInImport(parsed, expected, profileUnit)
    }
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
    const report = await failureInCI(importedAppleHealth(lastRecordUnitForAll))
    expect(report).toContain('Property failed after')
    expect(report).toContain('parsed weigh-ins')
  })
})
