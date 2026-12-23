import * as fc from 'fast-check'
import { describe, expect, it } from 'vitest'
import { act } from './active-workout.ts'
import { MAX_BW_SETS } from './progression.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { SCHEMA_VERSION } from './profile/index.ts'
import { failureInCI, failureOf } from '../test/properties.js'

const LOADED = '0025'
const BODYWEIGHT = '0259'
const TIMED = '3544'

const FALL_SHORT = /came up short|same target again|Same weight — aim|Missed reps/

/** @type {any} */
const profileFor = target => ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg',
  workouts: [],
  active: null,
  routines: [{ id: 'r1', name: 'Core', icon: '', ex: [{ ...target }] }],
})

/** @param {any} p */
const shown = ({ kind, weight, reps, sec, sets, why }) => ({ kind, weight, reps, sec, sets, why })

/** @param {any} S @param {number} day */
const stamp = (S, day) => {
  S.active.id = `w${day}`
  S.active.date = `2026-01-${String(day).padStart(2, '0')}`
  S.active.start = day
}

/** @param {any} value */
const positiveOf = value => (typeof value === 'number' && value > 0 ? value : null)

/** @param {any} why */
const whyText = why => (Array.isArray(why) ? why.join(' ') : '')

/** @param {any[]} sets @param {string} action @param {number} workingHold */
const applyTimeAction = (sets, action, workingHold) => {
  const sec = action === 'hit' ? workingHold
    : action === 'over' ? workingHold + 3
    : Math.max(1, workingHold - 1)
  sets.forEach(set => { set.sec = sec })
}

/** @param {any[]} sets @param {string} action @param {number} prescribedReps */
const applyBodyweightAction = (sets, action, prescribedReps) => {
  const reps = action === 'hit' ? prescribedReps
    : action === 'over' ? prescribedReps + 1
    : Math.max(1, prescribedReps - 1)
  sets.forEach(set => { set.r = reps })
}

/** @param {any[]} sets @param {string} action @param {any} target */
const applyLoadedAction = (sets, action, target) => {
  const top = target.reps
  const bottom = target.repsMin ?? Math.max(1, top - 2)
  if (action === 'drop') {
    sets.forEach((set, i) => { set.r = i === 0 ? Math.max(1, bottom - 1) : bottom })
    return
  }
  const reps = action === 'hit' ? top
    : action === 'over' ? top + 2
    : action === 'stall' ? bottom
    : Math.max(1, top - 1)
  sets.forEach(set => { set.r = reps })
  if (action === 'over' && target.prog === 'greyskull') sets[sets.length - 1].r = top * 2 + 1
}

/** @param {any[]} sets @param {string} mode @param {any} target @param {number} workingHold @param {number} prescribedReps */
const applyPartial = (sets, mode, target, workingHold, prescribedReps) => {
  const done = Math.max(1, sets.length - 1)
  sets.forEach((set, i) => {
    if (i >= done) return
    set.done = true
    if (mode === 'time') set.sec = workingHold
    else if (target.weight === 0) set.r = prescribedReps
    else set.r = target.reps
  })
}

/** @param {any} entry @param {any} asked @param {any} target @param {string} mode @param {string} action */
const applyAction = (entry, asked, target, mode, action) => {
  const sets = entry.sets
  const workingHold = positiveOf(asked?.sec) ?? target.sec
  const prescribedReps = positiveOf(asked?.reps) ?? target.reps
  if (action === 'partial') return applyPartial(sets, mode, target, workingHold, prescribedReps)
  sets.forEach(set => { set.done = true })
  if (mode === 'time') return applyTimeAction(sets, action, workingHold)
  if (target.weight === 0) return applyBodyweightAction(sets, action, prescribedReps)
  return applyLoadedAction(sets, action, target)
}

