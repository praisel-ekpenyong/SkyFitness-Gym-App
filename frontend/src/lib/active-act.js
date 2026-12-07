import {
  createActiveWorkout, discardActiveWorkout, setActiveIndex,
  addActiveExercise, removeActiveExercise, replaceActiveExercise,
  moveActiveExercise, updateActiveExerciseNote
} from './active-session.js'
import {
  updateActiveSetField, addActiveSet, removeActiveSet, addActiveWarmup,
  pairActiveSuperset, unpairActiveSuperset, holdRef, findHoldRow
} from './active-sets.js'
import { toggleActiveSet } from './active-toggle.js'
import { completeActiveWorkout } from './active-finish.js'
import { activeWorkoutView } from './session-view.js'
import { setsDone, isEntryIndex, liveActive } from './session-progress.js'
import { ROW_DEFAULTS } from './set-row.js'
import { catalogueOfProfile } from './catalogue.js'
import { cleanupSg } from './supersetFlow.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./active-sets.js').HoldRef} HoldRef */
/** @typedef {{ workout: string, layout: number, entry: number }} Pin */
/** @typedef {{ type: string, [key: string]: unknown }} Effect */
/** @typedef {import('./types.js').SetField} SetField */
/**
 * Each Active workout command's fields besides `type`, keyed by that type: one entry per command in COMMANDS.
 * @typedef {{
 *   begin: { routineId?: string | null, bw?: number | null },
 *   discard: {},
 *   finish: {},
 *   toggle: { entry: number, set: number },
 *   startHold: { entry: number, set: number },
 *   completeHold: { ref: HoldRef, elapsed?: number },
 *   addExercise: { exId: string, target?: Partial<Target> },
 *   goTo: { entry: number },
 *   prev: {},
 *   next: {},
 *   editSet: { entry: number, set: number, field: SetField, value: number | null },
 *   addSet: { entry: number },
 *   removeSet: { entry: number, set?: number },
 *   addWarmup: { entry: number },
 *   removeExercise: { entry: number },
 *   replaceExercise: { entry: number, exId: string, target?: Partial<Target>, pin?: Pin },
 *   moveExercise: { entry: number, dir: -1 | 1 },
 *   note: { entry: number, text: string, pin?: Pin },
 *   pair: { first: number, second: number },
 *   unpair: { entry: number },
 * }} CommandFields
 */
/** @typedef {keyof CommandFields} CommandType */
/** @template {CommandType} K @typedef {{ type: K } & CommandFields[K]} CommandOf */
/**
 * One Active workout command, a union keyed by `type`.
 * @typedef {{ [K in CommandType]: CommandOf<K> }[CommandType]} ActiveCommand
 */
/** @typedef {{ ok: boolean, effects: Effect[], result?: unknown }} ActResult */

/**
 * Pins an Entry position to the Active workout's current layout, for a command sent after a sheet waits on the lifter.
 * @param {import('./types.js').ActiveWorkout | null | undefined} active
 * @param {number} entry
 * @returns {Pin | undefined}
 */
export const pinOf = (active, entry) => active ? { workout: active.id, layout: active.layout || 0, entry } : undefined

/** @param {Profile} S @param {Pin | undefined} pin */
const pinHolds = (S, pin) => !pin || (!!S.active && S.active.id === pin.workout && (S.active.layout || 0) === pin.layout)

/** @param {string} type @param {Record<string, unknown> | null} [extra] @returns {Effect} */
const effect = (type, extra) => (extra ? { type, ...extra } : { type })
/** @returns {{ ok: false, effects: Effect[] }} */
const refused = () => ({ ok: false, effects: [] })
/** @param {boolean} ok @param {Effect[]} [effects=[]] @returns {{ ok: boolean, effects: Effect[] }} */
const applied = (ok, effects = []) => (ok ? { ok: true, effects } : refused())
/** @returns {Effect[]} */
const stopTimers = () => [effect('rest:stop'), effect('hold:stop')]

/** @param {Profile} S @param {CommandOf<'begin'>} payload */
function begin(S, { routineId = null, bw = null }) {
  if (S.active && setsDone(S.active) > 0) return refused()
  S.active = createActiveWorkout(S, routineId, bw)
  return applied(true, stopTimers())
}

/** @param {Profile} S */
function discard(S) {
  discardActiveWorkout(S)
  return applied(true, stopTimers())
}

/** @param {Profile} S */
function finish(S) {
  const result = completeActiveWorkout(S)
  return { ok: true, effects: [...stopTimers(), effect('sound:finish')], result }
}

/** @param {Profile} S @param {CommandOf<'toggle'>} payload */
function toggle(S, { entry, set }) {
  const res = toggleActiveSet(S, entry, set)
  const effects = []
  if (res.checked) effects.push(effect('sound:set'))
  if (res.next.kind === 'open-finish') effects.push(effect('open-finish'))
  else if (res.notice) effects.push(effect('notice', { notice: res.notice }))
  if (res.rest.stop) effects.push(effect('rest:stop'))
  if (res.rest.start) effects.push(effect('rest:start', res.rest.sec ? { sec: res.rest.sec } : null))
  return applied(true, effects)
}

