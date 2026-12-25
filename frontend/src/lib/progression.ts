import { catalogueOfProfile } from './catalogue.ts'
import { isBodyweight, repStep } from './set-row.ts'
import {
  plannedMode, loggedMode, makeRow, isWarmupRow, isWorkSet, isPerformed,
  workSets, doneWorkSets,
} from './set-row.ts'
import { round1, profileUnit } from './units.ts'
import { fmtNum, fmtSigned } from './format.ts'
import { t } from './i18n.ts'
import { BODY_PARTS } from './body-parts.ts'
import {
  DEFAULT_SEC_INCREMENT, MIN_TIME_SEC, plannedSetCount, positive, prescribedReps, prescribedSeconds,
  streamOf, workoutSeconds, weakestPerformed,
} from './progression-stream.ts'
import type { Profile, Reason, Workout, Entry, SetRow, Target, Routine, Unit, LoggingMode, ProgressionPolicy, PrescriptionKind, Prescription, PrescriptionRecord, ProspectiveReadingLike as ReadingLike } from './types.ts'
import type { Catalogue } from './catalogue.ts'
import type { Position, Prescribed, WorkoutReading } from './progression-stream.ts'

interface Judgement { prescription: Prescription, step: number, progress: number }

const judgement = (prescription: Prescription, facts: { step?: number, progress?: number } = {}): Judgement => ({ prescription, step: facts.step ?? 0, progress: facts.progress ?? 0 })

export interface ProgressionDescriptor {
  id: string
  date: string | null
  exName: string
  policy: ProgressionPolicy
  kind: PrescriptionKind
  weight: number | undefined
  reps: number | undefined
  sec: number | undefined
  sets: number | undefined
  why: Reason | undefined
  label: string
  text: string
}

function policyAllowed(mode: LoggingMode, policy: ProgressionPolicy): boolean {
  return POLICIES_FOR[mode].includes(policy)
}
const DELOAD_FACTOR = 0.9

export function defaultIncrement(exId: string, unit: Unit | string, catalogue: Catalogue): number {
  const ex = catalogue.get(exId)
  const heavy = ex && BODY_PARTS[ex.bodyPart]?.heavy
  if (unit === 'lb') return heavy ? 10 : 5
  return heavy ? 5 : 2.5
}

export const MAX_BW_SETS = 6
export type RoutinePolicy = Pick<Routine, 'prog'>

export function routineAtStart(workout: { routineId?: string | null, routineProg?: ProgressionPolicy | null }, routines: readonly Routine[] | null | undefined): RoutinePolicy | null {
  if (workout.routineProg !== undefined) return workout.routineProg ? { prog: workout.routineProg } : {}
  return (routines || []).find(r => r.id === workout.routineId) || null
}

export function policyFor(cfg: Partial<Target> | null | undefined, routine: RoutinePolicy | null | undefined, mode: LoggingMode): ProgressionPolicy {
  const pick = (cfg && cfg.prog) || (routine && routine.prog) || 'linear'
  return policyAllowed(mode, pick) ? pick : 'off'
}

const round2 = (v: number): number => Math.round(v * 100) / 100
const snap = (v: number, step: number): number => round1(Math.round(v / step) * step)
function deloadTo(cur: number, step: number): number {
  const next = snap(cur * DELOAD_FACTOR, step)
  return next < cur ? next : snap(cur - step, step)
}

function lowerTo(cur: number, next: number, step: number): number | null {
  const at = Math.max(step, next)
  return at < cur ? at : null
}

function reduceLoad(cur: number, step: number): { tag: 'hold' | 'deload', at: number } {
  const at = lowerTo(cur, deloadTo(cur, step), step)
  return at == null ? { tag: 'hold', at: cur } : { tag: 'deload', at }
}

function deloadIfStalled(cur: number, step: number, noProgress: number, deloadAt: number): { tag: 'hold' | 'deload', at: number } | null {
  if (noProgress < deloadAt) return null
  return reduceLoad(cur, step)
}