/** @param {any} entry @param {any} asked @param {any} target @param {string} mode */
const sessionResult = (entry, asked, target, mode) => {
  const sets = entry.sets
  const done = sets.filter(set => set.done)
  const allDone = sets.length > 0 && done.length === sets.length
  if (mode === 'time') {
    const workingHold = positiveOf(asked?.sec) ?? target.sec
    const weakest = Math.min(...done.map(set => set.sec ?? 0))
    return { hit: allDone && weakest >= workingHold, value: weakest }
  }
  const weakestReps = Math.min(...done.map(set => set.r ?? 0))
  if (target.weight === 0) {
    const prescribedReps = positiveOf(asked?.reps) ?? target.reps
    return { hit: allDone && weakestReps >= prescribedReps, value: [done.length, weakestReps] }
  }
  return { hit: allDone && weakestReps >= target.reps, value: Math.max(...done.map(set => set.weight ?? 0)) }
}

/** @param {any} view @param {string} label @param {string} policy @param {any} target @param {number} load @param {boolean} bounceGuard */
const checkLoadedHit = (view, label, policy, target, load, bounceGuard) => {
  const problems = []
  const deliberate = policy === 'double' && bounceGuard && view.kind === 'hold' && view.weight === load && view.reps === target.reps
  if (!deliberate) {
    if (view.kind === 'hold') problems.push(`${label}: Hit reads as a fall-short hold ${JSON.stringify(view)}`)
    if (view.kind !== 'up') problems.push(`${label}: Hit must advance with kind up, got ${JSON.stringify(view)}`)
    if (typeof view.weight !== 'number' || view.weight <= load) problems.push(`${label}: Hit lowered or held load ${load}, got ${JSON.stringify(view)}`)
  }
  if (FALL_SHORT.test(whyText(view.why))) problems.push(`${label}: Hit has fall-short why ${JSON.stringify(view.why)}`)
  return problems
}

/** @param {any} view @param {string} label @param {number} hold */
const checkTimeHit = (view, label, hold) => {
  const problems = []
  if (view.kind === 'hold') problems.push(`${label}: Hit reads as a fall-short hold ${JSON.stringify(view)}`)
  if (view.kind !== 'up') problems.push(`${label}: Hit must advance with kind up, got ${JSON.stringify(view)}`)
  if (typeof view.sec !== 'number' || view.sec <= hold) problems.push(`${label}: Hit lowered or held hold ${hold}, got ${JSON.stringify(view)}`)
  if (FALL_SHORT.test(whyText(view.why))) problems.push(`${label}: Hit has fall-short why ${JSON.stringify(view.why)}`)
  return problems
}

/** @param {any} view @param {string} label @param {number} sessionSets @param {number} sessionReps */
const checkBodyweightHit = (view, label, sessionSets, sessionReps) => {
  const problems = []
  const nextSets = view.sets ?? sessionSets
  const nextReps = view.reps
  const deliberate = view.kind === 'hold'
    && sessionSets === MAX_BW_SETS
    && nextSets === MAX_BW_SETS
    && nextReps === sessionReps
  if (!deliberate) {
    if (view.kind === 'hold') problems.push(`${label}: Hit reads as a fall-short hold ${JSON.stringify(view)}`)
    if (view.kind !== 'up') problems.push(`${label}: Hit must advance with kind up, got ${JSON.stringify(view)}`)
    if (typeof nextReps !== 'number' || nextSets < sessionSets || (nextSets === sessionSets && nextReps <= sessionReps)) {
      problems.push(`${label}: Hit lowered or held bodyweight value [${sessionSets}, ${sessionReps}], got [${nextSets}, ${nextReps}]`)
    }
  }
  if (FALL_SHORT.test(whyText(view.why))) problems.push(`${label}: Hit has fall-short why ${JSON.stringify(view.why)}`)
  return problems
}

/** @param {any} scenario @param {any} view @param {string} label @param {any} result @param {boolean} bounceGuard */
const checkHitView = (scenario, view, label, result, bounceGuard) => {
  if (scenario.mode === 'time') return checkTimeHit(view, label, result.value)
  if (scenario.target.weight === 0) return checkBodyweightHit(view, label, result.value[0], result.value[1])
  return checkLoadedHit(view, label, scenario.policy, scenario.target, result.value, bounceGuard)
}

