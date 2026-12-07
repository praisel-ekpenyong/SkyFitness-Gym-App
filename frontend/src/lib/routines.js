import { cleanupSg, pairAdjacent, unpairSuperset, supersetGroups } from './supersetFlow.js'
import { detachRoutine } from './schedule.js'
import { defaultConfig, cleanNote } from './target-config.js'
import { uid } from './format.js'
import { DEFAULT_GLYPH } from './glyphs.js'
import { t } from './i18n.js'
import { syncRoutineFromWorkout } from './routine-sync.js'
import { catalogueOfProfile } from './catalogue.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').ProgressionPolicy} ProgressionPolicy */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */
/**
 * @typedef {{
 *   type: string,
 *   id?: string,
 *   routineId?: string,
 *   name?: string,
 *   icon?: string,
 *   prog?: ProgressionPolicy,
 *   exId?: string,
 *   target?: Partial<Target>,
 *   index?: number,
 *   dir?: number,
 *   syncedEx?: Target[],
 *   routine?: Partial<Routine>,
 * }} RoutineCommand
 */

/** @returns {{ ok: false }} */
const refused = () => ({ ok: false })
/**
 * A command's `result` is a fresh copy, never a node of the draft. The store runs commands
 * inside an Immer producer; a node handed out would be frozen in tests and live in the app
 * (see the setAutoFreeze note in store/useStore.js), so a caller mutating it would pass
 * the tests and corrupt state in the app.
 * @template T @param {T} [result] @returns {{ ok: true, result?: T }}
 */
const applied = result => (result !== undefined ? { ok: true, result } : { ok: true })

/**
 * @param {Profile} S
 * @param {string | undefined} id
 * @returns {Routine | null}
 */
function findRoutine(S, id) {
  if (!S || !Array.isArray(S.routines) || !id) return null
  return S.routines.find(r => r && r.id === id) ?? null
}

/** @param {Profile} S @param {RoutineCommand} command */
function create(S, command) {
  if (!S || !Array.isArray(S.routines)) return refused()
  /** @type {Routine} */
  const routine = {
    id: command.id || uid(),
    name: command.name || t('New routine'),
    icon: command.icon || DEFAULT_GLYPH,
    ex: [],
  }
  S.routines.push(routine)
  return applied(routine)
}

/**
 * Adds a whole Routine (a shared plan's or the starter plan's) under a fresh id,
 * building every row through `routineRow`. Exercise ids and units are the
 * caller's to settle first.
 * @param {Profile} S @param {RoutineCommand} command
 */
function importRoutine(S, command) {
  if (!S || !Array.isArray(S.routines)) return refused()
  const src = command.routine || {}
  const catalogue = catalogueOfProfile(S)
  const ex = (Array.isArray(src.ex) ? src.ex : []).map(e => routineRow(e.id ?? '', catalogue, e))
  /** @type {Routine} */
  const routine = {
    id: uid(),
    name: src.name || t('New routine'),
    icon: src.icon || DEFAULT_GLYPH,
    ...(src.prog ? { prog: src.prog } : {}),
    ex,
  }
  S.routines.push(routine)
  return applied(routine)
}

