import { catalogueOf } from './catalogue.js'
import { fatigueOf, strengthOf, fatigueStateOf } from './recovery.js'
import { MUSCLES, loadOfWorkouts, loadOfRoutine, rankOf, lastTrainedByMuscle } from './muscles.js'
import { currentBodyweightKg, weighIns } from './bodyweight.js'
import { readSet, round1 } from './units.js'
import { best1RM, e1rmSeries, loadRecords, metric } from './training-log.js'
import {
  displayScale, scaleName, toScale, avgRir,
  effortSummary, effortWeeks, effortHistogram, isHardSet, rirOf, hasEffort, effortOf, HARD_RIR,
} from './effort.js'
import { modeOf } from './workout-model.js'
import { isPerformed, isWorkSet, metricRowsForEntry, metricModeForEntry } from './workout-sets.js'
import { workoutTimestamp, isoOf, weekKey, monthKey, DAY_MS, parseDay } from './dates.js'
import { trainedWeeks, effectiveRoutine } from './history.js'
import { streakOf } from './streak.js'
import { strengthExerciseRowsForMuscle } from './strength-exercises.js'
import { volumeRangeOf, verdictOf } from './volume-ranges.js'
import { REST } from './schedule.js'
import { strengthLevelsOf, strengthLevelOf } from './strength-level.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').CustomExercise} CustomExercise */
/** @typedef {import('./types.js').WeighIn} WeighIn */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {{ lookup: (id: string) => CustomExercise | null }} StatsCatalogue */

const builtIn = catalogueOf(null)
/** @type {StatsCatalogue} */
export const defaultCatalogue = { lookup: id => builtIn.get(id) ?? null }

/** @param {string} fn @param {unknown} now @returns {number} */
function requireNow(fn, now) {
  const current = now
  if (typeof current !== 'number' || !Number.isFinite(current)) throw new Error(`${fn}: now is required`)
  return current
}

/**
 * @param {Profile | null | undefined} S
 * @param {StatsCatalogue | null | undefined} catalogue
 * @returns {StatsCatalogue}
 */
function resolveCatalogue(S, catalogue) {
  if (catalogue) return catalogue
  const custom = new Map((S?.customEx || []).map(ex => [ex.id, ex]))
  /** @type {Map<string, CustomExercise>} */
  const historical = new Map()
  for (const workout of S?.workouts || []) {
    for (const entry of workout.entries || []) {
      if (!entry || typeof entry !== 'object') continue
      const snapshot = entry.exercise || entry.muscleSnapshot || entry
      const name = snapshot.n || entry.n
      if (name) historical.set(entry.id, /** @type {CustomExercise} */ ({ bp: '', ...entry, ...snapshot, n: name }))
    }
  }
  return { lookup: id => custom.get(id) || defaultCatalogue.lookup(id) || historical.get(id) || null }
}

/**
 * @param {Profile | null | undefined} S
 * @param {StatsCatalogue} catalogue
 * @returns {StatsCatalogue}
 */
function muscleCatalogueOf(S, catalogue) {
  /** @type {Map<string, CustomExercise>} */
  const logged = new Map()
  for (const workout of S?.workouts || []) {
    for (const entry of workout.entries || []) {
      if (!entry || typeof entry !== 'object') continue
      if (logged.has(entry.id)) continue
      const snapshot = entry.exercise || entry.muscleSnapshot || entry
      const weights = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && 'muscleWeights' in snapshot
        ? snapshot.muscleWeights
        : null
      if (weights && typeof weights === 'object' && !Array.isArray(weights) && Object.keys(weights).length) {
        logged.set(entry.id, /** @type {CustomExercise} */ ({ bp: '', ...entry, ...snapshot, n: snapshot.n || entry.n || entry.id }))
      }
    }
  }
  return { lookup: id => logged.get(id) || catalogue.lookup(id) || null }
}

/**
 * An entry with its catalogue exercise merged underneath, so muscle attribution reads the catalogue.
 * @template {Entry | Target} T
 * @param {T} entry
 * @param {StatsCatalogue} catalogue
 * @returns {T}
 */
function withCatalogueEntry(entry, catalogue) {
  const resolved = entry?.id ? catalogue?.lookup(entry.id) : null
  return resolved && typeof resolved === 'object' ? { ...resolved, ...entry } : entry
}

/**
 * @param {Array<Workout | ActiveWorkout>} workouts
 * @param {StatsCatalogue} catalogue
 * @returns {Workout[]}
 */