/** @param {any[]} history @param {(entry: any) => number} valueOf */
const runStart = (history, valueOf) => {
  const value = valueOf(history[history.length - 1])
  let start = history.length - 1
  while (start > 0 && valueOf(history[start - 1]) === value) start -= 1
  return start
}

/** @param {any[]} history @param {number} bottom */
const bounceGuardEligible = (history, bottom) => {
  const load = entry => entry.load
  const start = runStart(history, load)
  if (start < 2) return false
  const w = load(history[start])
  const previous = history[start - 1]
  if (!previous.firstPerformed || previous.firstReps >= bottom) return false
  const above = runStart(history.slice(0, start), load)
  if (above < 1 || !(load(history[above]) > w)) return false
  const before = history[above - 1]
  return load(before) === w && before.hit && history.slice(start).filter(entry => entry.hit).length < 2
}

/** @param {any} scenario @param {any} result @param {string} kind */
const outcomeOf = ({ policy, target }, result, kind) =>
  `${policy} ${target.weight ? 'loaded' : 'bodyweight'} ${result.hit ? 'Hit' : 'Miss'} ${kind}`

/** @param {any} scenario @param {any} engine @param {Set<string>} [reached] */
const runScenario = (scenario, engine, reached) => {
  const S = profileFor(scenario.target)
  const violations = []
  const history = []
  let day = 0
  for (const action of scenario.actions) {
    day += 1
    if (!S.active) engine.act(S, { type: 'begin', routineId: 'r1' })
    stamp(S, day)
    const entry = S.active.entries[0]
    const asked = entry.plan ? { ...entry.plan } : null
    applyAction(entry, asked, scenario.target, scenario.mode, action)
    const result = sessionResult(entry, asked, scenario.target, scenario.mode)
    const first = entry.sets[0]
    history.push({ load: first.weight ?? 0, hit: result.hit, firstPerformed: !!first.done, firstReps: first.r ?? 0 })
    const bounceGuard = scenario.policy === 'double' && scenario.mode === 'reps' && scenario.target.weight > 0
      ? bounceGuardEligible(history, scenario.target.repsMin ?? Math.max(1, scenario.target.reps - 2))
      : false
    const during = shown(engine.read(S.active, S).items[0].prescription)
    reached?.add(outcomeOf(scenario, result, during.kind))
    const { workout } = engine.act(S, { type: 'finish' }).result
    const summary = shown(engine.read(workout, S).progressionItems()[0])
    engine.act(S, { type: 'begin', routineId: 'r1' })
    const start = shown(S.active.entries[0].plan)
    const views = [['during', during], ['summary', summary], ['start', start]]
    for (const [viewLabel, view] of views) {
      if (JSON.stringify(view) !== JSON.stringify(during)) {
        violations.push(`day ${day} (${action}) ${viewLabel} disagrees with during: ${JSON.stringify(view)} vs ${JSON.stringify(during)}`)
      }
      if (result.hit) {
        violations.push(...checkHitView(scenario, view, `day ${day} (${action}) ${viewLabel}`, result, bounceGuard))
      }
    }
  }
  if (S.active) engine.act(S, { type: 'discard' })
  if (violations.length) {
    throw new Error(`Progression property failed for ${JSON.stringify(scenario)}:\n${violations.join('\n')}`)
  }
}

const suffix = actions => fc.array(fc.constantFrom(...actions), { maxLength: 3 })

const loadedRepsScenario = policy => fc.record({
  sets: fc.integer({ min: 2, max: 5 }),
  reps: fc.integer({ min: 3, max: 8 }),
  weight: fc.integer({ min: 8, max: 40 }).map(n => n * 2.5),
  inc: fc.constantFrom(2.5, 5, 10),
  tail: suffix(['hit', 'over', 'miss', 'partial']),
}).map(({ sets, reps, weight, inc, tail }) => ({
  target: { id: LOADED, mode: 'reps', sets, reps, weight, prog: policy, inc },
  policy,
  mode: 'reps',
  actions: ['hit', 'over', 'miss', 'miss', 'miss', 'miss', 'hit', ...tail, 'partial'],
}))

