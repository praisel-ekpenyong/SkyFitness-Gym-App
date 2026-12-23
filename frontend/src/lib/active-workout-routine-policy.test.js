import { describe, it, expect } from 'vitest'
import { act, activeEntriesView } from './active-workout.ts'
import { readProspectivePrescription } from './prospective-prescription.ts'
import { SCHEMA_VERSION, normalizeState } from './profile/index.ts'

const BENCH = '0025'
const INCLINE = '0047'
const target = { id: BENCH, sets: 3, reps: 5, weight: 60 }

/** @returns {any} */
const profileWith = (prog, ex = [target]) => ({
  schemaVersion: SCHEMA_VERSION,
  unit: 'kg', sound: 'off', restSec: 90,
  routines: [{ id: 'r1', name: 'Push', icon: 'x', ...(prog ? { prog } : {}), ex }],
  workouts: [], exWeights: {}, customEx: [], bodyweight: [], week: {}, dayPlan: {},
})

const toggleAll = (S, entry = 0) => S.active.entries[entry].sets.forEach((_, set) => act(S, { type: 'toggle', entry, set }))

/**
 * @param {string} [prog]
 * @param {any[]} [ex]
 */
const started = (prog, ex) => {
  const S = profileWith(prog, ex)
  act(S, { type: 'begin', routineId: 'r1' })
  return S
}

const summary = S => readProspectivePrescription(S.active, S).progressionItems().map(({ policy, weight, reps }) => ({ policy, weight, reps }))
const cues = S => S.active.entries[0].sets.map((_, set) => activeEntriesView(S)[0].milestone(set))
const recorded = S => /** @type {any} */ (act(S, { type: 'finish' })).result.workout.entries.map(e => e.plan)

const changes = {
  'turned off': S => { S.routines[0].prog = 'off' },
  'switched to double': S => { S.routines[0].prog = 'double' },
  'deleted': S => { S.routines = [] },
}

describe('the Routine Progression policy of a running workout', () => {
  /** @type {Array<[string, object]>} */
  const starts = [['linear', { kind: 'up', weight: 62.5 }], ['double', { kind: 'up', weight: 62.5, reps: 3 }]]
  for (const [start, expected] of starts) {
    for (const [name, change] of Object.entries(changes)) {
      if (name === `switched to ${start}`) continue
      it(`stays ${start} when the Routine is ${name}`, () => {
        const S = started(start)
        toggleAll(S)
        const before = { summary: summary(S), cues: cues(S) }
        change(S)
        expect({ summary: summary(S), cues: cues(S) }).toEqual(before)
        expect(recorded(S)).toEqual([expected])
      })
    }
  }

  it('stays linear when a Routine that named none is switched', () => {
    const S = started(undefined)
    toggleAll(S)
    S.routines[0].prog = 'off'
    expect(recorded(S)).toEqual([{ kind: 'up', weight: 62.5 }])
  })

  it('applies to an exercise added after the Routine changed', () => {
    const S = started('off')
    S.routines[0].prog = 'linear'
    act(S, { type: 'addExercise', exId: INCLINE, target: { sets: 1, reps: 5, weight: 40 } })
    toggleAll(S, 1)
    expect(recorded(S)).toEqual([{ kind: 'off' }])
  })

  it('applies to a replacement made after the Routine changed', () => {
    const S = started('off')
    S.routines[0].prog = 'linear'
    act(S, { type: 'replaceExercise', entry: 0, exId: INCLINE, target: { sets: 1, reps: 5, weight: 40 } })
    toggleAll(S)
    expect(recorded(S)).toEqual([{ kind: 'off' }])
  })

  it('leaves an exercise with its own policy alone', () => {
    const S = started('off', [{ ...target, prog: 'linear' }])
    toggleAll(S)
    expect(recorded(S)).toEqual([{ kind: 'up', weight: 62.5 }])
  })

  it('survives a reload', () => {
    const S = started('linear')
    toggleAll(S)
    const reloaded = normalizeState(JSON.parse(JSON.stringify(S)), Date.now())
    reloaded.routines[0].prog = 'off'
    expect(recorded(reloaded)).toEqual([{ kind: 'up', weight: 62.5 }])
  })

  it('reads the live Routine for a workout begun before the policy was kept', () => {
    const S = started('linear')
    delete S.active.routineProg
    toggleAll(S)
    S.routines[0].prog = 'off'
    expect(recorded(S)).toEqual([{ kind: 'off' }])
  })

  it('is taken from the new Routine setting by the next workout', () => {
    const S = started('linear')
    toggleAll(S)
    S.routines[0].prog = 'off'
    act(S, { type: 'finish' })
    act(S, { type: 'begin', routineId: 'r1' })
    toggleAll(S)
    expect(recorded(S)).toEqual([{ kind: 'off' }])
  })
})
