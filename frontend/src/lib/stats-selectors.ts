import { catalogueOfProfile } from './catalogue.ts'
import { fatigueOf, strengthOf, fatigueStateOf } from './recovery.ts'
import { MUSCLES } from './muscles.ts'
import { loadOfWorkouts, loadOfRoutine, rankOf, lastTrainedByMuscle } from './muscle-load.ts'
import { currentBodyweightKg, weighIns } from './bodyweight.ts'
import { readSet, round1, profileUnit } from './units.ts'
import { best, best1RM, e1rmSeries, loadRecords, metric } from './training-log.ts'
import {
  displayScale, scaleName, toScale, avgRir,
  effortSummary, effortWeeks, effortHistogram, isHardSet, rirOf, hasEffort, effortOf, HARD_RIR,
} from './effort.ts'
import { plannedMode, loggedMode, isPerformed, isWorkSet, metricRowsForEntry } from './set-row.ts'
import { workoutTimestamp, isoOf, weekKey, DAY_MS, parseDay } from './dates.ts'
import { strengthExerciseRowsForMuscle } from './strength-exercises.ts'
import { volumeRangeOf, verdictOf } from './volume-ranges.ts'
import { REST, rangeReading, routineReading, streakReading } from './schedule.ts'
import { strengthLevelsOf, strengthLevelOf } from './strength-level.ts'
import type { Profile, Workout, ActiveWorkout, Entry, SetRow, Target, CustomExercise, WeighIn, LoggingMode } from './types.ts'
import type { Catalogue } from './catalogue.ts'

type RecordLookup = (id: string) => CustomExercise | null

function requireNow(fn: string, now: unknown): number {
  const current = now
  if (typeof current !== 'number' || !Number.isFinite(current)) throw new Error(`${fn}: now is required`)
  return current
}

function recordLookupOf(S: Profile | null | undefined, catalogue: Catalogue): RecordLookup {
  const historical: Map<string, CustomExercise> = new Map()
  for (const workout of S?.workouts || []) {
    for (const entry of workout.entries || []) {
      if (!entry || typeof entry !== 'object') continue
      const snapshot = entry.exercise || entry.muscleSnapshot || entry
      const name = snapshot.name || entry.name
      if (name) historical.set(entry.id, ({ bodyPart: '', ...entry, ...snapshot, name: name }) as CustomExercise)
    }
  }
  return id => catalogue.get(id) || historical.get(id) || null
}

function muscleLookupOf(S: Profile | null | undefined, lookup: RecordLookup): RecordLookup {
  const logged: Map<string, CustomExercise> = new Map()
  for (const workout of S?.workouts || []) {
    for (const entry of workout.entries || []) {
      if (!entry || typeof entry !== 'object') continue
      if (logged.has(entry.id)) continue
      const snapshot = entry.exercise || entry.muscleSnapshot || entry
      const weights = snapshot && typeof snapshot === 'object' && !Array.isArray(snapshot) && 'muscleWeights' in snapshot
        ? snapshot.muscleWeights
        : null
      if (weights && typeof weights === 'object' && !Array.isArray(weights) && Object.keys(weights).length) {
        logged.set(entry.id, ({ bodyPart: '', ...entry, ...snapshot, name: snapshot.name || entry.name || entry.id }) as CustomExercise)
      }
    }
  }
  return id => logged.get(id) || lookup(id) || null
}

function withCatalogueEntry<T extends Entry | Target>(entry: T, lookup: RecordLookup): T {
  const resolved = entry?.id ? lookup(entry.id) : null
  return resolved && typeof resolved === 'object' ? { ...resolved, ...entry } : entry
}

function projectWorkouts(workouts: Array<Workout | ActiveWorkout>, lookup: RecordLookup): Workout[] {
  return (workouts || []).map(workout => ({
    ...workout,
    entries: (workout.entries || [])
      .filter(entry => entry && typeof entry === 'object')
      .map(entry => withCatalogueEntry(entry, lookup)),
  }) as Workout)
}

function inWindow<T extends Workout | WeighIn>(workouts: T[], now: number, days: number | null | undefined): T[] {
  if (!days) return [...(workouts || [])]
  const cutoff = now - days * DAY_MS
  return (workouts || []).filter(w => {
    const ts = workoutTimestamp(w)
    return Number.isFinite(ts) && ts > cutoff
  })
}

