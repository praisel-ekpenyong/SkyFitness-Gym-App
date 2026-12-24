import {
  createActiveWorkout, discardActiveWorkout, setActiveIndex,
  addActiveExercise, removeActiveExercise, replaceActiveExercise,
  moveActiveExercise, updateActiveExerciseNote
} from './active-session.ts'
import {
  updateActiveSetField, addActiveSet, removeActiveSet, addActiveWarmup,
  pairActiveSuperset, unpairActiveSuperset, holdRef, findHoldRow
} from './active-sets.ts'
import { toggleActiveSet } from './active-toggle.ts'
import { completeActiveWorkout } from './active-finish.ts'
import { activeWorkoutView } from './session-view.ts'
import { setsDone, isEntryIndex, liveActive } from './session-progress.ts'
import { ROW_DEFAULTS } from './set-row.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { cleanupSg } from './supersetFlow.ts'
import { DEV } from './env.ts'
import { assertProfileInvariants, finishedWorkoutSnapshots } from './profile/invariants.ts'
import type { EffectType } from './effect-types.ts'
import type { Profile, Target, SetField, ActiveWorkout, Entry } from './types.ts'
import type { HoldRef } from './active-sets.ts'
import type { LoggedNotice } from './active-toggle.ts'

interface Pin { workout: string, layout: number, entry: number }
interface EffectFields {
  'rest:start': { sec?: number }
  'rest:stop': {  }
  'hold:start': { sec: number, label: string, ref: HoldRef }
  'hold:stop': {  }
  'sound:set': {  }
  'sound:finish': {  }
  notice: { notice: LoggedNotice }
  'open-finish': {  }
}
type EffectOf<K extends EffectType> = { type: K } & EffectFields[K]
export type Effect = { [K in EffectType]: EffectOf<K> }[EffectType]
interface CommandFields {
  begin: { routineId?: string | null, bw?: number | null }
  discard: {  }
  finish: {  }
  toggle: { entry: number, set: number, undo?: boolean }
  startHold: { entry: number, set: number }
  completeHold: { ref: HoldRef, elapsed?: number }
  stopHold: {  }
  addExercise: { exId: string, target?: Partial<Target> }
  goTo: { entry: number }
  prev: {  }
  next: {  }
  editSet: { entry: number, set: number, field: SetField, value: number | null }
  addSet: { entry: number }
  removeSet: { entry: number, set?: number }
  addWarmup: { entry: number }
  removeExercise: { entry: number, pin?: Pin }
  replaceExercise: { entry: number, exId: string, target?: Partial<Target>, pin?: Pin }
  moveExercise: { entry: number, dir: -1 | 1 }
  note: { entry: number, text: string, pin?: Pin }
  pair: { first: number, second: number, pin?: Pin }
  unpair: { entry: number, pin?: Pin }
}
type CommandType = keyof CommandFields
type CommandOf<K extends CommandType> = { type: K } & CommandFields[K]
export type ActiveCommand = { [K in CommandType]: CommandOf<K> }[CommandType]
export interface ActResult { ok: boolean, effects: Effect[], result?: ReturnType<typeof completeActiveWorkout> | Entry }

export const pinOf = (active: ActiveWorkout | null | undefined, entry: number): Pin | undefined => active ? { workout: active.id, layout: active.layout || 0, entry } : undefined

export const pinHolds = (S: Profile, pin: Pin | undefined) => !pin || (!!S.active && S.active.id === pin.workout && (S.active.layout || 0) === pin.layout)

const effect = <K extends EffectType>(type: K, fields: EffectFields[K]): EffectOf<K> => ({ type, ...fields })
const refused = (): { ok: false, effects: Effect[] } => ({ ok: false, effects: [] })
const applied = (ok: boolean, effects: Effect[] = []): { ok: boolean, effects: Effect[] } => (ok ? { ok: true, effects } : refused())
const stopTimers = (): Effect[] => [effect('rest:stop', {}), effect('hold:stop', {})]

function begin(S: Profile, { routineId = null, bw = null }: CommandOf<'begin'>) {
  if (S.active && setsDone(S.active) > 0) return refused()
  S.active = createActiveWorkout(S, routineId, bw)
  return applied(true, stopTimers())
}

function discard(S: Profile) {
  discardActiveWorkout(S)
  return applied(true, stopTimers())
}

function finish(S: Profile) {
  const result = completeActiveWorkout(S)
  return { ok: true, effects: [...stopTimers(), effect('sound:finish', {})], result }
}

function toggle(S: Profile, { entry, set, undo }: CommandOf<'toggle'>) {
  const res = toggleActiveSet(S, entry, set, undo)
  const effects = []
  if (res.checked) effects.push(effect('sound:set', {}))
  if (res.next.kind === 'open-finish') effects.push(effect('open-finish', {}))
  else if (res.notice) effects.push(effect('notice', { notice: res.notice }))
  if (res.rest.stop) effects.push(effect('rest:stop', {}))
  if (res.rest.start) effects.push(effect('rest:start', res.rest.sec ? { sec: res.rest.sec } : {}))
  return applied(true, effects)
}

