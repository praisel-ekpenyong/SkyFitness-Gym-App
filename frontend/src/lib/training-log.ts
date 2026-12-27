import { isWarmupRow, doneWorkSets, loggedMode, metricRowsForEntry } from './set-row.ts'
import { resolveSetWeight, normalizeWeight, entryUnit, round1, round2, setIn, targetIn, profileUnit } from './units.ts'
import { estimate1RM } from './onerm.ts'
import { workoutTimestamp, compareWorkouts } from './dates.ts'
import { isTrainedWorkout } from './schedule.ts'

import type { Profile, Workout, ActiveWorkout, Entry, SetRow, Target, Unit, LoggingMode } from './types.ts'

interface RawWorkoutSlot { workout: Workout, sets: SetRow[], target: Target | Partial<Target> | null, unit: Unit | null }
interface ExWorkoutSlots { any: RawWorkoutSlot | null, latest: Workout | null }
interface PublicWorkout { date: string, sets: SetRow[], target: Partial<Target> | null }
interface ExWorkoutSummary { load: number, loadSet: SetRow | null, est: number, estSet: { set: SetRow, weight: number } | null }
interface TimelinePoint { pos: number, date: string, start: number, load: number, est: number }
interface RunningBest { load: number, est: number, seen: boolean }
interface WorkoutRecord { id: string, kind: 'load' | 'e1rm', set: SetRow | null, weight: number, r: number, est: number, prev: number }

const indexes: WeakMap<Workout[], Map<Unit, Map<string, number>>> = new WeakMap()

const legacyTop = (entry: Entry, workout: Workout | ActiveWorkout, unit: Unit): number | null => {
  const raw = Number(entry?.topW)
  if (!Number.isFinite(raw)) return null
  return normalizeWeight(raw, entryUnit(entry, workout, unit), unit)
}

function bestOfEntry(entry: Entry, workout: Workout | ActiveWorkout, unit: Unit): number {
  const sets = Array.isArray(entry?.sets) ? entry.sets : []
  let top = 0
  for (const set of sets) {
    if (!set?.done || isWarmupRow(set)) continue
    const w = resolveSetWeight(set, entry, workout, unit)
    if (w > top) top = w
  }
  const legacy = legacyTop(entry, workout, unit)
  const mode = entry?.target?.mode
  if (legacy != null && legacy > top && (!mode || mode === 'reps') && !sets.some(isWarmupRow)) top = legacy
  return top
}

function indexFor(workouts: Workout[], unit: Unit): Map<string, number> {
  let byUnit = indexes.get(workouts)
  if (!byUnit) indexes.set(workouts, byUnit = new Map())
  let index = byUnit.get(unit)
  if (!index) {
    index = new Map()
    byUnit.set(unit, index)
    for (const workout of workouts) {
      for (const entry of workout?.entries || []) {
        const top = bestOfEntry(entry, workout, unit)
        if (top > (index.get(entry?.id) || 0)) index.set(entry.id, top)
      }
    }
  }
  return index
}

const logOf = (S: Profile | null | undefined): Workout[] | null => (Array.isArray(S?.workouts) ? S.workouts : null)

export function best(S: Profile | null | undefined, exId: string | null | undefined): number {
  const workouts = logOf(S)
  if (!workouts || !exId) return 0
  return round2(indexFor(workouts, profileUnit(S)).get(exId) || 0)
}

const roundedOrZero = (value: number): number => (Number.isFinite(value) && value > 0 ? round1(value) : 0)

const peakOf = (entry: Entry, mode: LoggingMode, field: 'sec' | 'speed'): number => {
  let top = 0
  for (const set of metricRowsForEntry(entry, mode)) {
    const n = Number(set?.[field]) || 0
    if (n > top) top = n
  }
  return roundedOrZero(top)
}

const isPlainRepsEntry = (entry: Entry): boolean => {
  if (Array.isArray(entry?.sets) && entry.sets.some(isWarmupRow)) return false
  return loggedMode(entry) === 'reps'
}