function projectWorkouts(workouts, catalogue) {
  return (workouts || []).map(workout => /** @type {Workout} */ ({
    ...workout,
    entries: (workout.entries || [])
      .filter(entry => entry && typeof entry === 'object')
      .map(entry => withCatalogueEntry(entry, catalogue)),
  }))
}

/**
 * @template {Workout | WeighIn} T
 * @param {T[]} workouts
 * @param {number} now
 * @param {number | null | undefined} days
 * @returns {T[]}
 */
function inWindow(workouts, now, days) {
  if (!days) return [...(workouts || [])]
  const cutoff = now - days * DAY_MS
  return (workouts || []).filter(w => {
    const ts = workoutTimestamp(w)
    return Number.isFinite(ts) && ts > cutoff
  })
}

/**
 * @param {Profile | null | undefined} S
 * @param {number | string | null | undefined} override
 * @returns {number | null}
 */
function resolveBodyweightKg(S, override) {
  if (override === undefined || override === null) return currentBodyweightKg(S)
  const n = Number(override)
  return Number.isFinite(n) && n > 0 ? n : null
}

/**
 * @param {Profile | null | undefined} S
 * @param {number} now
 * @param {Workout[]} attributed
 * @param {number | null} bodyweightKg
 * @returns {{ values: Record<string, number>, states: Record<string, string> }}
 */
function fatigueReading(S, now, attributed, bodyweightKg) {
  const values = fatigueOf(attributed, now, catalogueOf(S?.customEx), { bodyweightKg, unit: S?.unit })
  const states = Object.fromEntries(
    MUSCLES.map(slug => [slug, fatigueStateOf(values[slug])]),
  )
  return { values, states }
}

/** @param {Workout[]} workouts @returns {SetRow[]} */
function workSetsOf(workouts) {
  /** @type {SetRow[]} */
  const out = []
  for (const w of workouts || []) {
    for (const e of w?.entries || []) {
      if (!e || typeof e !== 'object') continue
      for (const s of e?.sets || []) {
        if (isPerformed(s) && isWorkSet(s)) out.push(s)
      }
    }
  }
  return out
}

/**
 * The day an Active workout belongs to: its date, else the day it started.
 * @param {ActiveWorkout | null | undefined} active
 * @returns {string | null}
 */
function activeDayOf(active) {
  if (typeof active?.d === 'string') return active.d
  return active && Number.isFinite(active.start) ? isoOf(new Date(active.start)) : null
}

/**
 * Planned work-set load still ahead this ISO week: today's routine (only before anything is
 * trained today) plus every remaining day's effective routine. Null without a week schedule
 * naming at least one existing routine.
 * @param {Profile | null | undefined} S
 * @param {string} today
 * @param {StatsCatalogue} muscleCatalogue
 * @returns {Record<string, number> | null}
 */
function plannedLoadOf(S, today, muscleCatalogue) {
  const routineIds = new Set((S?.routines || []).map(r => r?.id))
  if (!Object.values(S?.week || {}).some(id => id && id !== REST && routineIds.has(id))) return null
  const week = weekKey(today)
  const trainedToday = activeDayOf(S?.active) === today || (S?.workouts || []).some(w => w.d === today)
  /** @type {Record<string, number>} */
  const planned = {}
  const day = parseDay(today)
  if (trainedToday) day.setDate(day.getDate() + 1)
  for (let iso = isoOf(day); weekKey(iso) === week; day.setDate(day.getDate() + 1), iso = isoOf(day)) {
    const routine = effectiveRoutine(S, iso)
    if (!routine) continue
    const ex = (routine.ex || []).map(c => withCatalogueEntry(c, muscleCatalogue))
    const load = loadOfRoutine({ ...routine, ex }, catalogueOf(S?.customEx))
    for (const slug in load) planned[slug] = (planned[slug] || 0) + load[slug]
  }
  return planned
}

/**
 * Weekly volume reading: effective sets done this ISO week (Workouts plus the Active workout)
 * per muscle, against its volume range.
 * @param {Profile | null | undefined} S
 * @param {string} today
 * @param {StatsCatalogue} muscleCatalogue
 */
