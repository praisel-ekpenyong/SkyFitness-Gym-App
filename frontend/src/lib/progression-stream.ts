import { catalogueOfProfile } from './catalogue.ts'
import {
  plannedMode, isBodyweight, isPerformed, workSets, doneWorkSets, hasWorkSet,
} from './set-row.ts'
import { round1, targetIn, entryUnit, loadIn, loadableSet, setIn, profileUnit } from './units.ts'
import { compareWorkouts } from './dates.ts'
import { t } from './i18n.ts'
import type { Profile, Workout, ActiveWorkout, Entry, SetRow, Target, Unit, LoggingMode, Prescription, PrescriptionKind, PrescriptionRecord } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export const MIN_TIME_SEC = 5
export const DEFAULT_SEC_INCREMENT = 5

export interface WorkoutReading {
  mode: LoggingMode
  top: number
  allPlannedLogged: boolean
  weight: number | null
  weakest: number
  hit: boolean
  held?: number[]
  best?: number
  reps?: number[]
  firstPerformed?: boolean
  count?: number
  amrap?: number
  date?: string
  target?: Partial<Target> | null
  prescribed?: PrescriptionRecord | Prescription | null
  nextKind?: PrescriptionKind
  hasRecord?: boolean
}

interface Slot { targets: Array<Partial<Target>>, index: number }

export interface Position {
  entries: Array<Entry | Partial<Target>>
  index: number
  replacement?: Partial<Target> | null
}

export interface StreamWorkout {
  date: string
  sets: SetRow[]
  logged: SetRow[]
  target: Partial<Target> | null
  prescribed: PrescriptionRecord | Prescription | null
  reading: WorkoutReading
}

interface Stream { workouts: StreamWorkout[], latest: StreamWorkout | null }

type PreviousWorkout = StreamWorkout & { workout: Workout, routineId: string | null, otherRoutineName: string | null, inStream: boolean }

interface LoggedEntry { workout: Workout, index: number, entry: Entry }

interface LoggedStream { logged: LoggedEntry[], read: () => StreamWorkout[] }

interface AddedWorkout { log: Workout[], added: Workout }

interface PreviousCandidate { workout: Workout, stream: StreamWorkout, inStream: boolean }

interface PreviousContext { S: Partial<Profile>, target: Partial<Target>, routineId: string | null, slot: Slot, unit: Unit, catalogue: Catalogue }

export interface Prescribed { prescribed?: PrescriptionRecord | Prescription | null, target?: Partial<Target> | null, top?: number }

const addedTo: WeakMap<Workout[], AddedWorkout> = new WeakMap()

export function logWith(log: Workout[], added: Workout): Workout[] {
  const next = [...log, added]
  addedTo.set(next, { log, added })
  return next
}

function once<T>(make: () => T): () => T {
  let made: { value: T } | null = null
  return () => (made ??= { value: make() }).value
}

export const positive = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

export function prescribedSeconds(prescribed: Prescribed): number | null {
  return positive(prescribed.prescribed?.sec) ?? positive(prescribed.target?.sec)
}

export function prescribedReps(prescribed: Prescribed, cfg: Partial<Target>): number {
  return positive(prescribed.prescribed?.reps) ?? positive(prescribed.top) ?? positive(prescribed.target?.reps) ?? positive(cfg.reps) ?? 0
}

export function plannedSetCount(prescribed: Prescribed, target: Partial<Target>, fallbackCount: number): number {
  return positive(prescribed.prescribed?.sets) ?? positive(target.sets) ?? fallbackCount
}

export function workoutSeconds(reading: WorkoutReading, cfg: Partial<Target>): number {
  return prescribedSeconds(reading) ?? positive(cfg.sec) ?? MIN_TIME_SEC
}

export function weakestPerformed(reading: WorkoutReading): number {
  const held = (reading.held || []).filter(v => v > 0)
  return held.length ? Math.min(...held) : 0
}