const doubleLoadedScenario = fc.record({
  sets: fc.integer({ min: 2, max: 5 }),
  bottom: fc.integer({ min: 5, max: 10 }),
  width: fc.integer({ min: 1, max: 4 }),
  weight: fc.integer({ min: 8, max: 40 }).map(n => n * 2.5),
  inc: fc.constantFrom(2.5, 5, 10),
  tail: suffix(['hit', 'over', 'miss', 'stall', 'drop', 'partial']),
}).map(({ sets, bottom, width, weight, inc, tail }) => ({
  target: { id: LOADED, mode: 'reps', sets, reps: bottom + width, repsMin: bottom, weight, prog: 'double', inc },
  policy: 'double',
  mode: 'reps',
  actions: ['hit', 'drop', 'over', 'over', 'stall', 'stall', 'stall', 'stall', 'stall', 'hit', ...tail, 'partial'],
}))

const timeScenario = fc.record({
  sets: fc.integer({ min: 2, max: 4 }),
  sec: fc.integer({ min: 20, max: 60 }),
  inc: fc.constantFrom(5, 10, 15),
  tail: suffix(['hit', 'over', 'miss', 'stall', 'partial']),
}).map(({ sets, sec, inc, tail }) => ({
  target: { id: TIMED, mode: 'time', sets, sec, weight: 0, bodyweight: true, prog: 'time', inc },
  policy: 'time',
  mode: 'time',
  actions: ['hit', 'over', 'stall', 'stall', 'stall', 'stall', 'hit', ...tail, 'partial'],
}))

const bodyweightScenario = policy => fc.record({
  sets: fc.integer({ min: 3, max: 5 }),
  reps: fc.integer({ min: 8, max: 12 }),
  extra: fc.integer({ min: 0, max: 1 }),
  tail: suffix(['hit', 'over', 'miss', 'partial']),
}).map(({ sets, reps, extra, tail }) => {
  const repsMax = reps + extra
  const hits = (MAX_BW_SETS - sets + 1) * (repsMax - reps + 1)
  return {
    target: { id: BODYWEIGHT, mode: 'reps', sets, reps, repsMax, weight: 0, bodyweight: true, prog: policy },
    policy,
    mode: 'reps',
    actions: [...Array.from({ length: hits }, () => 'hit'), 'miss', 'hit', ...tail, 'partial'],
  }
})

/** @type {any} */
const scenarioArbitrary = fc.oneof(
  loadedRepsScenario('linear'),
  loadedRepsScenario('greyskull'),
  doubleLoadedScenario,
  timeScenario,
  bodyweightScenario('linear'),
  bodyweightScenario('greyskull'),
  bodyweightScenario('double'),
)

/** @param {any} engine @param {any} [arbitrary] @param {Set<string>} [reached] */
const progressionProperty = (engine, arbitrary = scenarioArbitrary, reached) => fc.property(arbitrary, scenario => {
  runScenario(scenario, engine, reached)
})

const realEngine = {
  act: (S, command) => act(S, command),
  read: (workout, S) => readProspectivePrescription(workout, S),
}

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

const planAsPrescribedEngine = {
  ...realEngine,
  act: (S, command) => {
    const result = /** @type {any} */ (act(S, command))
    if (command.type === 'finish' && result.result?.workout) {
      const stored = S.workouts.find(workout => workout.id === result.result.workout.id)
      for (const entry of stored?.entries ?? []) {
        entry.prescribed = entry.plan ? { ...entry.plan } : null
      }
    }
    return result
  },
}

const EXPECTED_OUTCOMES = [
  ...['linear', 'greyskull', 'double'].flatMap(policy => [
    `${policy} loaded Hit up`,
    `${policy} bodyweight Hit up`,
    `${policy} bodyweight Hit hold`,
    `${policy} bodyweight Miss hold`,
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
  ])('catches a #522-style reading that judges a finished %s session against its plan', async (_, arbitrary) => {
    const report = await failureInCI(progressionProperty(planAsPrescribedEngine, arbitrary))
    expect(report).toContain('Property failed after')
    expect(report).toContain('Hit reads as a fall-short hold')
  })
})
