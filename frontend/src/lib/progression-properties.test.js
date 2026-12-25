import * as fc from 'fast-check'
import { describe, expect, it, vi } from 'vitest'
import { act } from './active-workout.ts'
import { MAX_BW_SETS } from './progression.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { freshProfile } from './profile/index.ts'
import { failureInCI, failureOf } from '../test/properties.js'

/** @typedef {import('./types.ts').Profile} Profile */
/** @typedef {import('./types.ts').Target} Target */
/** @typedef {import('./types.ts').Workout} Workout */
/** @typedef {import('./types.ts').SetRow} SetRow */
/** @typedef {import('./types.ts').Prescription} Prescription */
/** @typedef {import('./types.ts').PrescriptionRecord | Prescription | null | undefined} Asked */
/** @typedef {import('./active-workout.ts').ActiveCommand} ActiveCommand */

/** @typedef {'hit' | 'over' | 'miss' | 'stall' | 'drop' | 'partial'} Action */
/** @typedef {{ policy: 'linear' | 'greyskull' | 'double' | 'time', target: Target, actions: Action[] }} Scenario */
/** @typedef {Pick<Prescription, 'kind' | 'weight' | 'reps' | 'sec' | 'sets' | 'why'>} View */
/** @typedef {{ hit: boolean, load: number, sets: number, reps: number, sec: number }} Logged */

/**
 * @typedef {object} Lift
 * @property {'loaded' | 'bodyweight'} name
 * @property {'r' | 'sec'} field
 * @property {(action: Action, asked: Asked, target: Target, count: number) => number[]} amounts
 * @property {(sets: SetRow[], asked: Asked, target: Target) => boolean} reached
 * @property {(view: View, logged: Logged) => boolean} advanced
 * @property {(view: View, logged: Logged, context: { target: Target, bounceBack: boolean }) => boolean} heldOnPurpose
 */

const LOADED = '0025'
const BODYWEIGHT = '0259'
const TIMED = '3544'

const FALL_SHORT = /came up short|same target again|at the same weight|every rep this time|miss once more|tough workouts/i

/** @param {number | undefined} value */
const positiveOf = value => (typeof value === 'number' && value > 0 ? value : null)

/** @param {number} count @param {number} value */
const every = (count, value) => Array.from({ length: count }, () => value)

/** @type {Lift} */
const loadedLift = {
  name: 'loaded',
  field: 'r',
  amounts: (action, _, target, count) => {
    const top = target.reps
    const bottom = target.repsMin ?? Math.max(1, top - 2)
    const reps = { hit: top, over: top + 2, miss: Math.max(1, top - 1), stall: bottom, drop: bottom, partial: top }[action]
    const amounts = every(count, reps)
    if (action === 'drop') amounts[0] = Math.max(1, bottom - 1)
    if (action === 'over' && target.prog === 'greyskull') amounts[count - 1] = top * 2 + 1
    return amounts
  },
  reached: (sets, _, target) => sets.every(set => set.r >= target.reps),
  advanced: (view, logged) => view.weight > logged.load,
  heldOnPurpose: (view, logged, { target, bounceBack }) =>
    bounceBack && view.kind === 'hold' && view.weight === logged.load && view.reps === target.reps,
}

/** @param {Asked} asked @param {Target} target */
const askedReps = (asked, target) => positiveOf(asked?.reps) ?? target.reps

/** @type {Lift} */
const bodyweightLift = {
  name: 'bodyweight',
  field: 'r',
  amounts: (action, asked, target, count) => {
    const reps = askedReps(asked, target)
    const short = Math.max(1, reps - 1)
    return every(count, { hit: reps, over: reps + 1, miss: short, stall: short, drop: short, partial: reps }[action])
  },
  reached: (sets, asked, target) => sets.every(set => set.r >= askedReps(asked, target)),
  advanced: (view, logged) => {
    const sets = view.sets ?? logged.sets
    return sets > logged.sets || (sets === logged.sets && view.reps > logged.reps)
  },
  heldOnPurpose: (view, logged) => view.kind === 'hold'
    && logged.sets === MAX_BW_SETS
    && (view.sets ?? logged.sets) === MAX_BW_SETS
    && view.reps === logged.reps,
}

/** @param {Asked} asked @param {Target} target */
const askedSeconds = (asked, target) => positiveOf(asked?.sec) ?? target.sec

