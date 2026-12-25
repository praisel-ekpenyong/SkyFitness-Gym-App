import { catalogueOfProfile } from './catalogue.ts'
import { fatigueOf, strengthOf, fatigueStateOf } from './recovery.ts'
import { MUSCLES } from './muscles.ts'
import { loadOfWorkouts, loadOfRoutine, rankOf, lastTrainedByMuscle } from './muscle-load.ts'
import { currentBodyweightKg, weighIns } from './bodyweight.ts'
import { readSet, round1, round2, profileUnit } from './units.ts'
import { best, best1RM, e1rmSeries, loadRecords, metric } from './training-log.ts'
import {
  displayScale, scaleName, toScale, avgRir,
  effortSummary, effortWeeks, effortHistogram, isHardSet, rirOf, hasEffort, effortOf, HARD_RIR,
} from './effort.ts'
import { plannedMode, loggedMode, isPerformed, isWorkSet, metricRowsForEntry } from './set-row.ts'
import { workoutTimestamp, isoOf, weekKey, DAY_MS, parseDay } from './dates.ts'
import { strengthExerciseRowsForMuscle } from './strength-exercises.ts'
import { volumeRangeOf, verdictOf } from './volume-ranges.ts'
import { REST, rangeReading, streakReading, weekReading } from './schedule.ts'
import { withoutMoved } from './week-plan.ts'
import { strengthLevelsOf, strengthLevelOf } from './strength-level.ts'
import { t } from './i18n.ts'
import type { Profile, Routine, Workout, ActiveWorkout, Entry, SetRow, Target, CustomExercise, WeighIn, LoggingMode } from './types.ts'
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

function routinesLeftOf(S: Profile | null | undefined, today: string): Routine[] {
  const trainedToday = activeDayOf(S?.active) === today || (S?.workouts || []).some(w => w.date === today)
  return withoutMoved(weekReading(S, parseDay(today).getTime()).days, today)
    .filter(day => (trainedToday ? day.iso > today : day.iso >= today))
    .flatMap(day => day.routine ?? [])
}

function plannedLoadOf(S: Profile | null | undefined, today: string, muscleLookup: RecordLookup, catalogue: Catalogue): Record<string, number> | null {
  const routineIds = new Set((S?.routines || []).map(r => r?.id))
  if (!Object.values(S?.week || {}).some(id => id && id !== REST && routineIds.has(id))) return null
  const planned: Record<string, number> = {}
  for (const routine of routinesLeftOf(S, today)) {
    const ex = (routine.ex || []).map(c => withCatalogueEntry(c, muscleLookup))
    const load = loadOfRoutine({ ...routine, ex }, catalogue)
    for (const slug in load) planned[slug] = (planned[slug] || 0) + load[slug]
  }
  return planned
}

function workoutsOnDayOf(workouts: Workout[], ts: number | null): Workout[] {
  if (ts == null) return []
  const day = isoOf(new Date(ts))
  return workouts.filter(w => isoOf(new Date(workoutTimestamp(w))) === day)
}

function exerciseSetsOf(workouts: Workout[], slug: string, lookup: RecordLookup, catalogue: Catalogue, counts?: (set: SetRow) => boolean) {
  const sets: Map<string, number> = new Map()
  for (const workout of workouts) {
    for (const entry of workout.entries) {
      const part = loadOfWorkouts([{ ...workout, entries: [entry] }], catalogue, counts)[slug]
      if (part) sets.set(entry.id, (sets.get(entry.id) ?? 0) + part)
    }
  }
  return [...sets].map(([id, n]) => ({ id, name: lookup(id)?.name ?? id, sets: round1(n) })).toSorted((a, b) => b.sets - a.sets || a.name.localeCompare(b.name))
}