const loadOf = (reading: WorkoutReading, fallback: number | undefined): number =>
  reading.weight ?? reading.prescribed?.weight ?? reading.target?.weight ?? fallback ?? 0

function afterLastDeload(readings: WorkoutReading[]): number {
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i].nextKind === 'deload') return i + 1
  }
  return 0
}

function runStart(readings: WorkoutReading[], valueOf: (s: WorkoutReading) => number): number {
  const value = valueOf(readings[readings.length - 1])
  let start = readings.length - 1
  while (start > 0 && valueOf(readings[start - 1]) === value) start--
  return start
}

function linearRun(readings: WorkoutReading[], last: WorkoutReading, cfg: Partial<Target>): WorkoutReading[] {
  if (!last.hasRecord) return readings.slice(afterLastDeload(readings))
  const start = runStart(readings, s => loadOf(s, cfg.weight))
  return readings.slice(start > 0 ? start + 1 : start)
}

function noProgressSince(readings: WorkoutReading[], start: number, progressed: (s: WorkoutReading, prev: WorkoutReading) => boolean): number {
  let n = 0
  for (let i = readings.length - 1; i > start; i--) {
    const s = readings[i]
    const prev = readings[i - 1]
    if (progressed(s, prev)) break
    n++
  }
  return n
}

const aimUp = (range: { top: number, bottom: number, step: number }, low: number): number => Math.min(range.top, Math.max(range.bottom, (low || 0) + range.step))

function doubleNoProgress(readings: WorkoutReading[], start: number, range: { top: number, bottom: number, step: number }): number {
  return noProgressSince(readings, start, (s, prev) => {
    const aim = aimUp(range, prev.weakest)
    return s.hit || (s.allPlannedLogged && s.weakest >= aim)
  })
}

function timeAim(reading: WorkoutReading, cfg: Partial<Target>, inc: number): number {
  const working = workoutSeconds(reading, cfg)
  const weak = weakestPerformed(reading)
  return weak > 0 ? Math.min(working, weak + inc) : working
}

function timeHit(reading: WorkoutReading, cfg: Partial<Target>): boolean {
  const working = workoutSeconds(reading, cfg)
  const held = reading.held || []
  return reading.top > 0 && !!reading.allPlannedLogged && held.every(h => h >= working)
}

function timeNoProgress(readings: WorkoutReading[], start: number, cfg: Partial<Target>, inc: number): number {
  return noProgressSince(readings, start, (s, prev) => {
    const aim = timeAim(prev, cfg, inc)
    return s.allPlannedLogged && s.weakest >= aim
  })
}
function stallCount(readings: WorkoutReading[]): number {
  let n = 0
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i].hit) break
    n++
  }
  return n
}

function workingLoad(last: WorkoutReading, cfg: Partial<Target>): number {
  return last.weight ?? last.prescribed?.weight ?? cfg.weight ?? 0
}

export const defaultBottomReps = (top: number): number => top - 2

function timePrescription({ policy, cfg, inc, readings, last, deloadAt }: { policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number }): Judgement {
  if (timeHit(last, cfg)) {
    const base = Math.max(workoutSeconds(last, cfg), weakestPerformed(last))
    const sec = round1(base + inc)
    return judgement({ policy, kind: 'up', sec, why: ['Add {0}s. You held every set for the full time.', inc] }, { step: round1(sec - base) })
  }
  const prev = readings[readings.length - 2]
  const progressTo = (sec: number) => (prev ? Math.max(0, sec - timeAim(prev, cfg, inc)) : 0)
  const start = runStart(readings, s => workoutSeconds(s, cfg))
  const noProgress = timeNoProgress(readings, start, cfg, inc)
  const weak = weakestPerformed(last)
  const base = weak > 0 ? weak : workoutSeconds(last, cfg)
  const stalled = deloadIfStalled(base, 5, noProgress, deloadAt)
  if (stalled?.tag === 'hold') {
    const sec = Math.max(MIN_TIME_SEC, base)
    return judgement({ policy, kind: 'hold', sec, why: ['Aim for {0}s. That is already the shortest hold.', sec] }, { progress: progressTo(sec) })
  }
  if (stalled?.tag === 'deload') {
    return judgement({ policy, kind: 'deload', sec: stalled.at, why: ['Drop to {1}s. No progress in {0} workouts, so build back up.', noProgress, stalled.at] })
  }
  const aim = timeAim(last, cfg, inc)
  return judgement({ policy, kind: 'hold', sec: aim, why: ['Aim for {0}s. Last time came up short.', aim] }, { progress: progressTo(aim) })
}