/** @type {Lift} */
const holdLift = {
  name: 'bodyweight',
  field: 'sec',
  amounts: (action, asked, target, count) => {
    const sec = askedSeconds(asked, target)
    const short = Math.max(1, sec - 1)
    return every(count, { hit: sec, over: sec + 3, miss: short, stall: short, drop: short, partial: sec }[action])
  },
  reached: (sets, asked, target) => sets.every(set => set.sec >= askedSeconds(asked, target)),
  advanced: (view, logged) => view.sec > logged.sec,
  heldOnPurpose: () => false,
}

/** @param {Target} target */
const liftOf = target => {
  if (target.mode === 'time') return holdLift
  return target.weight ? loadedLift : bodyweightLift
}

/** @typedef {{ act: typeof act, read: typeof readProspectivePrescription }} Engine */

/** @param {Profile} S @param {Engine} engine @param {Target} target @param {Action} action @returns {Logged} */
const logWorkout = (S, engine, target, action) => {
  const lift = liftOf(target)
  const { plan, sets } = S.active.entries[0]
  const amounts = lift.amounts(action, plan, target, sets.length)
  const ticked = action === 'partial' ? Math.max(1, amounts.length - 1) : amounts.length
  amounts.slice(0, ticked).forEach((value, set) => {
    engine.act(S, { type: 'editSet', entry: 0, set, field: lift.field, value })
    engine.act(S, { type: 'toggle', entry: 0, set })
  })
  const rows = S.active.entries[0].sets
  const done = rows.filter(set => set.done)
  return {
    hit: done.length === rows.length && lift.reached(done, plan, target),
    load: Math.max(0, ...done.map(set => set.weight ?? 0)),
    sets: done.length,
    reps: Math.min(...done.map(set => set.r ?? 0)),
    sec: Math.min(...done.map(set => set.sec ?? 0)),
  }
}

const bounceBackLedger = () => {
  /** @type {Array<{ load: number, afterDrop: boolean, hits: number, endedInHit: boolean }>} */
  const runs = []
  return (/** @type {Logged} */ { load, hit }, /** @type {View['kind']} */ prescribedKind) => {
    if (runs.at(-1)?.load !== load) runs.push({ load, afterDrop: prescribedKind === 'down', hits: 0, endedInHit: false })
    const run = runs[runs.length - 1]
    run.hits += Number(hit)
    run.endedInHit = hit
    const beforeTheHeavierRun = runs.at(-3)
    return hit && run.hits === 1 && run.afterDrop && beforeTheHeavierRun?.load === load && beforeTheHeavierRun.endedInHit
  }
}

/** @param {View} view @param {Logged} logged @param {{ target: Target, bounceBack: boolean }} context */
const hitProblems = (view, logged, context) => {
  const lift = liftOf(context.target)
  const problems = []
  if (!lift.heldOnPurpose(view, logged, context)) {
    if (view.kind === 'hold') problems.push('Hit reads as a fall-short hold')
    if (view.kind !== 'up') problems.push('Hit must advance with kind up')
    if (!lift.advanced(view, logged)) problems.push('Hit lowered or held the working value')
  }
  if (FALL_SHORT.test((view.why ?? []).join(' '))) problems.push('Hit has a fall-short why')
  return problems.map(problem => `${problem}: logged ${JSON.stringify(logged)}, got ${JSON.stringify(view)}`)
}

/** @param {Prescription} p @returns {View} */
const shown = ({ kind, weight, reps, sec, sets, why }) => ({ kind, weight, reps, sec, sets, why })

/** @param {number} day */
const onDay = day => vi.setSystemTime(new Date(2026, 0, day, 12))

/** @param {Target} target @returns {Profile} */
const profileFor = target => ({ ...freshProfile(), routines: [{ id: 'r1', name: 'Core', icon: '', ex: [{ ...target }] }] })