function weeklyVolumeOf(S, today, muscleCatalogue) {
  const week = weekKey(today)
  const thisWeek = (S?.workouts || []).filter(w => weekKey(w.d) === week)
  const activeDay = activeDayOf(S?.active)
  const sources = S?.active && activeDay && weekKey(activeDay) === week ? [...thisWeek, S.active] : thisWeek
  const raw = loadOfWorkouts(projectWorkouts(sources, muscleCatalogue), catalogueOf(S?.customEx))
  const planned = plannedLoadOf(S, today, muscleCatalogue)
  const muscles = Object.fromEntries(MUSCLES.map(slug => {
    const done = round1(raw[slug] || 0)
    const projected = planned ? round1((raw[slug] || 0) + (planned[slug] || 0)) : null
    const { range, edited } = volumeRangeOf(S, slug)
    return [slug, { done, projected, range, verdict: verdictOf(projected ?? done, range, slug), edited }]
  }))
  return { week, muscles }
}

/**
 * Fatigue values and states for the Profile's completed Workouts.
 * @param {Profile | null | undefined} S
 * @param {number} now
 * @returns {{ values: Record<string, number>, states: Record<string, string> }}
 */
export function selectFatigue(S, now) {
  const current = requireNow('selectFatigue', now)
  const catalogue = resolveCatalogue(S, undefined)
  const muscleCatalogue = muscleCatalogueOf(S, catalogue)
  const attributed = projectWorkouts(S?.workouts || [], muscleCatalogue)
  return fatigueReading(S, current, attributed, resolveBodyweightKg(S, undefined))
}

/**
 * Compute overview stats for the Stats view.
 * @param {Profile | null | undefined} S
 * @param {{ now?: number, catalogue?: StatsCatalogue, muscleDays?: number, effortDays?: number, bodyweightDays?: number, hardOnly?: boolean, bodyweightKg?: number | null }} [opts={}]
 */