function loadlessSets(last: WorkoutReading, cfg: Partial<Target>): { workingSets: number, carrySets: { sets?: number } } {
  const recordSets = positive(last.prescribed?.sets)
  const baseSets = cfg.sets == null ? null : Math.max(1, cfg.sets)
  const workingSets = Math.max(1, recordSets ?? baseSets ?? last.count ?? 1)
  const carrySets = recordSets != null ? { sets: workingSets } : {}
  return { workingSets, carrySets }
}

function loadlessPrescription({ policy, cfg, last }: { policy: ProgressionPolicy, cfg: Partial<Target>, last: WorkoutReading }): Judgement {
  const prescribed = prescribedReps(last, cfg)
  const { workingSets, carrySets } = loadlessSets(last, cfg)
  const hit = prescribed > 0 && last.allPlannedLogged && last.weakest >= prescribed
  if (!hit) return judgement({ policy, kind: 'hold', weight: 0, reps: Math.max(1, prescribed), ...carrySets, why: ['Same target again. Go for every rep in every set.'] })
  const goal = Math.max(prescribed, last.weakest || 0)
  const top = positive(cfg.repsMax) ?? 0
  if (top > 0 && goal >= top) {
    const sets = workingSets + 1
    const planReps = cfg.reps === 0 ? 1 : (cfg.reps || top)
    const bottom = Math.max(1, Math.min(planReps, top))
    if (sets <= MAX_BW_SETS) return judgement({ policy, kind: 'up', weight: 0, reps: bottom, sets, why: ['Add a set, back to {1} reps. You got {0} in every set.', goal, bottom] })
    return judgement({ policy, kind: 'hold', weight: 0, reps: goal, ...carrySets, why: ['Add weight or try a harder variation. You got {0} sets of {1}.', workingSets, goal] })
  }
  const next = goal + repStep(cfg)
  return judgement({ policy, kind: 'up', weight: 0, reps: next, ...carrySets, why: ['Go for {0} reps. You got every rep last time.', next] })
}

const belowRange = (reading: WorkoutReading, bottom: number): boolean => !!reading.firstPerformed && (reading.reps?.[0] || 0) < bottom

function bouncedBack(readings: WorkoutReading[], start: number, load: (s: WorkoutReading) => number, bottom: number): boolean {
  if (start < 2) return false
  const w = load(readings[start])
  if (!belowRange(readings[start - 1], bottom)) return false
  const above = runStart(readings.slice(0, start), load)
  if (above < 1 || !(load(readings[above]) > w)) return false
  const before = readings[above - 1]
  return load(before) === w && !!before.hit
}

function doubleReduced({ policy, drop, noProgress, w, inc, unit, bottom, top, last }: { policy: ProgressionPolicy, drop: boolean, noProgress: number, w: number, inc: number, unit: Unit, bottom: number, top: number, last: WorkoutReading }): Judgement {
  const next = drop ? round1(w - inc) : deloadTo(w, inc)
  const at = lowerTo(w, next, inc)
  const first = last.reps?.[0] || 0
  if (at == null) {
    const why: Reason = drop
      ? ['Stay at {3} {4}, the lightest weight. Your first set stopped at {0}, below the {1}–{2} range.', first, bottom, top, w, unit]
      : ['Stay at {1} {2}, the lightest weight, and add reps. No progress in {0} workouts.', noProgress, w, unit]
    return judgement({ policy, kind: 'hold', weight: w, reps: bottom, why })
  }
  if (!drop) {
    return judgement({ policy, kind: 'deload', weight: at, reps: bottom, why: ['Drop to {1} {2}, back to {3} reps. No progress in {0} workouts.', noProgress, at, unit, bottom] })
  }
  const by = at > next ? round2(w - at) : inc
  return judgement({ policy, kind: 'down', weight: at, reps: bottom, by, why: ['Drop {3} {4}, back to {1} reps. Your first set stopped at {0}, below the {1}–{2} range.', first, bottom, top, by, unit] })
}

