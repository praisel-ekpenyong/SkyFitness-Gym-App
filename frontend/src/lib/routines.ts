import { cleanupSg, pairAdjacent, unpairSuperset, supersetGroups } from './supersetFlow.ts'
import { detachRoutine } from './schedule.ts'
import { defaultConfig, cleanNote } from './target-config.ts'
import { uid } from './format.ts'
import { DEFAULT_GLYPH } from './glyphs.ts'
import { t } from './i18n.ts'
import { syncRoutineFromWorkout } from './routine-sync.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { assertProfileInvariants } from './profile/invariants.ts'
import { DEV } from './env.ts'
import type { Profile, Routine, Target, Entry, ProgressionPolicy } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export interface RoutineCommand {
  type: string
  id?: string
  routineId?: string
  name?: string
  icon?: string
  prog?: ProgressionPolicy
  exId?: string
  target?: Partial<Target>
  index?: number
  dir?: number
  workoutId?: string
  entries?: Entry[]
  routine?: Partial<Routine>
}
export interface RoutineResult { ok: boolean, result?: Routine | Target }

const refused = (): { ok: false } => ({ ok: false })
const applied = <T = undefined>(result?: T): { ok: true, result?: T } => ({ ok: true, result })

function findRoutine(S: Profile, id: string | undefined): Routine | null {
  if (!S || !Array.isArray(S.routines) || !id) return null
  return S.routines.find(r => r && r.id === id) ?? null
}

function create(S: Profile, command: RoutineCommand) {
  if (!S || !Array.isArray(S.routines)) return refused()
  const routine: Routine = {
    id: command.id || uid(),
    name: command.name || t('New routine'),
    icon: command.icon || DEFAULT_GLYPH,
    ex: [],
  }
  S.routines.push(routine)
  return applied(routine)
}

function importRoutine(S: Profile, command: RoutineCommand) {
  if (!S || !Array.isArray(S.routines)) return refused()
  const src = command.routine || {}
  const catalogue = catalogueOfProfile(S)
  const ex = (Array.isArray(src.ex) ? src.ex : []).map(e => routineRow(e.id ?? '', catalogue, e))
  const routine: Routine = {
    id: uid(),
    name: src.name || t('New routine'),
    icon: src.icon || DEFAULT_GLYPH,
    ...(src.prog ? { prog: src.prog } : {}),
    ex,
  }
  S.routines.push(routine)
  return applied(routine)
}

function deleteRoutine(S: Profile, command: RoutineCommand) {
  if (!S || !Array.isArray(S.routines) || !command.routineId) return refused()
  const idx = S.routines.findIndex(r => r && r.id === command.routineId)
  if (idx === -1) return refused()
  S.routines.splice(idx, 1)
  detachRoutine(S, command.routineId)
  return applied()
}

export function isUntouched(S: Profile, r: Routine): boolean {
  if (r.ex?.length || r.name !== t('New routine') || r.icon !== DEFAULT_GLYPH || r.prog) return false
  return ![...Object.values(S.week ?? {}), ...Object.values(S.dayPlan ?? {}), ...(S.workouts ?? []).map(w => w.routineId)].includes(r.id)
}

function rename(S: Profile, command: RoutineCommand) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.name = command.name ?? ''
  return applied()
}

function setGlyph(S: Profile, command: RoutineCommand) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.icon = command.icon ?? ''
  return applied()
}

function setProgression(S: Profile, command: RoutineCommand) {
  const r = findRoutine(S, command.routineId)
  if (!r) return refused()
  r.prog = command.prog
  return applied()
}

function extractTarget(target: Partial<Target> = {}): { target: Partial<Target>, note: string | undefined } {
  const t = { ...(target || {}) }
  const note = cleanNote(t.notes)
  delete t.notes
  return { target: t, note }
}