function startHold(S: Profile, { entry, set }: CommandOf<'startHold'>) {
  const e = liveActive(S).entries[entry]
  const ref = holdRef(liveActive(S), entry, set)
  if (!ref) return refused()
  return applied(true, [effect('hold:start', { sec: e.sets[set].sec || ROW_DEFAULTS.time.sec, label: catalogueOfProfile(S).name(e.id), ref })])
}

function shifted(S: Profile, ok: boolean) {
  if (!ok) return refused()
  const A = liveActive(S)
  A.layout = (A.layout || 0) + 1
  return applied(true, [effect('hold:stop', {})])
}

function completeHold(S: Profile, { ref, elapsed = 0 }: CommandOf<'completeHold'>) {
  const at = findHoldRow(S.active, ref)
  if (!at || !S.active) return refused()
  const [entry, set] = at
  updateActiveSetField(S, entry, set, 'sec', elapsed)
  return S.active.entries[entry].sets[set].done ? applied(true) : toggle(S, { type: 'toggle', entry, set })
}

function addExercise(S: Profile, { exId = '', target }: CommandOf<'addExercise'>) {
  if (!catalogueOfProfile(S).has(exId)) return refused()
  const entry = addActiveExercise(S, exId, target)
  return { ok: true, effects: [], result: structuredClone(entry) }
}

function goTo(S: Profile, { entry }: CommandOf<'goTo'>) {
  setActiveIndex(S, entry)
  return applied(true)
}

const stepBy = (dir: -1 | 1): (S: Profile) => ActResult => S => {
  const { steps, stepIdx } = activeWorkoutView(liveActive(S))
  const to = steps[stepIdx + dir]
  return to ? goTo(S, { type: 'goTo', entry: to.entries[0] }) : refused()
}

const COMMANDS: { [K in CommandType]: (S: Profile, command: CommandOf<K>) => ActResult } = {
  begin, discard, finish, toggle, addExercise, goTo, startHold, completeHold,
  stopHold: () => applied(true, [effect('hold:stop', {})]),
  prev: stepBy(-1),
  next: stepBy(1),
  editSet(S, { entry, set, field, value }) {
    if (!field) return refused()
    updateActiveSetField(S, entry, set, field, value)
    return applied(true)
  },
  addSet(S, { entry }) {
    addActiveSet(S, entry)
    return applied(true)
  },
  removeSet: (S, { entry, set }) => applied(removeActiveSet(S, entry, set ?? null)),
  addWarmup(S, { entry }) {
    addActiveWarmup(S, entry)
    return applied(true)
  },
  removeExercise(S, { entry }) {
    removeActiveExercise(S, entry)
    return shifted(S, true)
  },
  replaceExercise: (S, { entry, exId, target }) => shifted(S, !!replaceActiveExercise(S, entry, exId ?? '', target)),
  moveExercise: (S, { entry, dir }) => shifted(S, moveActiveExercise(S, entry, dir ?? 0)),
  note(S, { entry, text }) {
    updateActiveExerciseNote(S, entry, text ?? '')
    return applied(true)
  },
  pair: (S, { first, second }) => applied(pairActiveSuperset(S, first, second)),
  unpair(S, { entry }) {
    unpairActiveSuperset(S, entry)
    return applied(true)
  },
}

const NEEDS: Record<CommandType, 'active' | 'entry' | 'set' | 'pair' | null> = {
  begin: null, completeHold: null,
  discard: 'active', finish: 'active', addExercise: 'active', prev: 'active', next: 'active', stopHold: 'active',
  goTo: 'entry', addSet: 'entry', removeSet: 'entry', addWarmup: 'entry', removeExercise: 'entry',
  replaceExercise: 'entry', moveExercise: 'entry', note: 'entry', unpair: 'entry',
  toggle: 'set', startHold: 'set', editSet: 'set',
  pair: 'pair',
}

function namesLiveTarget(S: Profile, command: ActiveCommand): boolean {
  const need = NEEDS[command.type]
  if (!need) return true
  const A = S.active
  if (!A) return false
  if (need === 'active') return true
  if (need === 'pair') return 'first' in command && isEntryIndex(A.entries, command.first) && isEntryIndex(A.entries, command.second)
  if (!('entry' in command) || !isEntryIndex(A.entries, command.entry)) return false
  return need === 'entry' || ('set' in command && isEntryIndex(A.entries[command.entry].sets, command.set))
}

const run = <K extends CommandType>(S: Profile, command: CommandOf<K>): ActResult => COMMANDS[command.type](S, command)

function dispatch(S: Profile, command: ActiveCommand) {
  if (!COMMANDS[command?.type]) throw new Error(`Unknown Active workout command: ${command?.type}`)
  if (!pinHolds(S, 'pin' in command ? command.pin : undefined)) return refused()
  if (!namesLiveTarget(S, command)) return refused()
  const res = run(S, command)
  if (res.ok && S.active?.entries) cleanupSg(S.active.entries)
  return res
}

export function act(S: Profile, command: ActiveCommand) {
  if (!DEV) return dispatch(S, command)
  const finished = finishedWorkoutSnapshots(S)
  const res = dispatch(S, command)
  assertProfileInvariants(S, { finished, effects: res.effects })
  return res
}