export function selectStatsOverview(S, opts = {}) {
  const now = requireNow('selectStatsOverview', opts?.now)
  const catalogue = resolveCatalogue(S, opts?.catalogue)
  const muscleCatalogue = muscleCatalogueOf(S, catalogue)
  const muscleDays = opts?.muscleDays ?? 30
  const effortDays = opts?.effortDays ?? 90
  const hardRequested = !!opts?.hardOnly
  const bodyweightKg = resolveBodyweightKg(S, opts?.bodyweightKg)
  const workouts = S?.workouts || []
  const attributed = projectWorkouts(workouts, muscleCatalogue)

  const fatigue = fatigueReading(S, now, attributed, bodyweightKg)
  const exercises = catalogueOf(S?.customEx)
  const strengthValues = strengthOf(attributed, now, exercises, { bodyweightKg, unit: S?.unit })
  const trainedAt = lastTrainedByMuscle(attributed, exercises)
  /** @type {Record<string, number | null>} */
  const latest = Object.fromEntries(MUSCLES.map(slug =>
    [slug, Number.isFinite(trainedAt[slug]) ? trainedAt[slug] : null]))
  /** @type {Record<string, number | null>} */
  const trainingWeeks = Object.fromEntries(MUSCLES.map(slug => {
    const ts = latest[slug]
    return [slug, ts == null ? null : Math.max(0, Math.floor((now - ts) / DAY_MS / 7))]
  }))
  const { worked: strengthOrder } = rankOf(strengthValues)

  const today = isoOf(new Date(now))
  const muscleWin = muscleDays === 7
    ? workouts.filter(w => weekKey(w.d) === weekKey(today))
    : inWindow(workouts, now, muscleDays)
  const windowSets = workSetsOf(muscleWin)
  const rated = windowSets.some(s => rirOf(s) != null)
  const hardActive = hardRequested && windowSets.some(isHardSet)
  const rawLoad = loadOfWorkouts(projectWorkouts(muscleWin, muscleCatalogue), exercises, hardActive ? isHardSet : undefined)
  /** @type {Record<string, number>} */
  const load = Object.fromEntries(MUSCLES.map(slug => [slug, round1(rawLoad[slug] || 0)]))
  const { worked, missed } = rankOf(load)

  const scale = displayScale(S)
  const effortWin = inWindow(workouts, now, effortDays)
  const scoped = S ? { ...S, workouts: effortWin } : null
  const sum = effortSummary(scoped, 0, now)
  const weeks = effortWeeks(scoped, 0, now).map(e => ({
    t: e.t, rir: e.rir, y: toScale(scale, e.rir), n: e.n, sets: e.sets,
  }))
  const bins = effortHistogram(scoped, 0, now)
  const maxBin = Math.max(1, ...bins.map(bin => bin.n))
  const histogram = bins.map(bin => ({ ...bin,
    value: toScale(scale, bin.rir), hard: bin.rir <= HARD_RIR,
    width: Math.round(bin.n / maxBin * 100), percent: Math.round(bin.pct * 100),
  }))
  const logged = weighIns(S).filter(b => Number.isFinite(Number(b.w)) && Number(b.w) > 0 && Number.isFinite(workoutTimestamp(b)))
    .slice().sort((a, b) => workoutTimestamp(a) - workoutTimestamp(b))
  const recentWeight = inWindow(logged, now, 30)
  const lastRecent = recentWeight.at(-1)
  const bodyweight = {
    points: inWindow(logged, now, opts.bodyweightDays ?? 90).map(b => ({ t: workoutTimestamp(b), d: b.d, y: Number(b.w) })),
    latest: logged.at(-1) || null,
    delta30: recentWeight.length > 1 && lastRecent ? round1(lastRecent.w - recentWeight[0].w) : null,
    goal: S?.targetW != null && Number.isFinite(S.targetW) && S.targetW > 0 ? S.targetW : null,
  }

  /** @type {Array<{ id: string, name: string, current: number, mode: LoggingMode, unit: string }>} */
  const index = []
  for (const [id, pairs] of entriesByExercise(S)) {
    const record = catalogue.lookup(id)
    if (!record) continue
    const mode = resolveMode(pairs, record, S)
    const current = chartPointsOf(S, pairs, mode).at(-1)?.y ?? 0
    index.push({ id, name: record.n || id, current, mode, unit: unitFor(mode, S) })
  }
  const exerciseIndex = index.toSorted((a, b) => b.current - a.current || a.name.localeCompare(b.name))

  const streak = streakOf(S, now)

  return {
    now,
    exerciseIndex,
    bodyweightKg,
    bodyweight,
    counts: { total: workouts.length, month: workouts.filter(w => monthKey(w) === monthKey(today)).length, streak: { current: streak.current, best: streak.best }, weeks12: trainedWeeks(S, now) },
    workouts: { recent: [...workouts].reverse().slice(0, 6), forDay: /** @param {string} day */ day => workouts.filter(w => w.d === day) },
    scale,
    scaleName: scaleName(scale),
    muscles: {
      days: muscleDays,
      count: muscleWin.length,
      max: worked.length ? load[worked[0]] : 0,
      hardRequested,
      rated,
      hardActive,
      load,
      worked,
      missed,
      top: worked.slice(0, 5),
    },
    fatigue,
    weeklyVolume: weeklyVolumeOf(S, today, muscleCatalogue),
    strengthLevels: strengthLevelsOf(S, now),
    strength: {
      values: strengthValues,
      latest,
      weeks: trainingWeeks,
      order: strengthOrder,
      detrained: strengthOrder.filter(slug => strengthValues[slug] < 1),
    },
    hasEffort: hasEffort(S),
    effortEnabled: effortOf(S) !== 'none',
    effort: sum.rated ? {
      days: effortDays,
      hardThreshold: toScale(scale, HARD_RIR),
      avg: toScale(scale, sum.avg),
      hardPct: sum.hardPct,
      done: sum.done,
      rated: sum.rated,
      hard: sum.hard,
      weeks,
      histogram,
    } : null,
    exercisesFor: /** @param {string} slug */ slug => strengthExerciseRowsForMuscle(S ? { ...S, workouts: attributed } : null, now, slug),
  }
}

/**
 * Every Entry of each exercise with its Workout, in log order.
 * @param {Profile | null | undefined} S
 * @returns {Map<string, Array<{ workout: Workout, entry: Entry }>>}
 */
function entriesByExercise(S) {
  /** @type {Map<string, Array<{ workout: Workout, entry: Entry }>>} */
  const out = new Map()
  for (const workout of S?.workouts || []) {
    for (const entry of workout?.entries || []) {
      if (!entry || typeof entry !== 'object') continue
      const pairs = out.get(entry.id) || []
      pairs.push({ workout, entry })
      out.set(entry.id, pairs)
    }
  }
  return out
}

/**
 * @param {Array<{ workout: Workout, entry: Entry }>} pairs
 * @param {CustomExercise} catalogueRecord
 * @param {Profile | null | undefined} S
 * @returns {LoggingMode}
 */
function resolveMode(pairs, catalogueRecord, S) {
  for (let i = pairs.length - 1; i >= 0; i--) {
    const mode = metricModeForEntry(pairs[i].entry)
    if (mode) return mode
  }
  return modeOf(catalogueRecord, catalogueOf(S?.customEx))
}