/** @param {Scenario} scenario @param {Engine} engine @param {Set<string>} [reached] */
const runScenario = ({ policy, target, actions }, engine, reached) => {
  const S = profileFor(target)
  const isBounceBack = bounceBackLedger()
  const violations = []
  /** @type {View['kind']} */
  let prescribedKind = 'first'
  onDay(1)
  engine.act(S, { type: 'begin', routineId: 'r1' })
  actions.forEach((action, i) => {
    const logged = logWorkout(S, engine, target, action)
    const context = { target, bounceBack: isBounceBack(logged, prescribedKind) }
    const during = shown(engine.read(S.active, S).items[0].prescription)
    prescribedKind = during.kind
    const outcome = `${policy} ${liftOf(target).name}`
    reached?.add(`${outcome} ${logged.hit ? 'Hit' : 'Miss'} ${during.kind}`)
    if (logged.hit && actions[i - 1] === 'partial') reached?.add(`${outcome} Hit after a partial Workout`)
    const { result } = /** @type {{ result: { workout: Workout } }} */ (engine.act(S, { type: 'finish' }))
    const summary = shown(engine.read({ ...result.workout, cur: 0 }, S).progressionItems()[0])
    onDay(i + 2)
    engine.act(S, { type: 'begin', routineId: 'r1' })
    const start = shown(/** @type {Prescription} */ (S.active.entries[0].plan))
    for (const [label, view] of Object.entries({ during, summary, start })) {
      const at = `Workout ${i + 1} (${action}) ${label}`
      if (JSON.stringify(view) !== JSON.stringify(during)) {
        violations.push(`${at} disagrees with during: ${JSON.stringify(view)} vs ${JSON.stringify(during)}`)
      }
      if (logged.hit) violations.push(...hitProblems(view, logged, context).map(problem => `${at}: ${problem}`))
    }
  })
  engine.act(S, { type: 'discard' })
  if (violations.length) {
    throw new Error(`Progression property failed for ${JSON.stringify({ policy, target, actions })}:\n${violations.join('\n')}`)
  }
}

/** @param {number} count @param {Action} action */
const times = (count, action) => Array.from({ length: count }, () => action)

/** @type {Action[][]} */
const COMMON_BLOCKS = [['hit'], ['over'], ['miss'], ['partial', 'hit']]
/** @type {Action[][]} */
const LOADED_BLOCKS = [...COMMON_BLOCKS, times(4, 'miss'), times(5, 'stall'), ['drop'], ['hit', 'drop', 'hit']]
/** @type {Action[][]} */
const HOLD_BLOCKS = [...COMMON_BLOCKS, times(4, 'miss')]
/** @type {Action[][]} */
const BODYWEIGHT_BLOCKS = [...COMMON_BLOCKS, times(4, 'hit')]

/** @param {Action[][]} blocks */
const actionsFrom = blocks => fc.array(fc.constantFrom(...blocks), { minLength: 3, maxLength: 6, size: 'max' })
  .map(picked => picked.flat())

const loadedShape = {
  sets: fc.integer({ min: 2, max: 5 }),
  weight: fc.integer({ min: 8, max: 40 }).map(n => n * 2.5),
  inc: fc.constantFrom(2.5, 5, 10),
}

/** @param {'linear' | 'greyskull'} policy */
const loadedRepsScenario = policy => fc.record({
  policy: fc.constant(policy),
  target: fc.record({ ...loadedShape, reps: fc.integer({ min: 3, max: 8 }) })
    .map(shape => ({ ...shape, id: LOADED, mode: /** @type {const} */ ('reps'), prog: policy })),
  actions: actionsFrom(LOADED_BLOCKS),
})

const doubleLoadedScenario = fc.record({
  policy: fc.constant(/** @type {const} */ ('double')),
  target: fc.record({ ...loadedShape, repsMin: fc.integer({ min: 5, max: 10 }), width: fc.integer({ min: 1, max: 4 }) })
    .map(({ width, ...shape }) => ({
      ...shape, id: LOADED, mode: /** @type {const} */ ('reps'), prog: /** @type {const} */ ('double'), reps: shape.repsMin + width,
    })),
  actions: actionsFrom(LOADED_BLOCKS),
})

const timeScenario = fc.record({
  policy: fc.constant(/** @type {const} */ ('time')),
  target: fc.record({
    sets: fc.integer({ min: 2, max: 4 }),
    sec: fc.integer({ min: 20, max: 60 }),
    inc: fc.constantFrom(5, 10, 15),
  }).map(shape => ({
    ...shape, id: TIMED, mode: /** @type {const} */ ('time'), weight: 0, bodyweight: true, prog: /** @type {const} */ ('time'),
  })),
  actions: actionsFrom(HOLD_BLOCKS),
})