function timeReading(mode: LoggingMode, target: Partial<Target>, plannedSets: SetRow[], performedWeight: number | null, allPlannedLogged: boolean): WorkoutReading {
  const top = target.sec || 0
  const held = plannedSets.map(s => (isPerformed(s) ? (s.sec || 0) : 0))
  return {
    mode, top, held, allPlannedLogged,
    weight: performedWeight || 0,
    best: Math.max(0, ...held),
    weakest: held.length ? Math.min(...held) : 0,
    hit: top > 0 && allPlannedLogged && held.length > 0 && held.every(h => h >= top)
  }
}

function repsReading(mode: LoggingMode, target: Partial<Target>, plannedSets: SetRow[], performedWeight: number | null, allPlannedLogged: boolean): WorkoutReading {
  const top = target.reps || 0
  const reps = plannedSets.map(s => (isPerformed(s) ? (s.r || 0) : 0))
  return {
    mode, top, reps, allPlannedLogged,
    firstPerformed: isPerformed(plannedSets[0]),
    weight: performedWeight,
    count: plannedSets.length,
    weakest: reps.length ? Math.min(...reps) : 0,
    amrap: reps.length ? reps[reps.length - 1] : 0,
    hit: top > 0 && allPlannedLogged && reps.length > 0 && reps.every(r => r >= top)
  }
}

export function readWorkout(entry: Entry, fallback: Partial<Target> | null | undefined, workout: Workout | ActiveWorkout | null, targetUnit: Unit, catalogue: Catalogue, prescribed: PrescriptionRecord | Prescription | null): WorkoutReading {
  const target = entry.target || fallback || {}
  const mode = plannedMode({ ...target, id: entry.id }, catalogue)
  const sets = workSets(entry)
  const planned = plannedSetCount({ prescribed }, target, sets.length)
  const plannedSets = sets.slice(0, planned)
  const allPlannedLogged = sets.length >= planned
  const performed = plannedSets.filter(isPerformed)
  const performedWeight = performed.length
    ? Math.max(0, ...performed.map(s => Number(loadableSet(s, entryUnit(entry, workout, targetUnit), targetUnit).weight) || 0))
    : null
  const reading = mode === 'time'
    ? timeReading(mode, target, plannedSets, performedWeight, allPlannedLogged)
    : repsReading(mode, target, plannedSets, performedWeight, allPlannedLogged)
  return { ...reading, prescribed }
}

function recordIn(record: PrescriptionRecord | Prescription | null, from: Unit, to: Unit): PrescriptionRecord | Prescription | null {
  if (typeof record?.weight !== 'number') return record
  return { ...record, weight: loadIn(record.weight, from, to) }
}

function inStream(reading: Pick<WorkoutReading, 'mode' | 'target'>, cfg: Partial<Target>, mode: LoggingMode, catalogue: Catalogue): boolean {
  if (reading.mode !== mode) return false
  const target = reading.target || {}
  const bodyweight = mode === 'reps' && isBodyweight(cfg, catalogue) && (cfg.weight === 0 || cfg.weight == null)
  if (!bodyweight) {
    const wantTop = positive(mode === 'time' ? cfg.sec : cfg.reps)
    const haveTop = positive(mode === 'time' ? target.sec : target.reps)
    if (wantTop != null && haveTop != null && haveTop !== wantTop) return false
  }
  const wantSets = positive(cfg.sets)
  const haveSets = positive(target.sets)
  if (wantSets != null && haveSets != null && haveSets !== wantSets) return false
  return true
}

export function targetInStream(cfg: Partial<Target>, target: Partial<Target> | null | undefined, catalogue: Catalogue): boolean {
  if (!target) return false
  const mode = plannedMode(cfg, catalogue)
  return inStream({ mode: plannedMode({ ...target, id: target.id ?? cfg.id }, catalogue), target }, cfg, mode, catalogue)
}