function doublePrescription({ policy, cfg, inc, unit, readings, last, deloadAt, w }: { policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, unit: Unit, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }): Judgement {
  const top = Math.max(1, positive(cfg.reps) ?? (last.top || 10))
  const cfgMin = positive(cfg.repsMin)
  const bottom = cfgMin != null ? Math.min(cfgMin, top) : Math.max(1, defaultBottomReps(top))
  const step = repStep(cfg)
  const range = { top, bottom, step }
  const load = (s: WorkoutReading) => loadOf(s, cfg.weight)
  const start = runStart(readings, load)
  if (last.hit) {
    if (bouncedBack(readings, start, load, bottom) && readings.slice(start).filter(s => s.hit).length < 2) {
      return judgement({ policy, kind: 'hold', weight: w, reps: top, why: ['Stay at {2} {1} once more before adding {0} {1}. The last jump was too big.', inc, unit, w] })
    }
    const nextW = round1(w + inc)
    return judgement({ policy, kind: 'up', weight: nextW, reps: bottom, why: ['Add {0} {1}, back to {2} reps. You hit the top of your range.', inc, unit, bottom] }, { step: round1(nextW - w) })
  }

  const drop = belowRange(last, bottom)
  const noProgress = doubleNoProgress(readings, start, range)
  if (!drop && noProgress < deloadAt) {
    const aim = aimUp(range, last.weakest)
    const prev = readings[readings.length - 2]
    const progress = prev && load(prev) === load(last) ? Math.max(0, aim - aimUp(range, prev.weakest)) : 0
    return judgement({ policy, kind: 'hold', weight: w, reps: aim, why: ['Aim for {0} reps at the same weight.', aim] }, { progress })
  }

  return doubleReduced({ policy, drop, noProgress, w, inc, unit, bottom, top, last })
}

function linearPrescription({ policy, inc, unit, cfg, readings, last, deloadAt, w }: { policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }): Judgement {
  const stalls = stallCount(linearRun(readings, last, cfg))
  if (last.hit) {
    const weight = round1(w + inc)
    return judgement({ policy, kind: 'up', weight, why: ['Add {0} {1}. You got every rep last time.', inc, unit] }, { step: round1(weight - w) })
  }
  if (stalls >= deloadAt) {
    const stalled = reduceLoad(w, inc)
    if (stalled.tag === 'hold') {
      return judgement({ policy, kind: 'hold', weight: w, why: ['Stay at {0} {1}. That is already the lightest weight.', w, unit] })
    }
    return judgement({ policy, kind: 'deload', weight: stalled.at, why: ['Drop to {1} {2}. {0} tough workouts in a row, so build back up.', stalls, stalled.at, unit] })
  }
  const lastChance = deloadAt - stalls === 1 && reduceLoad(w, inc).tag === 'deload'
  return judgement({ policy, kind: 'hold', weight: w, why: [lastChance
    ? 'Stay at {0} {1}. Miss once more and the weight drops.'
    : 'Stay at {0} {1}. Go for every rep this time.', w, unit] })
}

