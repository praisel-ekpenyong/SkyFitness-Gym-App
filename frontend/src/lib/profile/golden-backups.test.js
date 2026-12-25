import { readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { backupJson, prepareBackup, SCHEMA_VERSION } from './index.ts'
import { admit } from './admit.ts'

const NOW = new Date(2026, 11, 22, 12).getTime()
const FIXTURES = join(import.meta.dirname, 'fixtures')
const readText = name => readFileSync(join(FIXTURES, name), 'utf8')
const readJson = name => JSON.parse(readText(name))

const VERSIONS = Array.from({ length: SCHEMA_VERSION + 1 }, (_, version) => version)
const backupOf = version => readJson(`backup-v${version}.json`)
const expectedProfile = () => readJson('profile.json')

const show = value => (value === undefined ? 'nothing' : JSON.stringify(value))

function differences(actual, expected, path = '') {
  const nested = [actual, expected].every(v => v !== null && typeof v === 'object') &&
    Array.isArray(actual) === Array.isArray(expected)
  if (!nested) return Object.is(actual, expected) ? [] : [`${path}: expected ${show(expected)}, got ${show(actual)}`]
  const keys = [...new Set([...Object.keys(expected), ...Object.keys(actual)])]
  return keys.flatMap(key => differences(actual[key], expected[key], path ? `${path}.${key}` : key))
}

const dropKeys = (row, keys) => Object.fromEntries(Object.entries(row).filter(([key]) => !keys.includes(key)))

const withoutRowIds = profile => ({
  ...profile,
  routines: profile.routines.map(routine => ({ ...routine, ex: routine.ex.map(row => dropKeys(row, ['rowId'])) })),
})

function expectedFrom(version) {
  const profile = expectedProfile()
  const entries = profile.workouts.flatMap(workout => workout.entries)
  if (version < 3) {
    profile.askWeighIn = true
    for (const entry of entries) delete entry.group
  }
  if (version > 0) return profile
  for (const entry of entries) {
    entry.sets = entry.sets.map(set => dropKeys(set, ['id']))
    entry.target = dropKeys(entry.target, ['rowId'])
  }
  return { ...withoutRowIds(profile), sex: null, birthYear: null, trainingStyle: 'standard', volumeRanges: {} }
}

function profileProblems(profile, expected, version) {
  return differences(version === 0 ? withoutRowIds(profile) : profile, expected)
}

function restoreProblems(file, version) {
  const { profile, droppedByCollection } = prepareBackup(file, NOW)
  const dropped = Object.entries(droppedByCollection).map(([name, count]) => `${name}: ${count} dropped`)
  return [...dropped, ...profileProblems(profile, dropKeys(expectedFrom(version), ['_ts']), version)]
}

const setLines = profile => profile.workouts.flatMap(workout => workout.entries.flatMap(entry => entry.sets.map(set => [
  workout.date, workout.unit, entry.id,
  ...['weight', 'r', 'sec', 'min', 'speed', 'rir', 'phase'].filter(key => key in set).map(key => `${key} ${set[key]}`),
  set.done ? 'done' : 'not done',
].join(' | '))))

describe('golden backups', () => {
  it('has one committed file for every schema version Sky can read', () => {
    expect(readdirSync(FIXTURES).filter(name => name.startsWith('backup-')).sort())
      .toEqual(VERSIONS.map(version => `backup-v${version}.json`).sort())
  })

  it.each(VERSIONS)('stores version %i in its file', version => {
    expect(backupOf(version).schemaVersion ?? 0).toBe(version)
  })

  it.each(VERSIONS)('restores the version-%i file to the expected Profile and drops nothing', version => {
    expect(restoreProblems(backupOf(version), version)).toEqual([])
  })

  it.each(VERSIONS)('admits the version-%i data to the same Profile when it is opened instead of restored', version => {
    expect(profileProblems(admit(backupOf(version)), expectedFrom(version), version)).toEqual([])
  })

  it('gives each Routine exercise saved before row ids its own id', () => {
    const ids = prepareBackup(backupOf(0), NOW).profile.routines.flatMap(routine => routine.ex.map(row => row.rowId))
    expect(ids).toEqual([expect.stringMatching(/./), expect.stringMatching(/./), expect.stringMatching(/./)])
    expect(new Set(ids).size).toBe(3)
  })

  it.each(VERSIONS)('keeps the Workout count, set values and units of the version-%i file', version => {
    const file = backupOf(version)
    const { profile } = prepareBackup(file, NOW)
    expect(file.workouts).toHaveLength(3)
    expect(profile.workouts).toHaveLength(3)
    expect(profile.unit).toBe('lb')
    expect(setLines(profile)).toEqual([
      '2026-10-05 | kg | 0025 | weight 40 | r 10 | phase warmup | done',
      '2026-10-05 | kg | 0025 | weight 60 | r 8 | rir 2 | done',
      '2026-10-05 | kg | 0025 | weight 60 | r 7 | rir 0 | done',
      '2026-10-05 | kg | 0025 | weight 60 | r 6 | not done',
      '2026-10-05 | kg | cx7landmine | weight 25 | r 12 | done',
      '2026-10-05 | kg | cx7landmine | weight 27.5 | r 10 | done',
      '2026-10-07 | lb | 0043 | weight 135 | r 5 | phase warmup | done',
      '2026-10-07 | lb | 0043 | weight 185 | r 5 | done',
      '2026-10-07 | lb | 0043 | weight 187.5 | r 4 | done',
      '2026-10-09 | kg | 2135 | weight 10 | sec 60 | done',
      '2026-10-09 | kg | 2135 | weight 0 | sec 45 | done',
      '2026-10-09 | kg | 0685 | min 25 | speed 10.5 | done',
    ])
    expect(profile.bodyweight.map(({ date, weight, unit }) => [date, weight, unit])).toEqual([
      ['2026-10-01', 177.2, undefined],
      ['2026-10-08', 80.1, 'kg'],
      ['2026-10-15', 175.9, 'lb'],
    ])
    expect(profile.customEx.map(({ id, name, bodyPart }) => [id, name, bodyPart]))
      .toEqual([['cx7landmine', 'Landmine press', 'shoulders']])
    expect(profile.routines.map(({ name, icon, ex }) => [name, icon, ex.map(row => row.id)]))
      .toEqual([['Push', '💪', ['0025', 'cx7landmine']], ['Legs', 'barbell', ['0043']]])
  })
})

const CORRUPTED = {
  0: {
    damage: file => { delete file.workouts[0].entries[0].sets[1].reps },
    problems: ['workouts.0.entries.0.sets.1.r: expected 8, got nothing'],
  },
  1: {
    damage: file => { file.workouts[2].entries[0].sets[1].seconds = 54 },
    problems: ['workouts.2.entries.0.sets.1.sec: expected 45, got 54'],
  },
  2: {
    damage: file => { file.workouts[1].unit = 'kg' },
    problems: ['workouts.1.unit: expected "lb", got "kg"'],
  },
  3: {
    damage: file => { file.bodyweight[2].w = 'heavy' },
    problems: [
      'bodyweight: 1 dropped',
      'bodyweight.2: expected {"date":"2026-10-15","weight":175.9,"t":1792045200000,"unit":"lb"}, got nothing',
    ],
  },
}

describe('a corrupted golden backup', () => {
  it('has a corrupted copy for every schema version', () => {
    expect(Object.keys(CORRUPTED)).toEqual(VERSIONS.map(String))
  })

  it.each(VERSIONS)('makes the version-%i golden check name what was damaged', version => {
    const file = backupOf(version)
    CORRUPTED[version].damage(file)
    expect(restoreProblems(file, version)).toEqual(CORRUPTED[version].problems)
  })
})

describe('the export contract', () => {
  it('writes the current Profile as the committed current-version backup, byte for byte', () => {
    expect(
      backupJson(expectedProfile()) + '\n',
      'the backup format changed: if files already exported still restore, run npm run golden:backup and review the diff; if they do not, add an upgrade step first',
    ).toBe(readText(`backup-v${SCHEMA_VERSION}.json`))
  })
})