function routineRow(exId: string, catalogue: Catalogue, rawTarget?: Partial<Target>): Target {
  const { target, note } = extractTarget(rawTarget)
  const entry: Target = { ...defaultConfig(exId, catalogue, target.mode), ...target, id: exId, rowId: uid() }
  if (note) entry.notes = note
  return entry
}

function addExercise(S: Profile, command: RoutineCommand) {
  const r = findRoutine(S, command.routineId)
  const exId = command.exId || ''
  const catalogue = catalogueOfProfile(S)
  if (!r || !catalogue.has(exId)) return refused()
  const entry = routineRow(exId, catalogue, command.target)
  r.ex ??= []
  r.ex.push(entry)
  return applied(entry)
}

function removeExercise(S: Profile, command: RoutineCommand) {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()
  const idx = command.index
  if (typeof idx !== 'number' || idx < 0 || idx >= r.ex.length) return refused()
  r.ex.splice(idx, 1)
  return applied()
}

function purgeExercise(S: Profile, command: RoutineCommand) {
  if (!command.exId) return refused()
  ;(S?.routines || []).forEach(r => { r.ex = (r.ex || []).filter(e => e.id !== command.exId) })
  return applied()
}

function moveExercise(S: Profile, command: RoutineCommand) {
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

function replaceableExId(requested: string | undefined, current: string | undefined, catalogue: Catalogue): string | null {
  if (!requested) return current ?? null
  return catalogue.has(requested) ? requested : null
}

function replaceExercise(S: Profile, command: RoutineCommand): { ok: boolean, result?: Target } {
  const r = findRoutine(S, command.routineId)
  if (!r || !Array.isArray(r.ex)) return refused()
  const idx = command.index
  if (typeof idx !== 'number' || idx < 0 || idx >= r.ex.length) return refused()

  const catalogue = catalogueOfProfile(S)
  const exId = replaceableExId(command.exId, r.ex[idx].id, catalogue)
  if (!exId) return refused()

  const oldEntry = r.ex[idx]
  const { target, note } = extractTarget(command.target)
  delete target.id
  const defaults = defaultConfig(exId, catalogue, target.mode)
  const next: Target = { id: exId, ...defaults, ...target }
  if (note) next.notes = note

  if (oldEntry.group != null && target.group === undefined) {
    next.group = oldEntry.group
  }
  next.rowId = oldEntry.rowId || uid()

  r.ex[idx] = next
  return applied(next)
}

function toggleSuperset(S: Profile, command: RoutineCommand) {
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

function syncFromWorkout(S: Profile, command: RoutineCommand) {
  return command.workoutId && command.entries && syncRoutineFromWorkout(S, command.workoutId, command.entries) ? applied() : refused()
}

const COMMANDS: Record<string, (S: Profile, command: RoutineCommand) => RoutineResult> = {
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

export function actRoutine(S: Profile, command: RoutineCommand): RoutineResult {
  const res = dispatch(S, command)
  if (DEV && S) assertProfileInvariants(S)
  return res
}

function dispatch(S: Profile, command: RoutineCommand): RoutineResult {
  const run = COMMANDS[command?.type]
  if (!run) throw new Error(`Unknown Routine command: ${command?.type}`)
  const res = run(S, command)
  if (!res.ok) return res
  if (command.type === 'purgeExercise') {
    ;(S?.routines || []).forEach(r => cleanupSg(r.ex))
  } else {
    const r = findRoutine(S, command.routineId ?? res.result?.id)
    if (r) cleanupSg(r.ex)
  }
  return res.result !== undefined ? { ok: true, result: structuredClone(res.result) } : { ok: true }
}

export function routineView(routine: Routine | null | undefined) {
  const ex = Array.isArray(routine?.ex) ? routine.ex : []
  const groups = supersetGroups(ex)
  const groupFirst = new Set(groups.filter(g => g.length > 1).map(g => g[0]))
  const supersetIndices = new Set(groups.filter(g => g.length > 1).flat())

  const entries = ex.map((e, i) => {
    const isLinkedPrev = Boolean(e?.group && ex[i - 1]?.group === e.group)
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