export function metric(S: Profile | null | undefined, workout: Workout | ActiveWorkout, entry: Entry): number {
  const mode = loggedMode(entry, { metric: true })
  if (mode === 'time') return peakOf(entry, 'time', 'sec')
  if (mode === 'cardio') return peakOf(entry, 'cardio', 'speed')
  if (mode !== 'reps') return 0
  const unit = profileUnit(S)
  const rows = metricRowsForEntry(entry, 'reps')
  let top = 0
  for (const set of rows) {
    const w = resolveSetWeight(set, entry, workout, unit)
    if (w > top) top = w
  }
  const remembered = legacyTop(entry, workout, unit)
  if (rows.length && remembered != null && remembered > top && isPlainRepsEntry(entry)) top = remembered
  return round2(top)
}

const workoutIndexes: WeakMap<Workout[], Map<string, ExWorkoutSlots>> = new WeakMap()

const isPerformedWork = (set: SetRow | null | undefined): boolean => !!set?.done && !isWarmupRow(set)

const startOf = (workout: Workout | null | undefined): number => {
  const t = workoutTimestamp(workout)
  return Number.isFinite(t) ? t : 0
}

const isLater = (a: Workout, b: Workout | null | undefined): boolean => !b || compareWorkouts(a, b) >= 0

function slotOf(workout: Workout, entries: Entry[]): RawWorkoutSlot | null {
  let slot: RawWorkoutSlot | null = null
  for (const entry of entries) {
    const sets = Array.isArray(entry?.sets) ? entry.sets.filter(isPerformedWork) : []
    if (!sets.length) continue
    if (slot) slot.sets.push(...sets)
    else slot = { workout, sets, target: entry.target || null, unit: entryUnit(entry, workout, null) }
  }
  return slot
}

const keepLater = (current: RawWorkoutSlot | null | undefined, slot: RawWorkoutSlot): RawWorkoutSlot => (isLater(slot.workout, current?.workout) ? slot : (current ?? slot))

function workoutIndexFor(workouts: Workout[]): Map<string, ExWorkoutSlots> {
  let index = workoutIndexes.get(workouts)
  if (!index) {
    index = new Map()
    workoutIndexes.set(workouts, index)
    for (const workout of workouts) {
      const byEx: Map<string, Entry[]> = new Map()
      for (const entry of workout?.entries || []) {
        if (!entry) continue
        const cur = byEx.get(entry.id)
        if (cur) cur.push(entry)
        else byEx.set(entry.id, [entry])
      }
      for (const [exId, entries] of byEx) {
        const slot = slotOf(workout, entries)
        if (!slot) continue
        let slots = index.get(exId)
        if (!slots) index.set(exId, slots = { any: null, latest: null })
        if (isLater(workout, slots.latest)) slots.latest = workout
        slots.any = keepLater(slots.any, slot)
      }
    }
  }
  return index
}

function publicWorkout(slot: RawWorkoutSlot | null | undefined, unit: Unit): PublicWorkout | null {
  if (!slot) return null
  const from = slot.unit ?? unit
  const read = slot.sets.map(set => setIn(set, from, unit))
  const sets = read.every((set, i) => set === slot.sets[i]) ? slot.sets : read
  return { date: slot.workout.date, sets, target: targetIn(slot.target, from, unit) }
}

export function lastExerciseWorkout(S: Profile | null | undefined, exId: string | null | undefined): PublicWorkout | null {
  const workouts = logOf(S)
  if (!workouts || !exId) return null
  return publicWorkout(workoutIndexFor(workouts).get(exId)?.any, profileUnit(S))
}

export function latestWorkSetAt(S: Profile | null | undefined, exId: string | null | undefined): number | null {
  const workouts = logOf(S)
  if (!workouts || !exId) return null
  const workout = workoutIndexFor(workouts).get(exId)?.latest
  if (!workout) return null
  const ts = workoutTimestamp(workout)
  return Number.isFinite(ts) ? ts : null
}

