import { isWarmupRow, doneWorkSets, loggedMode, metricRowsForEntry } from './set-row.js'
import { resolveSetWeight, normalizeWeight, entryUnit, round1, setIn, targetIn, profileUnit } from './units.js'
import { estimate1RM } from './onerm.js'
import { workoutTimestamp } from './dates.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */

/**
 * @typedef {{ workout: Workout, sets: SetRow[], target: Target | Partial<Target> | null, unit: Unit | null }} RawWorkoutSlot
 * @typedef {{ any: RawWorkoutSlot | null, byRoutine: Map<string, RawWorkoutSlot>, latest: Workout | null }} ExWorkoutSlots
 * @typedef {{ date: string, sets: SetRow[], target: Partial<Target> | null }} PublicWorkout
 * @typedef {{ load: number, loadSet: SetRow | null, est: number, estSet: { set: SetRow, weight: number } | null }} ExWorkoutSummary
 * @typedef {{ pos: number, date: string, start: number, load: number, est: number }} TimelinePoint
 * @typedef {{ load: number, est: number, seen: boolean }} RunningBest
 * @typedef {{ id: string, kind: 'load' | 'e1rm', set: SetRow | null, weight: number, r: number, est: number, prev: number }} WorkoutRecord
 */

/** @type {WeakMap<Workout[], Map<Unit, Map<string, number>>>} */
const indexes = new WeakMap()

/**
 * @param {Entry} entry
 * @param {Workout | ActiveWorkout} workout
 * @param {Unit} unit
 * @returns {number | null}
 */
const legacyTop = (entry, workout, unit) => {
  const raw = Number(entry?.topW)
  if (!Number.isFinite(raw)) return null
  return normalizeWeight(raw, entryUnit(entry, workout, unit), unit)
}

/**
 * @param {Entry} entry
 * @param {Workout | ActiveWorkout} workout
 * @param {Unit} unit
 * @returns {number}
 */