function resolveBodyweightKg(S: Profile | null | undefined, override: number | string | null | undefined): number | null {
  if (override === undefined || override === null) return currentBodyweightKg(S)
  const n = Number(override)
  return Number.isFinite(n) && n > 0 ? n : null
}

function fatigueReading(S: Profile | null | undefined, now: number, attributed: Workout[], bodyweightKg: number | null, catalogue: Catalogue): { values: Record<string, number>, states: Record<string, string> } {
  const values = fatigueOf(attributed, now, catalogue, { bodyweightKg, unit: S?.unit })
  const states = Object.fromEntries(
    MUSCLES.map(slug => [slug, fatigueStateOf(values[slug])]),
  )
  return { values, states }
}

function workSetsOf(workouts: Workout[]): SetRow[] {
  const out: SetRow[] = []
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

function activeDayOf(active: ActiveWorkout | null | undefined): string | null {
  if (typeof active?.date === 'string') return active.date
  return active && Number.isFinite(active.start) ? isoOf(new Date(active.start)) : null
}

function plannedLoadOf(S: Profile | null | undefined, today: string, muscleLookup: RecordLookup, catalogue: Catalogue): Record<string, number> | null {
  const routineIds = new Set((S?.routines || []).map(r => r?.id))
  if (!Object.values(S?.week || {}).some(id => id && id !== REST && routineIds.has(id))) return null
  const week = weekKey(today)
  const trainedToday = activeDayOf(S?.active) === today || (S?.workouts || []).some(w => w.date === today)
  const planned: Record<string, number> = {}
  const day = parseDay(today)
  if (trainedToday) day.setDate(day.getDate() + 1)
  for (let iso = isoOf(day); weekKey(iso) === week; day.setDate(day.getDate() + 1), iso = isoOf(day)) {
    const routine = routineReading(S, iso).routine
    if (!routine) continue
    const ex = (routine.ex || []).map(c => withCatalogueEntry(c, muscleLookup))
    const load = loadOfRoutine({ ...routine, ex }, catalogue)
    for (const slug in load) planned[slug] = (planned[slug] || 0) + load[slug]
  }
  return planned
}

function weeklyVolumeOf(S: Profile | null | undefined, today: string, muscleLookup: RecordLookup, catalogue: Catalogue) {
  const week = weekKey(today)
  const thisWeek = (S?.workouts || []).filter(w => weekKey(w.date) === week)
  const activeDay = activeDayOf(S?.active)
  const sources = S?.active && activeDay && weekKey(activeDay) === week ? [...thisWeek, S.active] : thisWeek
  const raw = loadOfWorkouts(projectWorkouts(sources, muscleLookup), catalogue)
  const planned = plannedLoadOf(S, today, muscleLookup, catalogue)
  const muscles = Object.fromEntries(MUSCLES.map(slug => {
    const done = round1(raw[slug] || 0)
    const projected = planned ? round1((raw[slug] || 0) + (planned[slug] || 0)) : null
    const { range, edited } = volumeRangeOf(S, slug)
    const plannedSets = projected == null ? 0 : round1(projected - done)
    return [slug, { done, projected, planned: plannedSets, range, verdict: verdictOf(projected ?? done, range, slug), edited }]
  }))
  const scale = Math.max(1, ...Object.values(muscles).map(m => Math.max(m.projected ?? m.done, m.range?.[1] ?? 0)))
  return { week, muscles, scale }
}

export function selectStatsOverview(S: Profile | null | undefined, opts: { now: number, catalogue?: Catalogue, muscleDays?: number, effortDays?: number, bodyweightDays?: number, hardOnly?: boolean, bodyweightKg?: number | null }) {
  const now = requireNow('selectStatsOverview', opts.now)
  const catalogue = opts.catalogue ?? catalogueOfProfile(S)
  const lookup = recordLookupOf(S, catalogue)
  const muscleLookup = muscleLookupOf(S, lookup)
  const muscleDays = opts.muscleDays ?? 30
  const effortDays = opts.effortDays ?? 90
  const hardRequested = !!opts.hardOnly
  const bodyweightKg = resolveBodyweightKg(S, opts.bodyweightKg)
  const workouts = S?.workouts || []
  const attributed = projectWorkouts(workouts, muscleLookup)

  const fatigue = fatigueReading(S, now, attributed, bodyweightKg, catalogue)
  const strengthValues = strengthOf(attributed, now, catalogue, { bodyweightKg, unit: S?.unit })
  const trainedAt = lastTrainedByMuscle(attributed, catalogue)
  const latest: Record<string, number | null> = Object.fromEntries(MUSCLES.map(slug =>
    [slug, Number.isFinite(trainedAt[slug]) ? trainedAt[slug] : null]))
  const trainingWeeks: Record<string, number | null> = Object.fromEntries(MUSCLES.map(slug => {
    const ts = latest[slug]
    return [slug, ts == null ? null : Math.max(0, Math.floor((now - ts) / DAY_MS / 7))]
  }))
  const { worked: strengthOrder } = rankOf(strengthValues)

  const today = isoOf(new Date(now))
  const muscleWin = muscleDays === 7
    ? workouts.filter(w => weekKey(w.date) === weekKey(today))
    : inWindow(workouts, now, muscleDays)
  const windowSets = workSetsOf(muscleWin)
  const rated = windowSets.some(s => rirOf(s) != null)
  const hardActive = hardRequested && windowSets.some(isHardSet)
  const rawLoad = loadOfWorkouts(projectWorkouts(muscleWin, muscleLookup), catalogue, hardActive ? isHardSet : undefined)
  const load: Record<string, number> = Object.fromEntries(MUSCLES.map(slug => [slug, round1(rawLoad[slug] || 0)]))
  const { worked, missed } = rankOf(load)
  const exercisesOf = (slug: string) => {
    const sets: Map<string, number> = new Map()
    for (const workout of projectWorkouts(muscleWin, muscleLookup)) {
      for (const entry of workout.entries) {
        const part = loadOfWorkouts([{ ...workout, entries: [entry] }], catalogue, hardActive ? isHardSet : undefined)[slug]
        if (part) sets.set(entry.id, (sets.get(entry.id) ?? 0) + part)
      }
    }
    return [...sets].map(([id, n]) => ({ id, name: lookup(id)?.name ?? id, sets: round1(n) })).toSorted((a, b) => b.sets - a.sets || a.name.localeCompare(b.name))
  }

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
  const logged = weighIns(S).filter(b => Number.isFinite(Number(b.weight)) && Number(b.weight) > 0 && Number.isFinite(workoutTimestamp(b)))
    .slice().sort((a, b) => workoutTimestamp(a) - workoutTimestamp(b))
  const recentWeight = inWindow(logged, now, 30)
  const lastRecent = recentWeight.at(-1)
  const bodyweight = {
    points: inWindow(logged, now, opts.bodyweightDays ?? 90).map(b => ({ t: workoutTimestamp(b), date: b.date, y: Number(b.weight) })),
    latest: logged.at(-1) || null,
    delta30: recentWeight.length > 1 && lastRecent ? round1(lastRecent.weight - recentWeight[0].weight) : null,
    goal: S?.targetW != null && Number.isFinite(S.targetW) && S.targetW > 0 ? S.targetW : null,
  }

  const index: Array<{ id: string, name: string, current: number, mode: LoggingMode, unit: string }> = []
  for (const [id, pairs] of entriesByExercise(S)) {
    const record = lookup(id)
    if (!record) continue
    const mode = resolveMode(pairs, record, catalogue)
    const current = chartPointsOf(S, pairs, mode).at(-1)?.y ?? 0
    index.push({ id, name: record.name || id, current, mode, unit: unitFor(mode, S) })
  }
  const exerciseIndex = index.toSorted((a, b) => b.current - a.current || a.name.localeCompare(b.name))

  const streak = streakReading(S, now)
  const todayDay = parseDay(today)
  const month = rangeReading(
    S,
    isoOf(new Date(todayDay.getFullYear(), todayDay.getMonth(), 1)),
    isoOf(new Date(todayDay.getFullYear(), todayDay.getMonth() + 1, 0)),
  )

  return {
    now,
    exerciseIndex,
    bodyweightKg,
    bodyweight,
    counts: { total: workouts.length, month: month.trained, streak: { current: streak.current, best: streak.best }, weeks12: streak.weeks.slice(-12).filter(w => w.state === 'counted').length },
    workouts: { recent: [...workouts].reverse().slice(0, 6), forDay: (day: string) => workouts.filter(w => w.date === day) },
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
      exercisesOf,
    },
    fatigue,
    weeklyVolume: weeklyVolumeOf(S, today, muscleLookup, catalogue),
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
    exercisesFor: (slug: string) => strengthExerciseRowsForMuscle(S ? { ...S, workouts: attributed } : null, now, slug),
  }
}