function greyskullPrescription({ policy, inc, unit, readings, last, w }: { policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }): Judgement {
  const stalls = stallCount(readings)
  if (last.hit) {
    const dbl = (last.amrap ?? 0) >= last.top * 2
    const step = dbl ? inc * 2 : inc
    const weight = round1(w + step)
    return judgement({
      policy, kind: 'up', weight,
      why: dbl
        ? ['Add {1} {2}. You got {0} reps in the last set, at least twice the target.', last.amrap ?? 0, step, unit]
        : ['Add {0} {1}. You got every rep last time.', step, unit]
    }, { step: round1(weight - w) })
  }
  const stalled = reduceLoad(w, inc)
  if (stalled.tag === 'hold') {
    return judgement({ policy, kind: 'hold', weight: w, why: ['Stay at {0} {1}. That is already the lightest weight.', w, unit] })
  }
  return judgement({ policy, kind: 'deload', weight: stalled.at, why: stalls > 1
    ? ['Drop to {1} {2}. {0} tough workouts in a row, so build back up.', stalls, stalled.at, unit]
    : ['Drop to {0} {1}. Last time came up short, so build back up.', stalled.at, unit] })
}

function firstTimeReason(mode: LoggingMode, bodyweight: boolean): string {
  if (mode === 'time') return 'Start with a hold you can control. Next time builds on it.'
  if (bodyweight) return 'Start with reps you can control. Next time builds on them.'
  return 'Pick a weight you can control. Next time builds on it.'
}

export function judgeNextPrescription(S: Partial<Profile>, cfg: Target, routine?: RoutinePolicy | null | undefined, at?: Position): Judgement {
  const catalogue = catalogueOfProfile(S)
  const mode = plannedMode(cfg, catalogue)
  const policy = policyFor(cfg, routine, mode)
  if (policy === 'off') return POLICIES[policy].judge()
  const spec = POLICIES[policy]
  const unit = profileUnit(S)
  const inc = positive(cfg.inc) ?? (mode === 'time' ? DEFAULT_SEC_INCREMENT : defaultIncrement(cfg.id ?? '', unit, catalogue))

  const readings = cfg.id
    ? streamOf(S, { target: cfg, at }).workouts.map(workout => workout.reading)
    : []
  const last = readings[readings.length - 1]
  if (!last) {
    const everLogged = (S.workouts || []).some(w => (w.entries || []).some(e => e.id === cfg.id && workSets(e).length))
    const why = everLogged ? 'New target. Next time builds on what you do today.' : firstTimeReason(mode, !(Number(cfg.weight) > 0) && isBodyweight(cfg, catalogue))
    return judgement({ policy, kind: 'first', why: [why] })
  }

  const deloadAt = spec.deloadAfter ?? 3
  const w = workingLoad(last, cfg)
  if (mode !== 'time' && w <= 0) return loadlessPrescription({ policy, cfg, last })
  return spec.judge({ policy, inc, unit, cfg, readings, last, deloadAt, w })
}

export function nextPrescription(S: Partial<Profile>, cfg: Target, routine?: RoutinePolicy | null | undefined, at?: Position): Prescription {
  return judgeNextPrescription(S, cfg, routine, at).prescription
}

export function applyPrescription(sets: SetRow[], p: Prescription | PrescriptionRecord | null | undefined): SetRow[] {
  if (!p || p.kind === 'off' || p.kind === 'first') return sets
  const out = sets.map(s => {
    if (isPerformed(s) || !isWorkSet(s)) return s
    const o = { ...s }
    if (p.weight != null) o.weight = p.weight
    if (p.reps != null) o.r = p.reps
    if (p.sec != null) o.sec = p.sec
    return o
  })
  const workRows = out.filter(isWorkSet)
  const seed = workRows[workRows.length - 1]
  if (!seed) return out
  const seedMode = loggedMode(seed)
  while (out.filter(isWorkSet).length < (p.sets ?? 0)) out.push(makeRow(seedMode, {}, { prev: seed }))
  return out
}

type PolicyReading = Judgement & { unit: Unit, judged: WorkoutReading, routineId?: string | null }