function weeklyVolumeOf(S: Profile | null | undefined, today: string, lookup: RecordLookup, muscleLookup: RecordLookup, catalogue: Catalogue) {
  const week = weekKey(today)
  const thisWeek = (S?.workouts || []).filter(w => weekKey(w.date) === week)
  const activeDay = activeDayOf(S?.active)
  const sources = S?.active && activeDay && weekKey(activeDay) === week ? [...thisWeek, S.active] : thisWeek
  const projectedSources = projectWorkouts(sources, muscleLookup)
  const raw = loadOfWorkouts(projectedSources, catalogue)
  const planned = plannedLoadOf(S, today, muscleLookup, catalogue)
  const muscles = Object.fromEntries(MUSCLES.map(slug => {
    const done = round1(raw[slug] || 0)
    const projected = planned ? round1((raw[slug] || 0) + (planned[slug] || 0)) : null
    const { range, edited } = volumeRangeOf(S, slug)
    const plannedSets = projected == null ? 0 : round1(projected - done)
    return [slug, { done, projected, planned: plannedSets, range, verdict: verdictOf(projected ?? done, range, slug), edited }]
  }))
  const scale = Math.max(1, ...Object.values(muscles).map(m => Math.max(m.projected ?? m.done, m.range?.[1] ?? 0)))
  return { week, muscles, scale, exercisesOf: (slug: string) => exerciseSetsOf(projectedSources, slug, lookup, catalogue) }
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
  const exercisesOf = (slug: string) => exerciseSetsOf(projectWorkouts(muscleWin, muscleLookup), slug, lookup, catalogue, hardActive ? isHardSet : undefined)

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

  const streak = streakReading(S, now)
  const todayDay = parseDay(today)
  const month = rangeReading(
    S,
    isoOf(new Date(todayDay.getFullYear(), todayDay.getMonth(), 1)),
    isoOf(new Date(todayDay.getFullYear(), todayDay.getMonth() + 1, 0)),
  )

  return {
    now,
    exerciseIndex: exerciseIndexOf(S, lookup, catalogue),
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
    fatigue: { ...fatigue, exercisesOf: (slug: string) => exerciseSetsOf(workoutsOnDayOf(attributed, latest[slug]), slug, lookup, catalogue) },
    weeklyVolume: weeklyVolumeOf(S, today, lookup, muscleLookup, catalogue),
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

function exerciseIndexOf(S: Profile | null | undefined, lookup: RecordLookup, catalogue: Catalogue) {
  const index: Array<{ lift: { id: string, name: string, current: number, mode: LoggingMode, unit: string }, last: number, place: number }> = []
  for (const [id, pairs] of entriesByExercise(S)) {
    const record = lookup(id)
    if (!record) continue
    const mode = resolveMode(pairs, record, catalogue)
    const { readings, unit } = readingsOf(S, pairs, mode)
    const latestReading = readings.at(-1)
    index.push({
      lift: { id, name: record.name || id, current: readings.findLast(p => p.y > 0)?.y ?? 0, mode, unit },
      last: latestReading ? workoutTimestamp(latestReading.workout) : 0,
      place: latestReading ? latestReading.workout.entries.indexOf(latestReading.entries[0]) : 0,
    })
  }
  return index.toSorted((a, b) => b.last - a.last || Number(a.lift.mode !== 'reps') - Number(b.lift.mode !== 'reps')
    || a.place - b.place || a.lift.name.localeCompare(b.lift.name)).map(({ lift }) => lift)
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

export const mostReps = (entries: Entry[]): number => Math.max(0, ...entries.flatMap(entry => metricRowsForEntry(entry, 'reps').map(row => Number(row.r) || 0)))

function readingsOf(S: Profile | null | undefined, pairs: Array<{ workout: Workout, entry: Entry }>, mode: LoggingMode): { readings: Array<{ workout: Workout, entries: Entry[], y: number }>, unweighted: boolean, unit: string } {
  const byWorkout: Map<Workout, Entry[]> = new Map()
  for (const { workout, entry } of pairs) {
    if (loggedMode(entry, { metric: true }) !== mode) continue
    byWorkout.set(workout, [...byWorkout.get(workout) || [], entry])
  }
  const read = [...byWorkout].map(([workout, entries]) => ({ workout, entries, y: round2(Math.max(...entries.map(entry => metric(S, workout, entry)))) }))
  const unweighted = mode === 'reps' && !read.some(reading => reading.y > 0) && read.some(({ entries }) => mostReps(entries) > 0)
  return {
    readings: (unweighted ? read.map(reading => ({ ...reading, y: mostReps(reading.entries) })) : read)
      .filter(({ y, entries }) => y > 0 || entries.some(entry => metricRowsForEntry(entry, mode).length > 0)),
    unweighted,
    unit: unweighted ? t('reps') : unitFor(mode, S),
  }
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
  const { readings, unweighted, unit } = readingsOf(S, pairs, mode)
  const scale = displayScale(S)

  const history = readings.map(({ workout, entries, y }) => {
    const logged = entries.flatMap(entry => metricRowsForEntry(entry, mode).map(row => ({ entry, row })))
    return {
      t: workoutTimestamp(workout),
      date: workout?.date,
      workout,
      y,
      sets: logged.map(({ entry, row }) => readSet(row, entry, workout, profileUnit(S))),
      targets: logged.map(({ entry }) => entry.target || null),
      record: recordIndexOf(S, workout, exId, logged.map(({ row }) => row), mode),
    }
  })
  const points = history.filter(point => point.y > 0)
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
    if (rir != null) effortPoints.push({ t: p.t, date: p.date, y: round1(toScale(scale, rir)) })
  })

  const e1rmPoints = mode === 'reps' ? e1rmSeries(S, exId) : []
  const e1rmBest = mode === 'reps' ? best1RM(S, exId) : null

  return {
    id: exId,
    name: catalogueRecord?.name ?? exId,
    mode,
    unweighted,
    unit,
    points: dots,
    recent: history.slice(-5).reverse(),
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
