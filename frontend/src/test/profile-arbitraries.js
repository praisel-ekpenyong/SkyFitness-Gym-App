import * as fc from 'fast-check'
import { SCHEMA_VERSION } from '../lib/profile/index.ts'

const junk = fc.jsonValue({ maxDepth: 2 })
const orJunk = (arbitrary, weight = 8) => fc.oneof({ weight, arbitrary }, { weight: 1, arbitrary: junk })
const loose = model => fc.record(model, { requiredKeys: [] })
const rowsOf = row => orJunk(fc.array(orJunk(row), { maxLength: 4 }))

const id = orJunk(fc.constantFrom('a', 'b', 'c', '0025', ''))
const date = orJunk(fc.constantFrom('2026-01-01', '2026-01-02', '2026-01-03'))
const amount = orJunk(fc.oneof(fc.integer({ min: -5, max: 120 }), fc.double({ noNaN: true }), fc.constantFrom('-5', '8', '')))
const flag = orJunk(fc.boolean())

const setRow = loose({
  id, done: flag, warmup: flag, phase: orJunk(fc.constantFrom('', 'warmup')),
  w: amount, weight: amount, r: amount, reps: amount, sec: amount, seconds: amount, rir: amount, rpe: amount,
})
const rowId = orJunk(fc.constantFrom('a', 'b'))
const target = loose({ id, rowId, n: junk, sets: amount, reps: amount, weight: amount })
const entry = fc.record(
  { id, target: orJunk(target), sets: rowsOf(setRow), exercise: loose({ id, n: junk }) },
  { requiredKeys: ['id', 'sets'] },
)
const workoutFields = {
  id, d: date, date, start: amount, end: amount, name: junk, prs: junk, entries: rowsOf(entry),
}
const workout = fc.record(workoutFields, { requiredKeys: ['entries'] })

const storedProfile = fc.record({
  schemaVersion: fc.oneof({ weight: 8, arbitrary: fc.nat({ max: SCHEMA_VERSION }) }, { weight: 1, arbitrary: junk }),
  workouts: rowsOf(workout),
  active: orJunk(loose({ ...workoutFields, cur: amount })),
  routines: rowsOf(loose({ id, name: junk, emoji: junk, icon: junk, ex: rowsOf(target) })),
  bodyweight: rowsOf(loose({ d: date, w: amount })),
  customEx: rowsOf(loose({ id, n: junk, bp: junk, sm: junk })),
  favorites: junk, week: junk, dayPlan: junk, reminder: junk,
  unit: junk, effort: junk, showRir: flag, volumeRanges: junk, birthYear: junk,
}, { requiredKeys: [] })

const asJson = value => JSON.parse(JSON.stringify(value))

export const anyProfileRecord = storedProfile.map(asJson)
export const anyBackup = fc.oneof({ weight: 9, arbitrary: anyProfileRecord }, { weight: 1, arbitrary: junk.map(asJson) })

const loggedSet = fc.record({
  weight: fc.integer({ min: 0, max: 300 }),
  count: fc.integer({ min: 1, max: 60 }),
  timed: fc.boolean(),
  warmup: fc.boolean(),
  rir: fc.option(fc.integer({ min: 0, max: 10 })),
})

export const trainingLog = fc.array(fc.record({
  id: fc.constantFrom('w1', 'w2', 'w3'),
  date: fc.constantFrom('2026-01-01', '2026-01-02', '2026-01-03'),
  exercises: fc.array(fc.array(loggedSet, { maxLength: 4 }), { maxLength: 3 }),
}), { minLength: 1, maxLength: 5 })

const oldCount = ({ timed, count }) => (timed ? { seconds: count } : { reps: count })
const currentCount = ({ timed, count }) => (timed ? { sec: count } : { r: count })
const phaseOf = ({ warmup }) => (warmup ? { phase: 'warmup' } : {})

const WRITERS = [
  { top: { showRir: true }, set: set => ({ ...oldCount(set), ...(set.warmup ? { warmup: true } : {}) }), glyph: 'emoji' },
  { top: { effort: 'rir', exWeights: { '0025': 60 } }, set: set => ({ ...oldCount(set), ...phaseOf(set) }), glyph: 'emoji' },
  { top: { effort: 'rir' }, set: set => ({ ...currentCount(set), ...phaseOf(set) }), glyph: 'emoji' },
]

export function writeProfile(version, log) {
  const writer = WRITERS[version]
  if (!writer) throw new Error(`No writer for schema version ${version}: add one to WRITERS`)
  return {
    ...(version === 0 ? {} : { schemaVersion: version }),
    ...writer.top,
    routines: [{ id: 'r1', name: 'Push', [writer.glyph]: 'barbell', ex: [] }],
    workouts: log.map(({ id, date, exercises }, i) => ({
      id, d: date, start: i, end: i + 1, name: `Workout ${i}`,
      entries: exercises.map(sets => ({
        id: '0025',
        sets: sets.map(set => ({ w: set.weight, done: true, ...(set.rir === null ? {} : { rir: set.rir }), ...writer.set(set) })),
      })),
    })),
  }
}

export const loggedWorkouts = log => log.map(({ date, exercises }, i) => ({
  name: `Workout ${i}`, date,
  sets: exercises.map(sets => sets.map(set => ({
    weight: set.weight, done: true, ...(set.rir === null ? {} : { rir: set.rir }), ...currentCount(set), ...phaseOf(set),
  }))),
}))