function unlockedCue(verdict: PolicyReading, plannedCount: number, extra: { reps: number, targetReps: number }) {
  const p = verdict.prescription
  if (p.kind !== 'up') return null
  if ((p.weight ?? 0) > 0) {
    return {
      kind: 'unlocked',
      label: t('All sets done. {0} {1} next time.', fmtNum(Number(p.weight)), verdict.unit),
      inc: verdict.step,
      unit: verdict.unit,
      ...extra
    }
  }
  return {
    kind: 'unlocked',
    label: (p.sets ?? 0) > plannedCount ? t('All sets done. One more set next time.') : t('All sets done. {0} reps next time.', p.reps),
    ...extra
  }
}

interface MilestoneContext {
  setRow: SetRow
  workIdx: number
  plannedCount: number
  targetReps: number
  prescribed: Prescribed
  verdict: PolicyReading
}

interface SummaryContext {
  p: Prescription
  oldSec: number
  unit: Unit
  oldWeight: number
  isLoadless: boolean
  plannedCount: number
}

interface JudgeContext {
  policy: ProgressionPolicy
  inc: number
  unit: Unit
  cfg: Partial<Target>
  readings: WorkoutReading[]
  last: WorkoutReading
  deloadAt: number
  w: number
}

interface PolicySpec {
  modes: readonly LoggingMode[]
  deloadAfter?: number
  hasRepRange?: boolean
  judge: (ctx: JudgeContext) => Judgement
  milestone: (ctx: MilestoneContext) => ReturnType<typeof evaluateSetMilestone>
  summaryText: (ctx: SummaryContext) => string
}

function repCount({ setRow, targetReps }: MilestoneContext) {
  return targetReps > 0 ? Number(setRow.r) || 0 : null
}

function repHitCue(reps: number, targetReps: number, label: string = t('{0}/{1} reps', reps, targetReps)) {
  return { kind: 'hit', label, reps, targetReps }
}

function linearMilestone(ctx: MilestoneContext) {
  const reps = repCount(ctx)
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (reps === null || reps < targetReps) return null
  if (workIdx === plannedCount - 1) {
    const unlocked = unlockedCue(verdict, plannedCount, { reps, targetReps })
    if (unlocked) return unlocked
  }
  return repHitCue(reps, targetReps)
}

function timeMilestone({ setRow, workIdx, plannedCount, prescribed, verdict }: MilestoneContext) {
  const targetSec = prescribedSeconds(prescribed) || 0
  if (targetSec <= 0) return null
  const sec = Number(setRow.sec) || 0
  if (workIdx === plannedCount - 1) {
    const { prescription: p, progress } = verdict
    if (p.kind === 'up') {
      return {
        kind: 'unlocked',
        label: t('All sets done. {0}s next time.', p.sec),
        sec,
        targetSec
      }
    }
    if (progress > 0) {
      return {
        kind: 'progress',
        label: t('Aim for {0}s next time.', p.sec),
        step: progress,
        sec,
        targetSec
      }
    }
  }
  if (sec < targetSec) return null
  return {
    kind: 'hit',
    label: t('{0}s hold', sec),
    sec,
    targetSec
  }
}

function doubleMilestone(ctx: MilestoneContext) {
  const reps = repCount(ctx)
  if (reps === null) return null
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (workIdx < plannedCount - 1 && reps >= targetReps) {
    return repHitCue(reps, targetReps, t('{0}/{1} reps · On track', reps, targetReps))
  }
  if (workIdx === plannedCount - 1) {
    const unlocked = unlockedCue(verdict, plannedCount, { reps, targetReps })
    if (unlocked) return unlocked
    if (verdict.progress > 0) {
      return {
        kind: 'progress',
        label: t('Aim for {0} reps next time.', verdict.prescription.reps),
        step: verdict.progress,
        reps,
        targetReps
      }
    }
  }
  return reps >= targetReps ? repHitCue(reps, targetReps) : null
}