/** @param {Profile} S @param {RoutineCommand} command */
function deleteRoutine(S, command) {
  if (!S || !Array.isArray(S.routines) || !command.routineId) return refused()
  const idx = S.routines.findIndex(r => r && r.id === command.routineId)
  if (idx === -1) return refused()
  S.routines.splice(idx, 1)
  detachRoutine(S, command.routineId)
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function rename(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.name = command.name ?? ''
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function setGlyph(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.icon = command.icon ?? ''
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function setProgression(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.prog = command.prog
  return applied()
}

/**
 * @param {Partial<Target>} [target={}]
 * @returns {{ target: Partial<Target>, note: string | undefined }}
 */
function extractTarget(target = {}) {
  const t = { ...(target || {}) }
  const note = cleanNote(t.notes)
  delete t.notes
  return { target: t, note }
}

/**
 * Builds one Routine row: the exercise's Mode defaults under the given target,
 * a clean note and a fresh rowId.
 * @param {string} exId
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @param {Partial<Target>} [rawTarget]
 * @returns {Target}
 */
function routineRow(exId, catalogue, rawTarget) {
  const { target, note } = extractTarget(rawTarget)
  /** @type {Target} */
  const entry = { ...defaultConfig(exId, catalogue, target.mode), ...target, id: exId, rowId: uid() }
  if (note) entry.notes = note
  return entry
}

/** @param {Profile} S @param {RoutineCommand} command */
function addExercise(S, command) {
  const r = findRoutine(S, command.routineId)
  const exId = command.exId || ''
  const catalogue = catalogueOfProfile(S)
  if (!r || !catalogue.has(exId)) return refused()
  const entry = routineRow(exId, catalogue, command.target)
  r.ex ??= []
  r.ex.push(entry)
  return applied(entry)
}

/** @param {Profile} S @param {RoutineCommand} command */
function removeExercise(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()
  const idx = command.index
  if (typeof idx !== 'number' || idx < 0 || idx >= r.ex.length) return refused()
  r.ex.splice(idx, 1)
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function purgeExercise(S, command) {
  if (!command.exId) return refused()
  ;(S?.routines || []).forEach(r => { r.ex = (r.ex || []).filter(e => e.id !== command.exId) })
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function moveExercise(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()
  const idx = command.index
  const dir = command.dir
  if (typeof idx !== 'number' || typeof dir !== 'number') return refused()
  const targetIdx = idx + dir
  if (idx < 0 || idx >= r.ex.length || targetIdx < 0 || targetIdx >= r.ex.length) return refused()
  const next = [...r.ex]
  ;[next[idx], next[targetIdx]] = [next[targetIdx], next[idx]]
  r.ex = next
  return applied()
}

/**
 * Resolves the id a replace writes. An explicit id must be known; omitting it
 * keeps the current entry's id, including when that exercise left the index.
 * @param {string | undefined} requested
 * @param {string | undefined} current
 * @param {Catalogue} catalogue
 * @returns {string | null} The id to write, or null when the request is invalid.
 */
function replaceableExId(requested, current, catalogue) {
  if (!requested) return current ?? null
  return catalogue.has(requested) ? requested : null
}

/**
 * Replaces an exercise at the specified index or updates its configuration in-place.
 *
 * Passing the same `exId` or omitting it performs an in-place configuration update
 * (updating targets and notes over the exercise's default seed, and preserving `group`).
 * An explicit `exId` must name a known exercise; omitting it keeps the entry's
 * current id even when that exercise is no longer in the index.
 *
 * @param {Profile} S Store state.
 * @param {RoutineCommand} command Replace command payload `{ routineId, index, exId?, target? }`.
 * @returns {{ ok: boolean, result?: Target }} Result `{ ok: boolean, result?: Target }`.
 */
function replaceExercise(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()
  const idx = command.index
  if (typeof idx !== 'number' || idx < 0 || idx >= r.ex.length) return refused()

  const catalogue = catalogueOfProfile(S)
  const exId = replaceableExId(command.exId, r.ex[idx]?.id, catalogue)
  if (!exId) return refused()

  const oldEntry = r.ex[idx]
  const { target, note } = extractTarget(command.target)
  delete target.id
  const defaults = defaultConfig(exId, catalogue, target.mode)
  /** @type {Target} */
  const next = { id: exId, ...defaults, ...target }
  if (note) next.notes = note

  if (oldEntry?.group != null && target.group === undefined) {
    next.group = oldEntry.group
  }
  next.rowId = oldEntry?.rowId || uid()

  r.ex[idx] = next
  return applied(next)
}

/** @param {Profile} S @param {RoutineCommand} command */
function toggleSuperset(S, command) {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()

  const first = command.index
  if (typeof first !== 'number' || first < 0 || first >= r.ex.length - 1) return refused()
  const second = first + 1

  const cur = r.ex[first]
  const next = r.ex[second]
  if (cur.group && next.group && cur.group === next.group) {
    r.ex = unpairSuperset(r.ex, second)
  } else {
    r.ex = pairAdjacent(r.ex, first, second)
  }
  return applied()
}

/** @param {Profile} S @param {RoutineCommand} command */
function syncFromWorkout(S, command) {
  return command.routineId && command.syncedEx && syncRoutineFromWorkout(S, command.routineId, command.syncedEx) ? applied() : refused()
}

/** @type {Record<string, (S: Profile, command: RoutineCommand) => { ok: boolean, result?: Routine | Target }>} */
const COMMANDS = {
  create,
  import: importRoutine,
  delete: deleteRoutine,
  rename,
  setGlyph,
  setProgression,
  addExercise,
  removeExercise,
  moveExercise,
  replaceExercise,
  toggleSuperset,
  syncFromWorkout,
  purgeExercise,
}

/**
 * Execute a Routine command against Profile `S`.
 * @param {Profile} S
 * @param {RoutineCommand} command
 */
export function actRoutine(S, command) {
  const run = COMMANDS[command?.type]
  if (!run) throw new Error(`Unknown Routine command: ${command?.type}`)
  const res = run(S, command)
  if (!res.ok) return res
  if (command.type === 'purgeExercise') {
    ;(S?.routines || []).forEach(r => cleanupSg(r?.ex))
  } else {
    const resultId = res.result && typeof res.result === 'object' && 'id' in res.result && typeof res.result.id === 'string'
      ? res.result.id
      : undefined
    const r = findRoutine(S, command.routineId ?? resultId)
    if (r) cleanupSg(r.ex)
  }
  return res.result !== undefined ? { ok: true, result: structuredClone(res.result) } : { ok: true }
}

/**
 * Read model for a Routine's exercises with superset grouping and note flags.
 * @param {Routine | null | undefined} routine
 */
export function routineView(routine) {
  const ex = Array.isArray(routine?.ex) ? routine.ex : []
  const groups = supersetGroups(ex)
  const groupFirst = new Set(groups.filter(g => g.length > 1).map(g => g[0]))
  const supersetIndices = new Set(groups.filter(g => g.length > 1).flat())

  const entries = ex.map((e, i) => {
    const isLinkedPrev = Boolean(i > 0 && e?.group && ex[i - 1]?.group === e.group)
    const inSuperset = supersetIndices.has(i)
    const isFirstInSuperset = groupFirst.has(i)
    const hasNote = Boolean(cleanNote(e?.notes))
    return {
      ...e,
      entry: e,
      isLinkedPrev,
      inSuperset,
      isFirstInSuperset,
      hasNote,
    }
  })

  return { entries }
}