export function lastWorkoutInRoutine(S: Profile | null | undefined, routineId: string | null | undefined): Workout | null {
  const workouts = logOf(S)
  if (!workouts || !routineId) return null
  let latest: Workout | null = null
  for (const workout of workouts) {
    if (workout?.routineId === routineId && isTrainedWorkout(workout) && isLater(workout, latest)) latest = workout
  }
  return latest
}

const timelines: WeakMap<Workout[], Map<Unit,{ byEx: Map<string,{ list: TimelinePoint[]; before: RunningBest[] }>; ids: Map<string, number> }>> = new WeakMap()
const summaries: WeakMap<Workout[], Map<Unit, Array<Map<string, ExWorkoutSummary>>>> = new WeakMap()

function summariesFor(workouts: Workout[], unit: Unit): Array<Map<string, ExWorkoutSummary>> {
  let byUnit = summaries.get(workouts)
  if (!byUnit) summaries.set(workouts, byUnit = new Map())
  let list = byUnit.get(unit)
  if (!list) {
    list = workouts.map(workout => summarize(workout, unit))
    byUnit.set(unit, list)
  }
  return list
}

function summarize(workout: Workout, unit: Unit): Map<string, ExWorkoutSummary> {
  const byEx: Map<string, ExWorkoutSummary> = new Map()
  for (const entry of workout?.entries || []) {
    if (!entry?.id) continue
    const cur = byEx.get(entry.id) || { load: 0, loadSet: null, est: 0, estSet: null }
    let setTop = 0
    let topSet: SetRow | null = null
    for (const set of doneWorkSets(entry)) {
      const w = resolveSetWeight(set, entry, workout, unit)
      if (w > setTop) { setTop = w; topSet = set }
      const est = estimate1RM(w, set.r)
      if (est != null && round1(est) > cur.est) { cur.est = round1(est); cur.estSet = { set, weight: w } }
    }
    const load = round2(bestOfEntry(entry, workout, unit))
    if (load > cur.load) { cur.load = load; cur.loadSet = load > round2(setTop) ? null : topSet }
    byEx.set(entry.id, cur)
  }
  return byEx
}

const cmpPoint = (a: { pos: number; date: string; start: number }, b: { pos: number; date: string; start: number }): number => compareWorkouts(a, b) || a.pos - b.pos

function timelineFor(workouts: Workout[], unit: Unit) {
  let byUnit = timelines.get(workouts)
  if (!byUnit) timelines.set(workouts, byUnit = new Map())
  let line = byUnit.get(unit)
  if (!line) {
    const sums = summariesFor(workouts, unit)
    const points: Map<string, TimelinePoint[]> = new Map()
    const ids: Map<string, number> = new Map()
    workouts.forEach((workout, pos) => {
      if (workout?.id != null && !ids.has(workout.id)) ids.set(workout.id, pos)
      for (const [id, top] of sums[pos]) {
        let list = points.get(id)
        if (!list) points.set(id, list = [])
        list.push({ pos, date: String(workout?.date || ''), start: startOf(workout), load: top.load, est: top.est })
      }
    })
    const byEx: Map<string,{ list: TimelinePoint[]; before: RunningBest[] }> = new Map()
    for (const [id, list] of points) {
      list.sort(cmpPoint)
      let load = 0
      let est = 0
      let seen = false
      const before = [{ load, est, seen }]
      for (const p of list) {
        if (p.load > 0 || p.est > 0) seen = true
        if (p.load > load) load = p.load
        if (p.est > est) est = p.est
        before.push({ load, est, seen })
      }
      byEx.set(id, { list, before })
    }
    byUnit.set(unit, line = { byEx, ids })
  }
  return line
}