function greyskullMilestone(ctx: MilestoneContext) {
  const reps = repCount(ctx)
  if (reps === null) return null
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (workIdx === plannedCount - 1) {
    const p = verdict.prescription
    if (p.kind === 'up' && reps >= targetReps) {
      const bonus = reps - targetReps
      if (Number(p.weight) > 0 && bonus > 0) {
        return {
          kind: 'bonus',
          label: t('{0} over target. {1} {2} next time.', bonus, fmtNum(Number(p.weight)), verdict.unit),
          reps,
          targetReps,
          bonusReps: bonus,
          inc: verdict.step,
          unit: verdict.unit
        }
      }
      return unlockedCue(verdict, plannedCount, { reps, targetReps })
    }
    if (reps >= targetReps && verdict.judged.hit) return repHitCue(reps, targetReps)
    return null
  }
  return reps >= targetReps ? repHitCue(reps, targetReps) : null
}

function repUpSummaryText({ p, plannedCount, unit, oldWeight, isLoadless }: SummaryContext): string {
  if (!isLoadless) {
    const weight = Number(p.weight)
    const delta = Math.round((weight - oldWeight) * 10) / 10
    return `${fmtNum(oldWeight)} ${unit} → ${fmtNum(weight)} ${unit} (${fmtSigned(delta)} ${unit})`
  }
  if (p.sets != null && p.sets > plannedCount) return t('{0} sets ({1} set)', p.sets, fmtSigned(p.sets - plannedCount))
  return t('Aim for {0} reps', p.reps)
}

function repSummaryText(ctx: SummaryContext): string {
  const { p, unit } = ctx
  if (p.kind === 'up') return repUpSummaryText(ctx)
  if (p.kind === 'deload') return t('Drop to {0} {1}', fmtNum(Number(p.weight)), unit)
  if (p.reps != null) return t('Stay at {0} reps', p.reps)
  return t('Stay at {0} {1}', fmtNum(Number(p.weight)), unit)
}

function doubleSummaryText(ctx: SummaryContext): string {
  const { p, unit, isLoadless } = ctx
  if (p.kind === 'deload') return t('Drop to {0} {1}, back to {2} reps', fmtNum(Number(p.weight)), unit, p.reps)
  if (p.kind === 'down') return t('Drop {0} {1}, back to {2} reps', p.by, unit, p.reps)
  if (p.kind !== 'hold') return repUpSummaryText(ctx)
  return isLoadless ? t('Aim for {0} reps', p.reps) : t('Aim for {0} reps at {1} {2}', p.reps, fmtNum(Number(p.weight)), unit)
}

function timeSummaryText({ p, oldSec }: SummaryContext): string {
  if (p.kind === 'up') {
    const deltaSec = Number(p.sec) - oldSec
    const deltaStr = deltaSec > 0 ? ` (${fmtSigned(deltaSec)}s)` : ''
    return `${oldSec}s → ${p.sec}s${deltaStr}`
  }
  if (p.kind === 'deload') return t('Drop to {0}s', p.sec)
  return t('Stay at {0}s', p.sec)
}

const POLICIES: { off: PolicySpec & { judge: () => Judgement }, linear: PolicySpec, greyskull: PolicySpec, double: PolicySpec, time: PolicySpec } = {
  off: {
    modes: ['reps', 'time', 'cardio'],
    judge: () => judgement({ policy: 'off', kind: 'off' }),
    milestone: () => null,
    summaryText: () => t('Targets stay where you set them'),
  },
  linear: {
    modes: ['reps'],
    deloadAfter: 3,
    judge: linearPrescription,
    milestone: linearMilestone,
    summaryText: repSummaryText,
  },
  greyskull: {
    modes: ['reps'],
    deloadAfter: 1,
    judge: greyskullPrescription,
    milestone: greyskullMilestone,
    summaryText: repSummaryText,
  },
  double: {
    modes: ['reps'],
    deloadAfter: 4,
    hasRepRange: true,
    judge: doublePrescription,
    milestone: doubleMilestone,
    summaryText: doubleSummaryText,
  },
  time: {
    modes: ['time'],
    deloadAfter: 3,
    judge: timePrescription,
    milestone: timeMilestone,
    summaryText: timeSummaryText,
  },
}