/**
 * @param {LoggingMode} mode
 * @param {Profile | null | undefined} S
 * @returns {string}
 */
const unitFor = (mode, S) => mode === 'cardio' ? 'km/h' : mode === 'time' ? 's' : (S?.unit ?? 'kg')

/**
 * The exercise chart's points: one per Workout, across its Entries logged in the Mode.
 * @param {Profile | null | undefined} S
 * @param {Array<{ workout: Workout, entry: Entry }>} pairs
 * @param {LoggingMode} mode
 * @returns {Array<{ workout: Workout, entries: Entry[], y: number }>}
 */
function chartPointsOf(S, pairs, mode) {
  /** @type {Map<Workout, Entry[]>} */
  const byWorkout = new Map()
  for (const { workout, entry } of pairs) {
    if (metricModeForEntry(entry) !== mode) continue
    byWorkout.set(workout, [...byWorkout.get(workout) || [], entry])
  }
  return [...byWorkout]
    .map(([workout, entries]) => ({ workout, entries, y: round1(Math.max(...entries.map(entry => metric(S, workout, entry)))) }))
    .filter(point => point.y > 0)
}

/**
 * @param {Profile | null | undefined} S
 * @param {Workout} workout
 * @param {string} exId
 * @param {SetRow[]} rows
 * @param {LoggingMode} mode
 * @returns {number | null}
 */
function recordIndexOf(S, workout, exId, rows, mode) {
  if (mode !== 'reps') return null
  const rec = loadRecords(S, workout).find(r => r.id === exId)
  const at = rec?.set ? rows.indexOf(rec.set) : -1
  return at < 0 ? null : at
}

/**
 * Compute per-exercise chart series and stats for the Stats view.
 * @param {Profile | null | undefined} S
 * @param {string} exId
 * @param {{ now?: number, catalogue?: StatsCatalogue }} [opts={}]
 */
export function selectExerciseStats(S, exId, opts = {}) {
  const now = requireNow('selectExerciseStats', opts?.now)
  const catalogue = resolveCatalogue(S, opts?.catalogue)
  const catalogueRecord = catalogue.lookup(exId) ?? null
  if (catalogueRecord == null) return null

  const pairs = entriesByExercise(S).get(exId) || []
  const mode = resolveMode(pairs, catalogueRecord, S)
  const unit = unitFor(mode, S)
  const scale = displayScale(S)

  const points = chartPointsOf(S, pairs, mode).map(({ workout, entries, y }) => {
    const logged = entries.flatMap(entry => metricRowsForEntry(entry, mode).map(row => ({ entry, row })))
    return {
      t: workoutTimestamp(workout),
      d: workout?.d,
      y,
      sets: logged.map(({ entry, row }) => readSet(row, entry, workout, S?.unit || 'kg')),
      targets: logged.map(({ entry }) => entry.target || null),
      record: recordIndexOf(S, workout, exId, logged.map(({ row }) => row), mode),
    }
  })
  const best = points.reduce((m, p) => Math.max(m, p.y), 0)

  const rirs = points.map(p => avgRir(p.sets))
  const ratedCount = rirs.filter(v => v != null).length
  const dots = points.map((p, i) => {
    const rir = rirs[i]
    return {
      ...p,
      m: rir == null ? null : 1 - Math.min(4, Math.max(0, rir)) / 4,
      effort: toScale(scale, rir),
    }
  })
  /** @type {Array<{ t: number, d: string, y: number | null }>} */
  const effortPoints = []
  points.forEach((p, i) => {
    if (rirs[i] != null) effortPoints.push({ t: p.t, d: p.d, y: toScale(scale, rirs[i]) })
  })

  const e1rmPoints = mode === 'reps' ? e1rmSeries(S, exId) : []
  const e1rmBest = mode === 'reps' ? best1RM(S, exId) : null

  return {
    id: exId,
    name: catalogueRecord?.n ?? exId,
    mode,
    unit,
    points: dots,
    recent: points.slice(-5).reverse(),
    best,
    e1rmPoints,
    e1rmBest,
    strength: strengthLevelOf(S, exId, now),
    hasEffort: ratedCount > 0,
    effort: ratedCount ? {
      scale,
      avg: toScale(scale, avgRir(points.flatMap(p => p.sets))),
      points: effortPoints,
      ratedCount,
      hasCurve: ratedCount >= 3,
    } : null,
    now,
  }
}