const targetOfEntry = (entry: Entry | Partial<Target>): Partial<Target> => {
  const base = 'target' in entry ? (entry.target || {}) : entry
  return { ...base, id: entry.id }
}

const slotTargets = (entries: Array<Entry | Partial<Target>>): Array<Partial<Target>> => entries.map(targetOfEntry)

const targetAt = (at: Position): Partial<Target> => targetOfEntry(at.entries[at.index])

function slotOfPosition(at: Position | null | undefined, fallback: Partial<Target>): Slot {
  if (!at) return { targets: [fallback], index: 0 }
  const entries = Array.isArray(at.entries) ? at.entries : []
  const index = Number.isInteger(at.index) ? at.index : 0
  const targets = slotTargets(entries)
  if (at.replacement) targets[index] = at.replacement
  return { targets, index }
}

function pickForSlot(logged: Array<{ entry: Entry, weight: number }>, wanted: number[], mine: number): Entry | undefined {
  const taken = new Set()
  const matched = wanted.map(weight => {
    const hit = logged.find(c => !taken.has(c) && c.weight === weight)
    taken.add(hit)
    return hit
  })
  const own = matched[mine]
  if (own) return own.entry
  const spare = logged.filter(c => !wanted.includes(c.weight))
  const waiting = matched.slice(0, mine).filter(hit => !hit).length
  return spare[waiting]?.entry
}

function candidateOf(entry: Entry, workout: Workout, cfg: Partial<Target>, unit: Unit, catalogue: Catalogue): { entry: Entry, weight: number, matches: boolean } {
  const target = targetIn(entry.target || null, entryUnit(entry, workout, unit), unit)
  const reading = { mode: plannedMode({ ...(entry.target || cfg), id: entry.id }, catalogue), target }
  return { entry, weight: target?.weight ?? 0, matches: inStream(reading, cfg, plannedMode(cfg, catalogue), catalogue) }
}

const entriesOf = (workout: Workout, exId: string | undefined): Entry[] => (workout.entries || []).filter(e => e.id === exId)

const slotsOf = (exId: string | undefined, { targets, index }: Slot): number[] => targets.flatMap((target, i) => (i === index || target.id === exId ? [i] : []))

const pickAmong = (logged: Array<{ entry: Entry, weight: number }>, { targets, index }: Slot, rivals: number[]): Entry | undefined =>
  pickForSlot(logged, rivals.map(i => targets[i].weight ?? 0), rivals.indexOf(index))

function readStream(workout: Workout, cfg: Partial<Target>, slot: Slot, unit: Unit, catalogue: Catalogue): Entry | undefined {
  const logged = entriesOf(workout, cfg.id).map(e => candidateOf(e, workout, cfg, unit, catalogue)).filter(c => c.matches)
  const at = slot ?? { targets: [cfg], index: 0 }
  const mode = plannedMode(cfg, catalogue)
  const peers = slotsOf(cfg.id, at).filter(i => {
    const target = at.targets[i]
    return i === at.index || inStream({ mode: plannedMode(target, catalogue), target }, cfg, mode, catalogue)
  })
  return pickAmong(logged, at, peers)
}

function unclaimedEntry(workout: Workout, exId: string | undefined, slot: Slot, unit: Unit, catalogue: Catalogue): Entry | undefined {
  const entries = entriesOf(workout, exId)
  const inSlot = (entry: Entry, i: number) => candidateOf(entry, workout, slot.targets[i], unit, catalogue).matches
  const slots = slotsOf(exId, slot)
  const others = slots.filter(i => i !== slot.index)
  const spare = entries.filter(e => !others.some(i => inSlot(e, i))).map(e => candidateOf(e, workout, slot.targets[slot.index], unit, catalogue))
  const rivals = slots.filter(i => i === slot.index || !entries.some(e => inSlot(e, i)))
  return pickAmong(spare, slot, rivals)
}