const MODES = ['reps', 'time', 'cardio'] as const

export const POLICIES_FOR: Record<LoggingMode, ProgressionPolicy[]> = Object.fromEntries(MODES.map(mode => [
    mode,
    (Object.keys(POLICIES) as ProgressionPolicy[]).filter(name => POLICIES[name].modes.includes(mode))
  ])) as Record<LoggingMode, ProgressionPolicy[]>

export const DELOAD_AFTER: Partial<Record<ProgressionPolicy, number>> = Object.fromEntries(
  (Object.entries(POLICIES) as Array<[ProgressionPolicy, PolicySpec]>)
    .filter(([, spec]) => spec.deloadAfter != null)
    .map(([name, spec]) => [name, spec.deloadAfter])
)

export function policyHasRepRange(policy: ProgressionPolicy): boolean {
  return Boolean(POLICIES[policy]?.hasRepRange)
}

export function evaluateSetMilestone(entry: Entry, setIdx: number, context: { state?: Profile | null, reading?: PolicyReading | null } = {}): { kind: string, label: string, reps?: number, targetReps?: number, sec?: number, targetSec?: number, step?: number, bonusReps?: number, inc?: number, unit?: Unit } | null {
  if (!Array.isArray(entry?.sets)) return null
  const setRow = entry.sets[setIdx]
  if (!isPerformed(setRow) || isWarmupRow(setRow)) return null

  const verdict = context.reading
  if (!verdict) throw new TypeError('evaluateSetMilestone requires a Prospective Prescription reading')
  const spec = POLICIES[verdict.prescription.policy]

  const target = entry.target || {}
  const workRows = entry.sets.filter(isWorkSet)
  const prescribed = { prescribed: verdict.judged.prescribed, target }
  const plannedCount = plannedSetCount(prescribed, target, workRows.length)
  const workIdx = workRows.indexOf(setRow)
  const targetReps = prescribedReps(prescribed, target)

  return spec.milestone({ setRow, workIdx, plannedCount, targetReps, prescribed, verdict })
}

type ProspectiveReadingLike = ReadingLike & { judged: WorkoutReading }

function evaluateWorkoutProgression(entry: Entry, state: Partial<Profile> | null | undefined, reading: ProspectiveReadingLike): ProgressionDescriptor {
  if (!reading) throw new TypeError('evaluateWorkoutProgression requires a Prospective Prescription reading')

  const { prescription: p, unit, judged } = reading
  const policy = p.policy
  const oldWeight = judged.weight ?? 0
  const plannedCount = plannedSetCount(
    judged,
    entry.target || {},
    reading.cfg.sets == null ? judged.count ?? workSets(entry).length : Math.max(1, reading.cfg.sets),
  )
  const oldSec = prescribedSeconds({ prescribed: judged.prescribed, target: entry.target }) ?? 0
  const text = POLICIES[policy].summaryText({ p, oldSec, unit, oldWeight, isLoadless: p.weight === 0, plannedCount })

  return {
    id: entry.id,
    date: reading.date ?? null,
    exName: catalogueOfProfile(state).name({ id: entry.id }),
    policy,
    kind: p.kind,
    weight: p.weight,
    reps: p.reps,
    sec: p.sec,
    sets: p.sets,
    why: p.why,
    label: text,
    text,
  }
}

export function workoutProgressionItems(workout: Workout | null | undefined, state: Partial<Profile> | null | undefined, items: readonly ProspectiveReadingLike[]): Array<ProgressionDescriptor & { entryIdx: number }> {
  if (!workout?.entries) return []
  if (!items) throw new TypeError('workoutProgressionItems requires a Prospective Prescription reading')

  const summary: Array<ProgressionDescriptor & { entryIdx: number }> = []
  workout.entries.forEach((entry, i) => {
    if (doneWorkSets(entry).length <= 0) return
    summary.push({ ...evaluateWorkoutProgression(entry, state, items[i]), entryIdx: i })
  })
  return summary
}