/**
 * A hold's ref survives rows shifting under it, so its finish lands on the set it started from.
 * @param {Profile} S
 * @param {CommandOf<'startHold'>} payload
 */
function startHold(S, { entry, set }) {
  const e = liveActive(S).entries[entry]
  const ref = holdRef(liveActive(S), entry, set)
  return applied(true, [effect('hold:start', { sec: e.sets[set].sec || ROW_DEFAULTS.time.sec, label: catalogueOfProfile(S).name(e.id), ref })])
}

/**
 * Shifting Entries cancels a running hold: its ref names a position, not an Entry.
 * @param {Profile} S
 * @param {boolean} ok
 */
function shifted(S, ok) {
  if (!ok) return refused()
  const A = liveActive(S)
  A.layout = (A.layout || 0) + 1
  return applied(true, [effect('hold:stop')])
}

/** @param {Profile} S @param {CommandOf<'completeHold'>} payload */
function completeHold(S, { ref, elapsed = 0 }) {
  const at = findHoldRow(S.active, ref)
  if (!at || !S.active) return refused()
  const [entry, set] = at
  updateActiveSetField(S, entry, set, 'sec', elapsed)
  return S.active.entries[entry].sets[set].done ? applied(true) : toggle(S, { type: 'toggle', entry, set })
}

/** @param {Profile} S @param {CommandOf<'addExercise'>} payload */
function addExercise(S, { exId = '', target }) {
  if (!catalogueOfProfile(S).has(exId)) return refused()
  const entry = addActiveExercise(S, exId, target)
  // A command's result is a fresh copy, never a node of the draft (see `applied` in routines.js).
  return { ok: true, effects: [], result: structuredClone(entry) }
}

/** @param {Profile} S @param {CommandOf<'goTo'>} payload */
function goTo(S, { entry }) {
  setActiveIndex(S, entry)
  return applied(true)
}

/** @param {-1 | 1} dir @returns {(S: Profile) => ActResult} */
const stepBy = dir => S => {
  const { steps, stepIdx } = activeWorkoutView(liveActive(S))
  const to = steps[stepIdx + dir]
  return to ? goTo(S, { type: 'goTo', entry: to.entries[0] }) : refused()
}

/** @type {{ [K in CommandType]: (S: Profile, command: CommandOf<K>) => ActResult }} */
const COMMANDS = {
  begin, discard, finish, toggle, addExercise, goTo, startHold, completeHold,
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

/**
 * What a command needs of the Active workout before it runs: there is one, and the Entry
 * and Set it names exist. `act` checks this once; the internals behind it trust it.
 * @type {Partial<Record<CommandType, 'active' | 'entry' | 'set' | 'pair'>>}
 */
const NEEDS = {
  discard: 'active', finish: 'active', addExercise: 'active', prev: 'active', next: 'active',
  goTo: 'entry', addSet: 'entry', removeSet: 'entry', addWarmup: 'entry', removeExercise: 'entry',
  replaceExercise: 'entry', moveExercise: 'entry', note: 'entry', unpair: 'entry',
  toggle: 'set', startHold: 'set', editSet: 'set',
  pair: 'pair',
}

/** @param {Profile} S @param {ActiveCommand} command @returns {boolean} */
function namesLiveTarget(S, command) {
  const need = NEEDS[command.type]
  if (!need) return true
  const A = S.active
  if (!A) return false
  if (need === 'active') return true
  const at = /** @type {Record<string, unknown>} */ (command)
  if (need === 'pair') return isEntryIndex(A.entries, at.first) && isEntryIndex(A.entries, at.second)
  if (!isEntryIndex(A.entries, at.entry)) return false
  return need === 'entry' || isEntryIndex(A.entries[/** @type {number} */ (at.entry)].sets, at.set)
}

/**
 * Runs a command through its own handler; generic so the handler and the command share one `type`.
 * @template {CommandType} K
 * @param {Profile} S
 * @param {CommandOf<K>} command
 * @returns {ActResult}
 */
const run = (S, command) => COMMANDS[command.type](S, command)

/**
 * Execute an Active workout command against Profile `S`.
 * Never asks for confirmation: a view decides that from activeWorkoutView before sending.
 * @param {Profile} S
 * @param {ActiveCommand} command
 */
export function act(S, command) {
  if (!COMMANDS[command?.type]) throw new Error(`Unknown Active workout command: ${command?.type}`)
  if (!pinHolds(S, 'pin' in command ? command.pin : undefined)) return refused()
  if (!namesLiveTarget(S, command)) return refused()
  const res = run(S, command)
  if (res.ok && S.active?.entries) cleanupSg(S.active.entries)
  return res
}