function bestOfEntry(entry, workout, unit) {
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

/**
 * @param {Workout[]} workouts
 * @param {Unit} unit
 * @returns {Map<string, number>}
 */
function indexFor(workouts, unit) {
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

/** @param {Profile | null | undefined} S @returns {Workout[] | null} */
const logOf = S => (Array.isArray(S?.workouts) ? S.workouts : null)

/**
 * Best: heaviest performed Work set of an exercise, in the Profile's unit rounded to 0.1; 0 when none.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {number}
 */
export function best(S, exId) {
  const workouts = logOf(S)
  if (!workouts || !exId) return 0
  return round1(indexFor(workouts, profileUnit(S)).get(exId) || 0)
}

/** @param {number} value @returns {number} */
const roundedOrZero = value => (Number.isFinite(value) && value > 0 ? round1(value) : 0)

/**
 * @param {Entry} entry
 * @param {LoggingMode} mode
 * @param {'sec' | 'speed'} field
 * @returns {number}
 */
const peakOf = (entry, mode, field) => {
  let top = 0
  for (const set of metricRowsForEntry(entry, mode)) {
    const n = Number(set?.[field]) || 0
    if (n > top) top = n
  }
  return roundedOrZero(top)
}

/**
 * Chart rule, separate from Best: a remembered top weight counts only on a plain reps Entry.
 * @param {Entry} entry
 * @returns {boolean}
 */
const isPlainRepsEntry = entry => {
  if (Array.isArray(entry?.sets) && entry.sets.some(isWarmupRow)) return false
  return loggedMode(entry) === 'reps'
}

/**
 * Chart metric: one Entry's result in its own Mode. A reps Entry is its heaviest performed reps
 * Work set, in the Profile's unit rounded to 0.1. A legacy top weight raises that score only when
 * the Entry is plain reps — no warm-up, no non-reps Work set — and the top weight is heavier.
 * A hold is the longest performed Work-set duration, in seconds. Cardio is the greatest performed
 * Work-set speed, in km/h. Nothing performed in that Mode is 0, so Best may still be heavier.
 * @param {Profile | null | undefined} S
 * @param {Workout | ActiveWorkout} workout
 * @param {Entry} entry
 * @returns {number}
 */
export function metric(S, workout, entry) {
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
  return roundedOrZero(top)
}

/** @type {WeakMap<Workout[], Map<string, ExWorkoutSlots>>} */
const workoutIndexes = new WeakMap()

/** @param {SetRow | null | undefined} set @returns {boolean} */
const isPerformedWork = set => !!set?.done && !isWarmupRow(set)

/** @param {Workout | null | undefined} workout @returns {number} */
const startOf = workout => {
  const t = workoutTimestamp(workout)
  return Number.isFinite(t) ? t : 0
}

/** @param {Workout} a @param {Workout | null | undefined} b @returns {boolean} */
const isLater = (a, b) => {
  if (!b) return true
  const da = String(a.date ?? '')
  const db = String(b.date ?? '')
  if (da !== db) return da > db
  return startOf(a) >= startOf(b)
}

/**
 * The session a Workout holds in these Entries of one exercise: their performed Work sets, under the
 * first such Entry's Target and unit. Null when none was performed.
 * @param {Workout} workout
 * @param {Entry[]} entries
 * @returns {RawWorkoutSlot | null}
 */
function slotOf(workout, entries) {
  /** @type {RawWorkoutSlot | null} */
  let slot = null
  for (const entry of entries) {
    const sets = Array.isArray(entry?.sets) ? entry.sets.filter(isPerformedWork) : []
    if (!sets.length) continue
    if (slot) slot.sets.push(...sets)
    else slot = { workout, sets, target: entry.target || null, unit: entryUnit(entry, workout, null) }
  }
  return slot
}

/** @param {RawWorkoutSlot | null | undefined} current @param {RawWorkoutSlot} slot @returns {RawWorkoutSlot} */
const keepLater = (current, slot) => (isLater(slot.workout, current?.workout) ? slot : (current ?? slot))

/** @param {Workout[]} workouts @returns {Map<string, ExWorkoutSlots>} */
function workoutIndexFor(workouts) {
  let index = workoutIndexes.get(workouts)
  if (!index) {
    index = new Map()
    workoutIndexes.set(workouts, index)
    for (const workout of workouts) {
      /** @type {Map<string, Entry[]>} */
      const byEx = new Map()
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
        if (!slots) index.set(exId, slots = { any: null, byRoutine: new Map(), latest: null })
        if (isLater(workout, slots.latest)) slots.latest = workout
        slots.any = keepLater(slots.any, slot)
        if (workout.routineId != null) slots.byRoutine.set(workout.routineId, keepLater(slots.byRoutine.get(workout.routineId), slot))
      }
    }
  }
  return index
}

/**
 * A session read in the Profile unit: Sets and Target are converted from their stamp (ADR 0031).
 * Rows already in the unit are returned as stored.
 * @param {RawWorkoutSlot | null | undefined} slot
 * @param {Unit} unit
 * @returns {PublicWorkout | null}
 */
function publicWorkout(slot, unit) {
  if (!slot) return null
  const from = slot.unit ?? unit
  const read = slot.sets.map(set => setIn(set, from, unit))
  const sets = read.every((set, i) => set === slot.sets[i]) ? slot.sets : read
  return { date: slot.workout.date, sets, target: targetIn(slot.target, from, unit) }
}

/**
 * Last session: latest Workout holding a performed Work set of the exercise, any Routine.
 * Date order, then start time; later array position breaks an exact tie. Sets span every Entry of the exercise.
 * Sets and Target are in the Profile's unit.
 * Null when never performed.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {PublicWorkout | null}
 */
export function lastExerciseWorkout(S, exId) {
  const workouts = logOf(S)
  if (!workouts || !exId) return null
  return publicWorkout(workoutIndexFor(workouts).get(exId)?.any, profileUnit(S))
}

/**
 * The latest session among the Entries `pick` chooses from each Workout, in one Routine when given.
 * @param {Workout[]} workouts
 * @param {string | null | undefined} routineId
 * @param {(workout: Workout) => Entry[]} pick
 * @returns {RawWorkoutSlot | null}
 */
function pickedWorkout(workouts, routineId, pick) {
  /** @type {RawWorkoutSlot | null} */
  let found = null
  for (const workout of workouts) {
    if (!workout || (routineId && workout.routineId !== routineId)) continue
    const slot = slotOf(workout, pick(workout))
    if (slot) found = keepLater(found, slot)
  }
  return found
}

/**
 * Last session within one Routine. Strict: null when that Routine never held the exercise.
 * Without `pick`, no routineId means lastExerciseWorkout. With `pick`, only the Entries it chooses from each
 * Workout count, in every Workout when there is no routineId; a Workout it chooses nothing performed
 * from is passed over.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @param {string | null | undefined} routineId
 * @param {(workout: Workout) => Entry[]} [pick] - Entries of `exId` to read from a Workout.
 * @returns {PublicWorkout | null}
 */
export function lastExerciseWorkoutInRoutine(S, exId, routineId, pick) {
  const workouts = logOf(S)
  if (!workouts || !exId) return null
  const unit = profileUnit(S)
  if (pick) return publicWorkout(pickedWorkout(workouts, routineId, pick), unit)
  if (!routineId) return lastExerciseWorkout(S, exId)
  return publicWorkout(workoutIndexFor(workouts).get(exId)?.byRoutine.get(routineId), unit)
}

/**
 * Latest Work set time: start timestamp in ms of the exercise's latest performed Work set's Workout (date midnight when unstamped), or null.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {number | null}
 */
export function latestWorkSetAt(S, exId) {
  const workouts = logOf(S)
  if (!workouts || !exId) return null
  const workout = workoutIndexFor(workouts).get(exId)?.latest
  if (!workout) return null
  const ts = workoutTimestamp(workout)
  return Number.isFinite(ts) ? ts : null
}

/**
 * Last Workout of a Routine: the latest Workout run from it, whatever it held (date, then start time); null if never run.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} routineId
 * @returns {Workout | null}
 */
export function lastWorkoutInRoutine(S, routineId) {
  const workouts = logOf(S)
  if (!workouts || !routineId) return null
  /** @type {Workout | null} */
  let latest = null
  for (const workout of workouts) {
    if (workout?.routineId === routineId && isLater(workout, latest)) latest = workout
  }
  return latest
}

/** @type {WeakMap<Workout[], Map<Unit, { byEx: Map<string, { list: TimelinePoint[], before: RunningBest[] }>, ids: Map<string, number> }>>} */
const timelines = new WeakMap()
/** @type {WeakMap<Workout[], Map<Unit, Array<Map<string, ExWorkoutSummary>>>>} */
const summaries = new WeakMap()

/**
 * @param {Workout[]} workouts
 * @param {Unit} unit
 * @returns {Array<Map<string, ExWorkoutSummary>>}
 */
function summariesFor(workouts, unit) {
  let byUnit = summaries.get(workouts)
  if (!byUnit) summaries.set(workouts, byUnit = new Map())
  let list = byUnit.get(unit)
  if (!list) {
    list = workouts.map(workout => summarize(workout, unit))
    byUnit.set(unit, list)
  }
  return list
}

/**
 * @param {Workout} workout
 * @param {Unit} unit
 * @returns {Map<string, ExWorkoutSummary>}
 */
function summarize(workout, unit) {
  /** @type {Map<string, ExWorkoutSummary>} */
  const byEx = new Map()
  for (const entry of workout?.entries || []) {
    if (!entry?.id) continue
    const cur = byEx.get(entry.id) || { load: 0, loadSet: null, est: 0, estSet: null }
    let setTop = 0
    /** @type {SetRow | null} */
    let topSet = null
    for (const set of doneWorkSets(entry)) {
      const w = resolveSetWeight(set, entry, workout, unit)
      if (w > setTop) { setTop = w; topSet = set }
      const est = estimate1RM(w, set.r)
      if (est != null && round1(est) > cur.est) { cur.est = round1(est); cur.estSet = { set, weight: w } }
    }
    const load = round1(bestOfEntry(entry, workout, unit))
    if (load > cur.load) { cur.load = load; cur.loadSet = load > round1(setTop) ? null : topSet }
    byEx.set(entry.id, cur)
  }
  return byEx
}

/** @param {{ pos: number, date: string, start: number }} a @param {{ pos: number, date: string, start: number }} b @returns {number} */
const cmpPoint = (a, b) => (a.date !== b.date ? (a.date < b.date ? -1 : 1) : a.start !== b.start ? a.start - b.start : a.pos - b.pos)

/**
 * Per exercise, points in (date, start, position) order with the running best before each, so a Workout reads its history by binary search.
 * @param {Workout[]} workouts
 * @param {Unit} unit
 */
function timelineFor(workouts, unit) {
  let byUnit = timelines.get(workouts)
  if (!byUnit) timelines.set(workouts, byUnit = new Map())
  let line = byUnit.get(unit)
  if (!line) {
    const sums = summariesFor(workouts, unit)
    /** @type {Map<string, TimelinePoint[]>} */
    const points = new Map()
    /** @type {Map<string, number>} */
    const ids = new Map()
    workouts.forEach((workout, pos) => {
      if (workout?.id != null && !ids.has(workout.id)) ids.set(workout.id, pos)
      for (const [id, top] of sums[pos]) {
        let list = points.get(id)
        if (!list) points.set(id, list = [])
        list.push({ pos, date: String(workout?.date || ''), start: startOf(workout), load: top.load, est: top.est })
      }
    })
    /** @type {Map<string, { list: TimelinePoint[], before: RunningBest[] }>} */
    const byEx = new Map()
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

/**
 * Records: the exercises a Workout set a Record in, read from the Training log. A Record is the Workout's
 * heaviest Set (load) or best Estimated 1RM Set beating every earlier performed Work set; an exercise's first
 * performed session is a baseline and an exercise is judged once per Workout. Load wins when both would count.
 * The Workout may be a copy of one in the log (found by id) or not yet added to it.
 *
 * @param {Profile | null | undefined} S
 * @param {Workout | null | undefined} workout
 * @returns {WorkoutRecord[]}
 *   One per exercise in Entry order. `set` is the Workout's own Set (null for a legacy top weight, with r 0);
 *   `weight`, `prev` and `est` are in the Profile's unit, `prev` the earlier Best (load) or best estimate (e1rm).
 */
function records(S, workout) {
  const workouts = logOf(S)
  if (!workouts || !workout) return []
  const unit = profileUnit(S)
  const { byEx, ids } = timelineFor(workouts, unit)
  const found = workouts.indexOf(workout)
  const at = found >= 0 ? found : ids.get(workout.id) ?? Infinity
  const target = { date: String(workout.date || ''), start: startOf(workout), pos: at }
  /** @type {WorkoutRecord[]} */
  const out = []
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
      out.push({ id, kind: 'load', set, weight: set ? round1(resolveSetWeight(set, workoutEntryOf(workout, id, set), workout, unit)) : now.load, r: set ? Math.round(Number(set.r) || 0) : 0, est: 0, prev: load })
    } else if (now.est > est && now.estSet) {
      const { set, weight: w } = now.estSet
      out.push({ id, kind: 'e1rm', set, weight: round1(w), r: Math.round(Number(set.r)), est: now.est, prev: est })
    }
  }
  return out
}

/**
 * Estimated 1RM by Workout: the points of e1rmSeries, each with the Workout it comes from, for a
 * reader that needs more of that Workout than its date (a Strength level reads the body weight then).
 *
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {Array<{workout: Workout, t: number, date: string, y: number, weight: number, r: number}>}
 */
export function e1rmByWorkout(S, exId) {
  const workouts = logOf(S)
  if (!workouts || !exId) return []
  const sums = summariesFor(workouts, profileUnit(S))
  /** @type {Array<{workout: Workout, t: number, date: string, y: number, weight: number, r: number}>} */
  const points = []
  workouts.forEach((workout, i) => {
    const top = sums[i].get(exId)
    if (!top?.est || !top.estSet) return
    points.push({
      workout,
      t: workoutTimestamp(workout),
      date: workout.date,
      y: top.est,
      weight: round1(top.estSet.weight),
      r: Math.round(Number(top.estSet.set.r)),
    })
  })
  return points
}

/**
 * Estimated 1RM series: one point per Workout with an estimable performed Work set of the exercise,
 * in Profile Workout order. `y` is the estimate Records already use for that Workout, across every
 * Entry. `weight` and `r` are the Set behind it, `t` and `date` the Workout's. Loads are in the Profile's unit.
 * A hold or a cardio Entry with no reps adds no point.
 *
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {Array<{t: number, date: string, y: number, weight: number, r: number}>}
 */
export function e1rmSeries(S, exId) {
  return e1rmByWorkout(S, exId).map(({ workout, ...point }) => point)
}

/**
 * Standing Estimated 1RM: the series point with the greatest `y`, or null when none exists.
 * A tie keeps the earlier point. `{ est, weight, r, date, t }` uses the Profile's unit.
 * @param {Profile | null | undefined} S
 * @param {string | null | undefined} exId
 * @returns {{ est: number, weight: number, r: number, date: string, t: number } | null}
 */
export function best1RM(S, exId) {
  /** @type {{ est: number, weight: number, r: number, date: string, t: number } | null} */
  let standing = null
  for (const point of e1rmSeries(S, exId)) {
    if (!standing || point.y > standing.est) {
      standing = { est: point.y, weight: point.weight, r: point.r, date: point.date, t: point.t }
    }
  }
  return standing
}

/**
 * The load Records of a Workout (see records).
 * @param {Profile | null | undefined} S
 * @param {Workout | null | undefined} workout
 * @returns {WorkoutRecord[]}
 */
export const loadRecords = (S, workout) => records(S, workout).filter(r => r.kind === 'load')

/**
 * The Estimated 1RM Records of a Workout, as {id, est, weight, r, prev}.
 * @param {Profile | null | undefined} S
 * @param {Workout | null | undefined} workout
 * @returns {Array<{ id: string, est: number, weight: number, r: number, prev: number }>}
 */
export const e1rmRecords = (S, workout) =>
  records(S, workout).filter(r => r.kind === 'e1rm').map(({ id, est, weight: w, r, prev }) => ({ id, est, weight: w, r, prev }))

/**
 * @param {Workout} workout
 * @param {string} id
 * @param {SetRow} set
 * @returns {Entry | undefined}
 */
function workoutEntryOf(workout, id, set) {
  return (workout.entries || []).find(e => e?.id === id && e.sets?.includes(set))
}

/**
 * Tonnage: load x reps of a Workout's performed Work sets (warm-ups excluded), in the Profile's unit rounded to 0.1.
 * @param {Profile | null | undefined} S
 * @param {Workout | ActiveWorkout | null | undefined} workout
 * @returns {number}
 */
export function tonnage(S, workout) {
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