function entriesByExercise(S: Profile | null | undefined): Map<string, Array<{ workout: Workout, entry: Entry }>> {
  const out: Map<string, Array<{ workout: Workout, entry: Entry }>> = new Map()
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

function resolveMode(pairs: Array<{ workout: Workout, entry: Entry }>, catalogueRecord: CustomExercise, catalogue: Catalogue): LoggingMode {
  for (let i = pairs.length - 1; i >= 0; i--) {
    const mode = loggedMode(pairs[i].entry, { metric: true })
    if (mode) return mode
  }
  return plannedMode(catalogueRecord, catalogue)
}

const unitFor = (mode: LoggingMode, S: Profile | null | undefined): string => mode === 'cardio' ? 'km/h' : mode === 'time' ? 's' : profileUnit(S)

function chartPointsOf(S: Profile | null | undefined, pairs: Array<{ workout: Workout, entry: Entry }>, mode: LoggingMode): Array<{ workout: Workout, entries: Entry[], y: number }> {
  const byWorkout: Map<Workout, Entry[]> = new Map()
  for (const { workout, entry } of pairs) {
    if (loggedMode(entry, { metric: true }) !== mode) continue
    byWorkout.set(workout, [...byWorkout.get(workout) || [], entry])
  }
  return [...byWorkout]
    .map(([workout, entries]) => ({ workout, entries, y: round1(Math.max(...entries.map(entry => metric(S, workout, entry)))) }))
    .filter(point => point.y > 0)
}

function recordIndexOf(S: Profile | null | undefined, workout: Workout, exId: string, rows: SetRow[], mode: LoggingMode): number | null {
  if (mode !== 'reps') return null
  const rec = loadRecords(S, workout).find(r => r.id === exId)
  const at = rec?.set ? rows.indexOf(rec.set) : -1
  return at < 0 ? null : at
}

export function selectExerciseStats(S: Profile | null | undefined, exId: string, opts: { now?: number, catalogue?: Catalogue } = {}) {
  const now = requireNow('selectExerciseStats', opts?.now)
  const catalogue = opts?.catalogue ?? catalogueOfProfile(S)
  const catalogueRecord = recordLookupOf(S, catalogue)(exId)
  if (catalogueRecord == null) return null

  const pairs = entriesByExercise(S).get(exId) || []
  const mode = resolveMode(pairs, catalogueRecord, catalogue)
  const unit = unitFor(mode, S)
  const scale = displayScale(S)

  const points = chartPointsOf(S, pairs, mode).map(({ workout, entries, y }) => {
    const logged = entries.flatMap(entry => metricRowsForEntry(entry, mode).map(row => ({ entry, row })))
    return {
      t: workoutTimestamp(workout),
      date: workout?.date,
      y,
      sets: logged.map(({ entry, row }) => readSet(row, entry, workout, profileUnit(S))),
      targets: logged.map(({ entry }) => entry.target || null),
      record: recordIndexOf(S, workout, exId, logged.map(({ row }) => row), mode),
    }
  })
  const peak = points.reduce((m, p) => Math.max(m, p.y), 0)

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
  const effortPoints: Array<{ t: number, date: string, y: number }> = []
  points.forEach((p, i) => {
    const rir = rirs[i]
    if (rir != null) effortPoints.push({ t: p.t, date: p.date, y: toScale(scale, rir) })
  })

  const e1rmPoints = mode === 'reps' ? e1rmSeries(S, exId) : []
  const e1rmBest = mode === 'reps' ? best1RM(S, exId) : null

  return {
    id: exId,
    name: catalogueRecord?.name ?? exId,
    mode,
    unit,
    points: dots,
    recent: points.slice(-5).reverse(),
    best: best(S, exId),
    peak,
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