type ReadContext = Pick<PreviousContext, 'target' | 'unit' | 'catalogue'>
type EntryAt = Pick<LoggedEntry, 'entry' | 'workout'>

function heldPastPlan({ entry, workout }: EntryAt, { target, unit, catalogue }: ReadContext): number | null {
  const sec = positive(entry.plan?.sec)
  const { mode, top, allPlannedLogged, weakest } = readWorkout(entry, target, workout, unit, catalogue, entry.plan ?? null)
  return mode === 'time' && top > 0 && sec != null && allPlannedLogged && weakest >= sec ? weakest : null
}

function prescribedAfter({ entry, workout }: EntryAt, previous: EntryAt | undefined, ctx: ReadContext): PrescriptionRecord | Prescription | null {
  if (entry.prescribed !== undefined) return recordIn(entry.prescribed, entryUnit(entry, workout, ctx.unit), ctx.unit)
  if (!entry.plan || workout.routineId === null || !previous) return null
  const held = heldPastPlan(previous, ctx)
  if (held != null) return { kind: 'up', sec: round1(held + (positive(entry.target?.inc) ?? DEFAULT_SEC_INCREMENT)) }
  return recordIn(previous.entry.plan ?? null, entryUnit(previous.entry, previous.workout, ctx.unit), ctx.unit)
}

function readingOf(entry: Entry, workout: Workout, fallback: Partial<Target>, unit: Unit, catalogue: Catalogue, prescribed: PrescriptionRecord | Prescription | null): WorkoutReading {
  const from = entryUnit(entry, workout, unit)
  return {
    date: workout.date,
    ...readWorkout(entry, fallback, workout, unit, catalogue, prescribed),
    target: targetIn(entry.target || null, from, unit),
    nextKind: entry.plan?.kind,
    hasRecord: entry.prescribed !== undefined || entry.plan != null,
  }
}

function streamWorkoutOf(workout: Workout, entry: Entry, reading: WorkoutReading, unit: Unit): StreamWorkout {
  const from = entryUnit(entry, workout, unit)
  return streamWorkout(workout.date, doneWorkSets(entry), reading, from, unit)
}

function streamWorkout(date: string, sets: SetRow[], reading: WorkoutReading, from: Unit, unit: Unit): StreamWorkout {
  return {
    date,
    sets: sets.map(set => loadableSet(set, from, unit)),
    logged: sets.map(set => setIn(set, from, unit)),
    target: reading.target ?? null,
    prescribed: reading.prescribed ?? null,
    reading,
  }
}

function prefillEntriesFor(S: Partial<Profile>, cfg: Partial<Target>, routineId: string | null | undefined, slot: Slot, unit: Unit, catalogue: Catalogue): (workout: Workout) => Entry[] {
  const only = (entry: Entry | undefined) => (entry ? [entry] : [])
  const streamEntry = (workout: Workout) => readStream(workout, cfg, slot, unit, catalogue)

  if (slotsOf(cfg.id, slot).length === 1) {
    return workout => {
      const entry = streamEntry(workout)
      return entry && hasWorkSet(entry) ? [entry] : entriesOf(workout, cfg.id)
    }
  }
  const trained = (S.workouts || []).some(w => (!routineId || w.routineId === routineId)
    && (w.entries || []).some(e => e.id === cfg.id && hasWorkSet(e) && candidateOf(e, w, cfg, unit, catalogue).matches))
  return trained
    ? workout => only(streamEntry(workout))
    : workout => only(unclaimedEntry(workout, cfg.id, slot, unit, catalogue))
}

function workoutFromEntries(workout: Workout, entries: Entry[], fallback: Partial<Target>, unit: Unit, catalogue: Catalogue): StreamWorkout | null {
  let first: Entry | null = null
  let sets: SetRow[] = []
  for (const entry of entries) {
    const performed = doneWorkSets(entry)
    if (!performed.length) continue
    if (!first) first = entry
    sets = sets.concat(performed)
  }
  if (!first) return null
  const reading = readingOf(first, workout, fallback, unit, catalogue, prescribedAfter({ entry: first, workout }, undefined, { target: fallback, unit, catalogue }))
  const from = entryUnit(first, workout, unit)
  return streamWorkout(workout.date, sets, reading, from, unit)
}