/** @param {'linear' | 'greyskull' | 'double'} policy */
const bodyweightScenario = policy => fc.record({
  policy: fc.constant(policy),
  target: fc.record({
    sets: fc.integer({ min: 3, max: 5 }),
    reps: fc.integer({ min: 8, max: 12 }),
    extra: fc.integer({ min: 0, max: 1 }),
  }).map(({ extra, ...shape }) => ({
    ...shape, id: BODYWEIGHT, mode: /** @type {const} */ ('reps'), repsMax: shape.reps + extra, weight: 0, bodyweight: true, prog: policy,
  })),
  actions: actionsFrom(BODYWEIGHT_BLOCKS),
})

const scenarioArbitrary = fc.oneof(
  loadedRepsScenario('linear'),
  loadedRepsScenario('greyskull'),
  doubleLoadedScenario,
  timeScenario,
  bodyweightScenario('linear'),
  bodyweightScenario('greyskull'),
  bodyweightScenario('double'),
)

/** @param {Engine} engine @param {fc.Arbitrary<Scenario>} [arbitrary] @param {Set<string>} [reached] */
const progressionProperty = (engine, arbitrary = scenarioArbitrary, reached) => fc.property(arbitrary, scenario => {
  vi.useFakeTimers({ toFake: ['Date'] })
  try {
    runScenario(scenario, engine, reached)
  } finally {
    vi.useRealTimers()
  }
})

/** @type {Engine} */
const realEngine = { act, read: readProspectivePrescription }

/** @type {Engine} */
const loweringEngine = {
  ...realEngine,
  act: (S, command) => {
    const result = act(S, command)
    const plan = command.type === 'begin' ? S.active?.entries?.[0]?.plan : null
    if (plan && plan.kind !== 'first' && plan.kind !== 'off') {
      if (typeof plan.weight === 'number' && plan.weight > 0) plan.weight = plan.weight / 2
      if (typeof plan.sec === 'number' && plan.sec > 0) plan.sec = plan.sec / 2
      if (typeof plan.reps === 'number' && plan.reps > 0) plan.reps = Math.max(1, Math.floor(plan.reps / 2))
      if (typeof plan.sets === 'number' && plan.sets > 1) plan.sets -= 1
    }
    return result
  },
}

/** @type {Engine} */
const planAsPrescribedEngine = {
  ...realEngine,
  act: (S, command) => {
    const result = act(S, command)
    if (command.type === 'finish') {
      for (const entry of S.workouts.at(-1)?.entries ?? []) entry.prescribed = entry.plan ? { ...entry.plan } : null
    }
    return result
  },
}

const EXPECTED_OUTCOMES = [
  ...['linear', 'greyskull', 'double'].flatMap(policy => [
    `${policy} loaded Hit up`,
    `${policy} loaded Hit after a partial Workout`,
    `${policy} bodyweight Hit up`,
    `${policy} bodyweight Hit hold`,
    `${policy} bodyweight Miss hold`,
    `${policy} bodyweight Hit after a partial Workout`,
  ]),
  'linear loaded Miss hold',
  'linear loaded Miss deload',
  'greyskull loaded Miss deload',
  'double loaded Hit hold',
  'double loaded Miss hold',
  'double loaded Miss deload',
  'double loaded Miss down',
  'time bodyweight Hit up',
  'time bodyweight Miss hold',
  'time bodyweight Miss deload',
  'time bodyweight Hit after a partial Workout',
]

describe('progression after a Hit', () => {
  it('never lowers the working value and keeps every Prescription view in agreement', async () => {
    const reached = new Set()
    expect(await failureOf(progressionProperty(realEngine, scenarioArbitrary, reached))).toBeNull()
    expect([...reached]).toEqual(expect.arrayContaining(EXPECTED_OUTCOMES))
  })

  it('catches a progression that lowers the next working value', async () => {
    const report = await failureInCI(progressionProperty(loweringEngine))
    expect(report).toContain('Property failed after')
    expect(report).toContain('Hit lowered or held')
  })

  it.each([
    ['add-time', timeScenario],
    ['bodyweight', bodyweightScenario('linear')],
  ])('catches a #522-style reading that judges a finished %s Workout against its plan', async (_, arbitrary) => {
    const report = await failureInCI(progressionProperty(planAsPrescribedEngine, arbitrary))
    expect(report).toContain('Property failed after')
    expect(report).toContain('Hit reads as a fall-short hold')
  })
})