function records(S: Profile | null | undefined, workout: Workout | null | undefined): WorkoutRecord[] {
  const workouts = logOf(S)
  if (!workouts || !workout) return []
  const unit = profileUnit(S)
  const { byEx, ids } = timelineFor(workouts, unit)
  const found = workouts.indexOf(workout)
  const at = found >= 0 ? found : ids.get(workout.id) ?? Infinity
  const target = { date: String(workout.date || ''), start: startOf(workout), pos: at }
  const out: WorkoutRecord[] = []
  for (const [id, now] of summarize(workout, unit)) {
    const line = byEx.get(id)
    if (!line) continue
    let lo = 0
    let hi = line.list.length
    while (lo < hi) {
      const mid = (lo + hi) >> 1
      if (cmpPoint(line.list[mid], target) < 0) lo = mid + 1
      else hi = mid
    }
    const { load, est, seen } = line.before[lo]
    if (!seen) continue
    if (now.load > load) {
      const set = now.loadSet
      out.push({ id, kind: 'load', set, weight: set ? round2(resolveSetWeight(set, workoutEntryOf(workout, id, set), workout, unit)) : now.load, r: set ? Math.round(Number(set.r) || 0) : 0, est: 0, prev: load })
    } else if (now.est > est && now.estSet) {
      const { set, weight: w } = now.estSet
      out.push({ id, kind: 'e1rm', set, weight: round2(w), r: Math.round(Number(set.r)), est: now.est, prev: est })
    }
  }
  return out
}

export function e1rmByWorkout(S: Profile | null | undefined, exId: string | null | undefined): Array<{ workout: Workout; t: number; date: string; y: number; weight: number; r: number }> {
  const workouts = logOf(S)
  if (!workouts || !exId) return []
  const sums = summariesFor(workouts, profileUnit(S))
  const points: Array<{ workout: Workout; t: number; date: string; y: number; weight: number; r: number }> = []
  workouts.forEach((workout, i) => {
    const top = sums[i].get(exId)
    if (!top?.est || !top.estSet) return
    points.push({
      workout,
      t: workoutTimestamp(workout),
      date: workout.date,
      y: top.est,
      weight: round2(top.estSet.weight),
      r: Math.round(Number(top.estSet.set.r)),
    })
  })
  return points
}

export function e1rmSeries(S: Profile | null | undefined, exId: string | null | undefined): Array<{ t: number; date: string; y: number; weight: number; r: number }> {
  return e1rmByWorkout(S, exId).map(({ workout, ...point }) => point)
}

export function best1RM(S: Profile | null | undefined, exId: string | null | undefined): { est: number; weight: number; r: number; date: string; t: number } | null {
  let standing: { est: number; weight: number; r: number; date: string; t: number } | null = null
  for (const point of e1rmSeries(S, exId)) {
    if (!standing || point.y > standing.est) {
      standing = { est: point.y, weight: point.weight, r: point.r, date: point.date, t: point.t }
    }
  }
  return standing
}

export const loadRecords = (S: Profile | null | undefined, workout: Workout | null | undefined): WorkoutRecord[] => records(S, workout).filter(r => r.kind === 'load')

export const e1rmRecords = (S: Profile | null | undefined, workout: Workout | null | undefined): Array<{ id: string; est: number; weight: number; r: number; prev: number }> =>
  records(S, workout).filter(r => r.kind === 'e1rm').map(({ id, est, weight: w, r, prev }) => ({ id, est, weight: w, r, prev }))

function workoutEntryOf(workout: Workout, id: string, set: SetRow): Entry | undefined {
  return (workout.entries || []).find(e => e?.id === id && e.sets?.includes(set))
}

export function tonnage(S: Profile | null | undefined, workout: Workout | ActiveWorkout | null | undefined): number {
  const unit = profileUnit(S)
  let total = 0
  for (const entry of workout?.entries || []) {
    for (const set of Array.isArray(entry?.sets) ? entry.sets : []) {
      if (!set?.done || isWarmupRow(set)) continue
      total += resolveSetWeight(set, entry, workout, unit) * (set.r || 0)
    }
  }
  return round1(total)
}