type StreamContext = Omit<PreviousContext, 'routineId'>

function loggedEntry(workout: Workout, index: number, { target, slot, unit, catalogue }: StreamContext): LoggedEntry[] {
  const entry = workout && readStream(workout, target, slot, unit, catalogue)
  return entry && workSets(entry).length ? [{ workout, index, entry }] : []
}

function readLog(workouts: Workout[], ctx: StreamContext): LoggedStream {
  const logged = workouts.flatMap((workout, index) => loggedEntry(workout, index, ctx))
  logged.sort((a, b) => compareWorkouts(a.workout, b.workout) || a.index - b.index)
  return { logged, read: once(() => logged.map((_, i) => readLogged(logged, i, ctx))) }
}

function withAdded(past: LoggedStream, { log, added }: AddedWorkout, ctx: StreamContext): LoggedStream {
  const [entry] = loggedEntry(added, log.length, ctx)
  if (!entry) return past
  const at = past.logged.findLastIndex(l => compareWorkouts(l.workout, added) <= 0) + 1
  const logged = past.logged.toSpliced(at, 0, entry)
  const read = once(() => {
    const known = past.read()
    return logged.map((_, i) => (i < at ? known[i] : i > at + 1 ? known[i - 1] : readLogged(logged, i, ctx)))
  })
  return { logged, read }
}

function streamKey({ target, slot, unit }: StreamContext): string {
  const peers = slotsOf(target.id, slot)
  return JSON.stringify([unit, target, peers.map(i => slot.targets[i]), peers.indexOf(slot.index)])
}

const KEPT_STREAMS = 64
const streamsByLog: WeakMap<Workout[], WeakMap<Catalogue, Map<string, LoggedStream>>> = new WeakMap()

function streamsOf(workouts: Workout[], catalogue: Catalogue): Map<string, LoggedStream> {
  let byCatalogue = streamsByLog.get(workouts)
  if (!byCatalogue) streamsByLog.set(workouts, byCatalogue = new WeakMap())
  let streams = byCatalogue.get(catalogue)
  if (!streams || streams.size >= KEPT_STREAMS) byCatalogue.set(catalogue, streams = new Map<string, LoggedStream>())
  return streams
}

function loggedStream(workouts: Workout[], ctx: StreamContext): LoggedStream {
  const added = addedTo.get(workouts)
  if (added) return withAdded(loggedStream(added.log, ctx), added, ctx)
  const streams = streamsOf(workouts, ctx.catalogue)
  const key = streamKey(ctx)
  let stream = streams.get(key)
  if (!stream) streams.set(key, stream = readLog(workouts, ctx))
  return stream
}

const streamIn = (ctx: StreamContext): LoggedStream => loggedStream(ctx.S.workouts || [], ctx)

function readLogged(logged: LoggedEntry[], i: number, ctx: ReadContext): StreamWorkout {
  const { workout, entry } = logged[i]
  const { target, unit, catalogue } = ctx
  const reading = readingOf(entry, workout, target, unit, catalogue, prescribedAfter(logged[i], logged[i - 1], ctx))
  return streamWorkoutOf(workout, entry, reading, unit)
}

export function prescribedOf(S: Partial<Profile>, { workout, entry, target, at }: { workout: Workout, entry: Entry, target: Partial<Target>, at: Position }): PrescriptionRecord | Prescription | null {
  const ctx = previousContextOf(S, target, null, slotOfPosition(at, target))
  if (entry.prescribed !== undefined) return prescribedAfter({ entry, workout }, undefined, ctx)
  const { logged } = streamIn(ctx)
  const i = logged.findIndex(l => l.workout.id === workout.id)
  return i < 0 ? null : prescribedAfter(logged[i], logged[i - 1], ctx)
}

export function streamOf(S: Partial<Profile>, { target, at }: { target: Partial<Target>, routineId?: string | null, at?: Position | null }): Stream {
  const ctx = previousContextOf(S, target, null, slotOfPosition(at, target))
  const workouts = streamIn(ctx).read()
  return { workouts, latest: workouts[workouts.length - 1] ?? null }
}

function previousContextOf(S: Partial<Profile>, target: Partial<Target>, routineId: string | null, slot: Slot): PreviousContext {
  return { S, target, routineId, slot, unit: profileUnit(S), catalogue: catalogueOfProfile(S) }
}

function streamCandidate(ctx: PreviousContext): PreviousCandidate | null {
  const { logged, read } = streamIn(ctx)
  const last = logged.length - 1
  return last < 0 ? null : { workout: logged[last].workout, stream: read()[last], inStream: true }
}

function fallbackCandidate({ S, target, routineId, slot, unit, catalogue }: PreviousContext, ownEntryOnly: boolean): PreviousCandidate | null {
  const pick = prefillEntriesFor(S, target, routineId, slot, unit, catalogue)
  let best: PreviousCandidate | null = null
  for (const workout of S.workouts || []) {
    if (!workout || (routineId && workout.routineId !== routineId)) continue
    const picked = pick(workout)
    const entries = ownEntryOnly ? picked.filter(hasWorkSet).slice(0, 1) : picked
    const read = workoutFromEntries(workout, entries, target, unit, catalogue)
    if (read && (!best || compareWorkouts(workout, best.workout) >= 0)) {
      best = { workout, stream: read, inStream: false }
    }
  }
  return best
}

function previousCandidate(ctx: PreviousContext): PreviousCandidate | null {
  return streamCandidate(ctx)
    || fallbackCandidate(ctx, true)
    || (ctx.routineId ? fallbackCandidate({ ...ctx, routineId: null }, true) : null)
}

function withRoutine({ S, routineId }: PreviousContext, candidate: PreviousCandidate): PreviousWorkout {
  const workout = candidate.workout
  const fromRoutine = workout.routineId ?? null
  const otherRoutineName = fromRoutine === routineId
    ? null
    : fromRoutine
      ? ((S.routines || []).find(r => r.id === fromRoutine)?.name || workout.name || t('another routine'))
      : t('Freestyle')
  return { ...candidate.stream, workout, routineId: fromRoutine, otherRoutineName, inStream: candidate.inStream }
}

export function previousWorkoutOf(S: Partial<Profile>, options: { target?: Partial<Target>, routineId?: string | null, at?: Position | null } = {}): PreviousWorkout | null {
  const { target, at } = options
  const routineId = options.routineId ?? null
  if (!S || !target) return null
  const ctx = previousContextOf(S, target, routineId, slotOfPosition(at, target))
  const candidate = previousCandidate(ctx)
  return candidate ? withRoutine(ctx, candidate) : null
}
function replacementTarget(at: Position, exId: string): Partial<Target> {
  const held = targetAt(at)
  return held.id === exId ? { ...held, id: exId } : { id: exId }
}

export function prefillOf(S: Partial<Profile>, { target, routineId, at }: { target: Partial<Target>, routineId?: string | null, at?: Position | null }): StreamWorkout | null {
  const ctx = previousContextOf(S, target, routineId ?? null, slotOfPosition(at, target))
  const candidate = fallbackCandidate(ctx, false)
  return candidate?.stream ?? null
}

export function replacementOf(S: Partial<Profile>, { exId, routineId, at }: { exId: string, routineId?: string | null, at: Position }): StreamWorkout | null {
  const target = replacementTarget(at, exId)
  const previous = previousWorkoutOf(S, { target, routineId, at: { ...at, replacement: target } })
  return previous?.sets.length ? previous : null
}
