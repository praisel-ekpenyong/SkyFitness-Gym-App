import { catalogueOfProfile } from './catalogue.js'
import { repStep, isBodyweight } from './set-row.js'
import {
  plannedMode, loggedMode, makeRow, isWarmupRow, isWorkSet, isPerformed,
  workSets, doneWorkSets,
} from './set-row.js'
import { round1, profileUnit } from './units.js'
import { fmtNum, fmtSigned } from './format.js'
import { t } from './i18n.js'
import { BODY_PARTS } from './body-parts.js'
import {
  MIN_TIME_SEC, plannedSetCount, prescribedOf, prescribedReps, prescribedSeconds,
  streamOf, workoutSeconds, weakestPerformed,
} from './progression-stream.js'

/** @typedef {import('./types.js').Profile} Profile */
/** @typedef {import('./types.js').Workout} Workout */
/** @typedef {import('./types.js').ActiveWorkout} ActiveWorkout */
/** @typedef {import('./types.js').Entry} Entry */
/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./types.js').Routine} Routine */
/** @typedef {import('./types.js').Unit} Unit */
/** @typedef {import('./types.js').LoggingMode} LoggingMode */
/** @typedef {import('./types.js').ProgressionPolicy} ProgressionPolicy */
/** @typedef {import('./types.js').PrescriptionKind} PrescriptionKind */
/** @typedef {import('./types.js').Prescription} Prescription */
/** @typedef {import('./types.js').PrescriptionRecord} PrescriptionRecord */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */
/** @typedef {import('./progression-stream.js').Position} Position */
/** @typedef {import('./progression-stream.js').WorkoutReading} WorkoutReading */

/**
 * A policy's judgement: the Prescription and the facts it was decided on, which the Milestone cue
 * reads (ADR 0018, 0037).
 * `step` is the load or hold added by an advance, as delivered (ADR 0011); `progress` is the
 * Rep progress or hold-aim progress a hold at the same working value records.
 * @typedef {{ prescription: Prescription, step: number, progress: number }} Judgement
 */

/**
 * @param {Prescription} prescription
 * @param {{ step?: number, progress?: number }} [facts]
 * @returns {Judgement}
 */
const judgement = (prescription, facts = {}) => ({ prescription, step: facts.step ?? 0, progress: facts.progress ?? 0 })

/**
 * @typedef {{
 *   id: string,
 *   date: string | null,
 *   exName: string,
 *   policy: ProgressionPolicy,
 *   kind: PrescriptionKind,
 *   weight: number | undefined,
 *   reps: number | undefined,
 *   sec: number | undefined,
 *   sets: number | undefined,
 *   why: Array<string | number> | undefined,
 *   label: string,
 *   text: string,
 * }} ProgressionDescriptor
 */

/** @param {LoggingMode} mode @param {ProgressionPolicy} policy @returns {boolean} */
function policyAllowed(mode, policy) {
  return POLICIES_FOR[mode]?.includes(policy) ?? false
}
const DELOAD_FACTOR = 0.9

/**
 * @param {string} exId
 * @param {Unit | string} unit
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @returns {number}
 */
export function defaultIncrement(exId, unit, catalogue) {
  const ex = catalogue.get(exId)
  const heavy = ex && BODY_PARTS[ex.bodyPart]?.heavy
  if (unit === 'lb') return heavy ? 10 : 5
  return heavy ? 5 : 2.5
}
const DEFAULT_SEC_INCREMENT = 5

/** @param {number} v @returns {number} */
const clampTimeSec = v => (v > 0 ? v : MIN_TIME_SEC)

export const MAX_BW_SETS = 6
/**
 * @param {Partial<Target> | null | undefined} cfg
 * @param {Routine | null | undefined} routine
 * @param {LoggingMode} mode
 * @returns {ProgressionPolicy}
 */
export function policyFor(cfg, routine, mode) {
  const pick = (cfg && cfg.prog) || (routine && routine.prog) || (mode === 'reps' ? 'linear' : 'off')
  return policyAllowed(mode, pick) ? pick : 'off'
}

/** @param {number} v @returns {number} */
const round2 = v => Math.round(v * 100) / 100
/** @param {number} v @param {number} step @returns {number} */
function snap(v, step) {
  if (!(step > 0)) return round1(v)
  return round1(Math.round(v / step) * step)
}
/** @param {number} cur @param {number} step @returns {number} */
function deloadTo(cur, step) {
  const next = snap(cur * DELOAD_FACTOR, step)
  return next < cur ? next : snap(cur - step, step)
}

/**
 * The Stall Deload and the Drop share this floor (ADR 0033): null when the load cannot go lower.
 * @param {number} cur
 * @param {number} next
 * @param {number} step
 * @returns {number | null}
 */
function lowerTo(cur, next, step) {
  const at = Math.max(step, next)
  return at < cur ? at : null
}

/**
 * @param {number} cur
 * @param {number} step
 * @returns {{ tag: 'hold' | 'deload', at: number }}
 */
function reduceLoad(cur, step) {
  const at = lowerTo(cur, deloadTo(cur, step), step)
  return at == null ? { tag: 'hold', at: cur } : { tag: 'deload', at }
}

/**
 * @param {number} cur
 * @param {number} step
 * @param {number} noProgress
 * @param {number} deloadAt
 * @returns {{ tag: 'hold' | 'deload', at: number } | null}
 */
function deloadIfStalled(cur, step, noProgress, deloadAt) {
  if (noProgress < deloadAt) return null
  return reduceLoad(cur, step)
}

/** @param {unknown} v @returns {number | null} */
const positive = v => (typeof v === 'number' && Number.isFinite(v) && v > 0 ? v : null)

/** @param {WorkoutReading} reading @param {number | undefined} fallback @returns {number} */
const loadOf = (reading, fallback) => {
  const w = reading.weight ?? reading.prescriptionRecord?.weight ?? reading.target?.weight
  return typeof w === 'number' && Number.isFinite(w) ? w : (typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : 0)
}

/** @param {WorkoutReading[]} readings @returns {number} */
function afterLastDeload(readings) {
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i].prescriptionRecord?.kind === 'deload') return i + 1
  }
  return 0
}

/**
 * @param {WorkoutReading[]} readings
 * @param {(s: WorkoutReading) => number} valueOf
 * @returns {number}
 */
function runStart(readings, valueOf) {
  if (!readings.length) return 0
  const value = valueOf(readings[readings.length - 1])
  let start = readings.length - 1
  while (start > 0 && valueOf(readings[start - 1]) === value) start--
  return start
}

/**
 * @param {WorkoutReading[]} readings
 * @param {WorkoutReading} last
 * @param {Partial<Target>} cfg
 * @returns {WorkoutReading[]}
 */
function linearRun(readings, last, cfg) {
  if (!last.prescriptionRecord) return readings.slice(afterLastDeload(readings))
  const start = runStart(readings, s => loadOf(s, cfg.weight))
  return readings.slice(start > 0 ? start + 1 : start)
}

/**
 * @param {WorkoutReading[]} readings
 * @param {number} start
 * @param {(s: WorkoutReading, prev: WorkoutReading) => boolean} progressed
 * @returns {number}
 */
function noProgressSince(readings, start, progressed) {
  let n = 0
  for (let i = readings.length - 1; i > start; i--) {
    const s = readings[i]
    const prev = readings[i - 1]
    if (progressed(s, prev)) break
    n++
  }
  return n
}

/** @param {{ top: number, bottom: number, step: number }} range @param {number} low @returns {number} */
const aimUp = (range, low) => Math.min(range.top, Math.max(range.bottom, (low || 0) + range.step))

/**
 * @param {WorkoutReading[]} readings
 * @param {number} start
 * @param {{ top: number, bottom: number, step: number }} range
 * @returns {number}
 */
function doubleNoProgress(readings, start, range) {
  return noProgressSince(readings, start, (s, prev) => {
    const aim = aimUp(range, prev.weakest)
    return s.hit || (s.allPlannedLogged && s.weakest >= aim)
  })
}

/** @param {WorkoutReading} reading @param {Partial<Target>} cfg @param {number} inc @returns {number} */
function timeAim(reading, cfg, inc) {
  const working = workoutSeconds(reading, cfg)
  const weak = weakestPerformed(reading)
  return clampTimeSec(weak > 0 ? Math.min(working, weak + inc) : working)
}

/** @param {WorkoutReading} reading @param {Partial<Target>} cfg @returns {boolean} */
function timeHit(reading, cfg) {
  const working = workoutSeconds(reading, cfg)
  const held = reading.held || []
  return reading.top > 0 && !!reading.allPlannedLogged && held.length > 0 && held.every(h => h >= working)
}

/** @param {WorkoutReading[]} readings @param {number} start @param {Partial<Target>} cfg @param {number} inc @returns {number} */
function timeNoProgress(readings, start, cfg, inc) {
  return noProgressSince(readings, start, (s, prev) => {
    const aim = timeAim(prev, cfg, inc)
    return s.allPlannedLogged && s.weakest > 0 && s.weakest >= aim
  })
}
/** @param {WorkoutReading[]} readings @returns {number} */
function stallCount(readings) {
  let n = 0
  for (let i = readings.length - 1; i >= 0; i--) {
    if (readings[i].hit) break
    n++
  }
  return n
}

/** @param {WorkoutReading} last @param {Partial<Target>} cfg @returns {number} */
function workingLoad(last, cfg) {
  return last.weight ?? last.prescriptionRecord?.weight ?? cfg.weight ?? 0
}

/**
 * The bottom of a double-progression rep range when none is set: two reps under the top. Each site
 * keeps its own rounding and clamping.
 * @param {number} top
 * @returns {number}
 */
export const defaultBottomReps = top => top - 2

/**
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number }} args
 * @returns {Judgement}
 */
function timePrescription({ policy, cfg, inc, readings, last, deloadAt }) {
  if (timeHit(last, cfg)) {
    const base = Math.max(workoutSeconds(last, cfg), weakestPerformed(last))
    const sec = round1(base + inc)
    return judgement({ policy, kind: 'up', sec, why: ['Held every set for the full time — target up by {0}s.', inc] }, { step: round1(sec - base) })
  }
  const prev = readings.length >= 2 ? readings[readings.length - 2] : null
  /** @param {number} sec */
  const progressTo = sec => (prev ? Math.max(0, sec - timeAim(prev, cfg, inc)) : 0)
  const start = runStart(readings, s => workoutSeconds(s, cfg))
  const noProgress = timeNoProgress(readings, start, cfg, inc)
  const weak = weakestPerformed(last)
  const base = weak > 0 ? weak : workoutSeconds(last, cfg)
  const stalled = deloadIfStalled(base, 5, noProgress, deloadAt)
  if (stalled?.tag === 'hold') {
    const sec = Math.max(MIN_TIME_SEC, clampTimeSec(base))
    return judgement({ policy, kind: 'hold', sec, why: ['Already at the shortest hold — same target again.'] }, { progress: progressTo(sec) })
  }
  if (stalled?.tag === 'deload') {
    return judgement({ policy, kind: 'deload', sec: stalled.at, why: ['No progress in {0} Workouts — back off to {1}s and build up again.', noProgress, stalled.at] })
  }
  const aim = timeAim(last, cfg, inc)
  return judgement({ policy, kind: 'hold', sec: aim, why: ['Last time came up short — aim for {0}s and build from there.', aim] }, { progress: progressTo(aim) })
}

/**
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, last: WorkoutReading }} args
 * @returns {Judgement}
 */
function loadlessPrescription({ policy, cfg, last }) {
  const prescribed = prescribedReps(last, cfg)
  const recordSets = positive(last.prescriptionRecord?.sets)
  const baseSets = cfg.sets == null ? null : Math.max(1, cfg.sets)
  const workingSets = Math.max(1, recordSets ?? baseSets ?? last.count ?? 1)
  const carrySets = recordSets != null ? { sets: workingSets } : {}
  const hit = prescribed > 0 && last.allPlannedLogged && last.weakest >= prescribed
  if (!hit) return judgement({ policy, kind: 'hold', weight: 0, reps: Math.max(1, prescribed), ...carrySets, why: ['Bodyweight — same target again until every set is clean.'] })
  const goal = Math.max(prescribed, last.weakest || 0)
  const top = positive(cfg.repsMax) ?? 0
  if (top > 0 && goal >= top) {
    const sets = workingSets + 1
    const planReps = cfg.reps === 0 ? 1 : (cfg.reps || top)
    const bottom = Math.max(1, Math.min(planReps, top))
    if (sets <= MAX_BW_SETS) return judgement({ policy, kind: 'up', weight: 0, reps: bottom, sets, why: ['{0} reps in every set — add a set and go back to {1}.', goal, bottom] })
    return judgement({ policy, kind: 'hold', weight: 0, reps: goal, ...carrySets, why: ['{0} sets of {1} — time to add weight or move to a harder variation.', workingSets, goal] })
  }
  const next = goal + repStep(cfg)
  return judgement({ policy, kind: 'up', weight: 0, reps: next, ...carrySets, why: ['Bodyweight — every rep last time, so go for {0} this time.', next] })
}

/** @param {WorkoutReading} reading @param {number} bottom @returns {boolean} */
const belowRange = (reading, bottom) => !!reading.firstPerformed && (reading.reps?.[0] || 0) < bottom

/**
 * A Drop from a heavier Run back to this weight, where the Run before it ended in a Hit (ADR 0033).
 * @param {WorkoutReading[]} readings
 * @param {number} start
 * @param {(s: WorkoutReading) => number} load
 * @param {number} bottom
 * @returns {boolean}
 */
function bouncedBack(readings, start, load, bottom) {
  if (start < 2) return false
  const w = load(readings[start])
  if (!belowRange(readings[start - 1], bottom)) return false
  const above = runStart(readings.slice(0, start), load)
  if (above < 1 || !(load(readings[above]) > w)) return false
  const before = readings[above - 1]
  return load(before) === w && !!before.hit
}

/**
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, unit: Unit, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function doublePrescription({ policy, cfg, inc, unit, readings, last, deloadAt, w }) {
  const top = Math.max(1, positive(cfg.reps) ?? (last.top || 10))
  const cfgMin = positive(cfg.repsMin)
  const bottom = cfgMin != null ? Math.min(cfgMin, top) : Math.max(1, defaultBottomReps(top))
  const step = repStep(cfg)
  const range = { top, bottom, step }
  /** @param {WorkoutReading} s */
  const load = s => loadOf(s, cfg.weight)
  const start = runStart(readings, load)
  if (last.hit) {
    if (bouncedBack(readings, start, load, bottom) && readings.slice(start).filter(s => s.hit).length < 2) {
      return judgement({ policy, kind: 'hold', weight: w, reps: top, why: ['Top again: one more time at this weight before adding {0} {1}, since the last jump was too big.', inc, unit] })
    }
    const nextW = round1(w + inc)
    return judgement({ policy, kind: 'up', weight: nextW, reps: bottom, why: ['Top of the rep range in every set — {0} {1} more, back to {2} reps.', inc, unit, bottom] }, { step: round1(nextW - w) })
  }

  const drop = belowRange(last, bottom)
  const noProgress = doubleNoProgress(readings, start, range)
  if (!drop && noProgress < deloadAt) {
    const aim = aimUp(range, last.weakest)
    // Rep progress is measured against the previous session only when it was at the same load.
    const prev = readings.length >= 2 ? readings[readings.length - 2] : null
    const progress = prev && load(prev) === load(last) ? Math.max(0, aim - aimUp(range, prev.weakest)) : 0
    return judgement({ policy, kind: 'hold', weight: w, reps: aim, why: ['Same weight — aim for {0} reps this time.', aim] }, { progress })
  }

  const next = drop ? round1(w - inc) : deloadTo(w, inc)
  const at = lowerTo(w, next, inc)
  const first = last.reps?.[0] || 0
  if (at == null) {
    const why = drop
      ? [first === 1
          ? 'First set {0} rep, below the {1}–{2} range. Already at the lightest load — same weight again.'
          : 'First set {0} reps, below the {1}–{2} range. Already at the lightest load — same weight again.',
        first, bottom, top]
      : ['No progress in {0} Workouts. Already at the lightest load — build reps.', noProgress]
    return judgement({ policy, kind: 'hold', weight: w, reps: bottom, why })
  }
  if (!drop) {
    return judgement({ policy, kind: 'deload', weight: at, reps: bottom, why: ['No progress in {0} Workouts — deload to {1} {2}, back to {3} reps.', noProgress, at, unit, bottom] })
  }
  const by = at > next ? round2(w - at) : inc
  return judgement({ policy, kind: 'down', weight: at, reps: bottom, by, why: ['First set {0} reps, below the {1}–{2} range. {3} {4} less, back to {1} reps.', first, bottom, top, by, unit] })
}

/**
 * @param {{ policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function linearPrescription({ policy, inc, unit, cfg, readings, last, deloadAt, w }) {
  const stalls = stallCount(linearRun(readings, last, cfg))
  if (last.hit) {
    const weight = round1(w + inc)
    return judgement({ policy, kind: 'up', weight, why: ['Every rep last time — {0} {1} more.', inc, unit] }, { step: round1(weight - w) })
  }
  if (stalls >= deloadAt) {
    const stalled = deloadIfStalled(w, inc, stalls, deloadAt)
    if (!stalled || stalled.tag === 'hold') {
      return judgement({ policy, kind: 'hold', weight: w, why: ['Already at the minimum load — same weight again.'] })
    }
    return judgement({ policy, kind: 'deload', weight: stalled.at, why: stalls > 1
      ? ['Missed reps {0} Workouts running — reset to {1} {2} and work back up.', stalls, stalled.at, unit]
      : ['Missed reps — reset to {0} {1} and work back up.', stalled.at, unit] })
  }
  return judgement({ policy, kind: 'hold', weight: w, why: ['Missed reps last time — same weight again ({0} of {1} to go).', deloadAt - stalls, deloadAt] })
}

/**
 * @param {{ policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, readings: WorkoutReading[], last: WorkoutReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function greyskullPrescription({ policy, inc, unit, cfg, readings, last, deloadAt, w }) {
  const stalls = stallCount(readings)
  if (last.hit) {
    const dbl = last.top > 0 && (last.amrap ?? 0) >= last.top * 2
    const step = dbl ? inc * 2 : inc
    const weight = round1(w + step)
    return judgement({
      policy, kind: 'up', weight,
      why: dbl
        ? ['Last set hit {0} reps — twice the target, so take a double jump of {1} {2}.', last.amrap ?? 0, step, unit]
        : ['Every rep last time — {0} {1} more.', step, unit]
    }, { step: round1(weight - w) })
  }
  if (stalls >= deloadAt) {
    const stalled = deloadIfStalled(w, inc, stalls, deloadAt)
    if (!stalled || stalled.tag === 'hold') {
      return judgement({ policy, kind: 'hold', weight: w, why: ['Already at the minimum load — same weight again.'] })
    }
    return judgement({ policy, kind: 'deload', weight: stalled.at, why: stalls > 1
      ? ['Missed reps {0} Workouts running — reset to {1} {2} and work back up.', stalls, stalled.at, unit]
      : ['Missed reps — reset to {0} {1} and work back up.', stalled.at, unit] })
  }
  return judgement({ policy, kind: 'hold', weight: w, why: ['Missed reps last time — same weight again ({0} of {1} to go).', deloadAt - stalls, deloadAt] })
}

/**
 * Judge the next Prescription for `cfg` in `routine` from the Profile's log: the Prescription and
 * the step and progress the policy decided it on. The Prospective Prescription reads this
 * judgement (ADR 0018, 0037).
 * @param {Partial<Profile>} S
 * @param {Target} cfg
 * @param {Routine | null | undefined} [routine]
 * @param {Position} [at]
 * @returns {Judgement}
 */
export function judgeNextPrescription(S, cfg, routine, at) {
  const catalogue = catalogueOfProfile(S)
  const mode = plannedMode(cfg, catalogue)
  const policy = policyFor(cfg, routine, mode)
  if (policy === 'off') return POLICIES[policy].judge()
  const spec = POLICIES[policy]
  const unit = profileUnit(S)
  const inc = positive(cfg.inc) ?? (mode === 'time' ? DEFAULT_SEC_INCREMENT : defaultIncrement(cfg.id ?? '', unit, catalogue))

  const readings = cfg.id
    ? streamOf(S, { target: cfg, routineId: routine?.id ?? null, at }).workouts.map(workout => workout.reading)
    : []
  const last = readings[readings.length - 1]
  if (!last) {
    const everLogged = (S.workouts || []).some(w => (w.entries || []).some(e => e.id === cfg.id && workSets(e).length))
    const why = everLogged ? 'New target. This session sets the baseline.' : 'Nothing logged yet — this session sets the baseline.'
    return judgement({ policy, kind: 'first', why: [why] })
  }

  const deloadAt = spec.deloadAfter ?? 3
  const w = mode === 'time' ? 0 : workingLoad(last, cfg)
  if (mode !== 'time' && w <= 0) return loadlessPrescription({ policy, cfg, last })
  return spec.judge({ policy, inc, unit, cfg, readings, last, deloadAt, w })
}

/**
 * Derive the next Prescription for `cfg` in `routine` from the Profile's log.
 * @param {Partial<Profile>} S
 * @param {Target} cfg
 * @param {Routine | null | undefined} [routine]
 * @param {Position} [at]
 * @returns {Prescription}
 */
export function nextPrescription(S, cfg, routine, at) {
  return judgeNextPrescription(S, cfg, routine, at).prescription
}

/**
 * Apply a Prescription onto unperformed work rows of `sets`.
 * @param {SetRow[]} sets
 * @param {Prescription | PrescriptionRecord | null | undefined} p
 * @returns {SetRow[]}
 */
export function applyPrescription(sets, p) {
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
  if (p.sets != null && p.sets > workRows.length) {
    if (!workRows.length) return out
    const seed = workRows[workRows.length - 1]
    const seedMode = loggedMode(seed)
    while (out.filter(isWorkSet).length < p.sets) out.push(makeRow(seedMode, {}, { prev: seed }))
  }
  return out
}

/**
 * The part of one Entry's Prospective Prescription reading the Milestone cue reads: the policy's
 * judgement, the unit it is stated in, and the Entry's own session reading.
 * @typedef {Judgement & { unit: Unit, judged: WorkoutReading, routineId?: string | null }} PolicyReading
 */

/**
 * @param {PolicyReading} verdict
 * @param {{ reps: number, targetReps: number }} extra
 */
function unlockedCue(verdict, extra) {
  const p = verdict.prescription
  if (p.kind !== 'up') return null
  if ((p.weight ?? 0) > 0) {
    return {
      kind: 'unlocked',
      label: t('All sets hit! {0} {1} unlocked next session', fmtSigned(verdict.step), verdict.unit),
      inc: verdict.step,
      unit: verdict.unit,
      ...extra
    }
  }
  return {
    kind: 'unlocked',
    label: t('All sets hit! Next target unlocked'),
    ...extra
  }
}

/**
 * @typedef {Object} MilestoneContext
 * @property {SetRow} setRow
 * @property {number} workIdx
 * @property {number} plannedCount
 * @property {number} targetReps
 * @property {ReturnType<typeof prescribedOf>} prescribed
 * @property {PolicyReading} verdict
 */

/**
 * @typedef {Object} SummaryContext
 * @property {Prescription} p
 * @property {Entry} entry
 * @property {Unit} unit
 * @property {number} oldWeight
 * @property {boolean} isLoadless
 */

/**
 * @typedef {Object} JudgeContext
 * @property {ProgressionPolicy} policy
 * @property {number} inc
 * @property {Unit} unit
 * @property {Partial<Target>} cfg
 * @property {WorkoutReading[]} readings
 * @property {WorkoutReading} last
 * @property {number} deloadAt
 * @property {number} w
 */

/**
 * @typedef {Object} PolicySpec
 * @property {readonly LoggingMode[]} modes
 * @property {number} [deloadAfter]
 * @property {boolean} [hasRepRange]
 * @property {(ctx: JudgeContext) => Judgement} judge
 * @property {(ctx: MilestoneContext) => ReturnType<typeof evaluateSetMilestone>} milestone
 * @property {(ctx: SummaryContext) => string} summaryText
 */

/** @param {MilestoneContext} ctx */
function repCount({ setRow, targetReps }) {
  return targetReps > 0 ? Number(setRow.r) || 0 : null
}

/**
 * @param {number} reps
 * @param {number} targetReps
 * @param {string} [label]
 */
function repHitCue(reps, targetReps, label = t('{0}/{1} reps', reps, targetReps)) {
  return { kind: 'hit', label, reps, targetReps }
}

/** @param {MilestoneContext} ctx */
function linearMilestone(ctx) {
  const reps = repCount(ctx)
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (reps === null || reps < targetReps) return null
  if (workIdx === plannedCount - 1) {
    const unlocked = unlockedCue(verdict, { reps, targetReps })
    if (unlocked) return unlocked
  }
  return repHitCue(reps, targetReps)
}

/** @param {MilestoneContext} ctx */
function timeMilestone({ setRow, workIdx, plannedCount, prescribed, verdict }) {
  const targetSec = prescribedSeconds(prescribed) || 0
  if (targetSec <= 0) return null
  const sec = Number(setRow.sec) || 0
  if (workIdx === plannedCount - 1) {
    const { prescription: p, progress, step } = verdict
    if (p.kind === 'up' && p.sec != null) {
      return {
        kind: 'unlocked',
        label: t('All sets hit! {0}s unlocked next session', fmtSigned(step)),
        sec,
        targetSec
      }
    }
    if (progress > 0) {
      return {
        kind: 'progress',
        label: t('Hold progress ({0}s)', fmtSigned(progress)),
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

/** @param {MilestoneContext} ctx */
function doubleMilestone(ctx) {
  const reps = repCount(ctx)
  if (reps === null) return null
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (workIdx >= 0 && workIdx < plannedCount - 1 && reps >= targetReps) {
    return repHitCue(reps, targetReps, t('{0}/{1} reps · On track', reps, targetReps))
  }
  if (workIdx === plannedCount - 1) {
    const unlocked = unlockedCue(verdict, { reps, targetReps })
    if (unlocked) return unlocked
    if (verdict.progress > 0) {
      return {
        kind: 'progress',
        label: t('Rep progress ({0})', fmtSigned(verdict.progress)),
        step: verdict.progress,
        reps,
        targetReps
      }
    }
    if (reps >= targetReps) return repHitCue(reps, targetReps)
  }
  if (workIdx >= plannedCount && reps >= targetReps) return repHitCue(reps, targetReps)
  return null
}

/** @param {MilestoneContext} ctx */
function greyskullMilestone(ctx) {
  const reps = repCount(ctx)
  if (reps === null) return null
  const { workIdx, plannedCount, targetReps, verdict } = ctx
  if (workIdx === plannedCount - 1) {
    const p = verdict.prescription
    if (p.kind === 'up' && Number(p.weight) > 0 && reps >= targetReps) {
      const bonus = reps - targetReps
      if (bonus > 0) {
        return {
          kind: 'bonus',
          label: t('AMRAP {0} · {1} {2} unlocked next session', fmtSigned(bonus), fmtSigned(verdict.step), verdict.unit),
          reps,
          targetReps,
          bonusReps: bonus,
          inc: verdict.step,
          unit: verdict.unit
        }
      }
      return unlockedCue(verdict, { reps, targetReps })
    }
    if (p.kind === 'up' && reps >= targetReps) return unlockedCue(verdict, { reps, targetReps })
    if (reps >= targetReps && verdict.judged.hit) return repHitCue(reps, targetReps)
    return null
  }
  return reps >= targetReps ? repHitCue(reps, targetReps) : null
}

/** @param {SummaryContext} ctx @returns {string} */
function repUpSummaryText({ p, unit, oldWeight, isLoadless }) {
  if (!isLoadless && p.weight != null && p.weight > 0) {
    const delta = Math.round((p.weight - oldWeight) * 10) / 10
    const deltaStr = delta > 0 ? ` (${fmtSigned(delta)} ${unit})` : ''
    return `${fmtNum(oldWeight)} ${unit} → ${fmtNum(p.weight)} ${unit}${deltaStr}`
  }
  if (p.sets != null) return t('{0} sets ({1} set)', p.sets, fmtSigned(1))
  if (p.reps != null) return t('Aim for {0} reps', p.reps)
  return t('Progress earned')
}

/** @param {Prescription} p @returns {string} */
function baseSummaryText(p) {
  return p.kind === 'first' ? t('First session baseline') : t('Targets stay where you set them')
}

/** @param {SummaryContext} ctx @returns {string} */
function commonSummaryText({ p, unit, oldWeight }) {
  if (p.kind === 'deload') return t('Deload to reset and rebuild')
  if (p.kind === 'hold') return t('Hold at {0} {1} to solidify volume', fmtNum(p.weight ?? oldWeight), unit)
  return baseSummaryText(p)
}

/** @param {SummaryContext} ctx @returns {string} */
function repSummaryText(ctx) {
  const { p, unit, oldWeight, isLoadless } = ctx
  if (p.kind === 'up') return repUpSummaryText(ctx)
  if (p.kind === 'deload' && p.weight != null) return t('Deload to {0} {1}', fmtNum(p.weight), unit)
  if (p.kind === 'hold' && (isLoadless || oldWeight <= 0) && p.reps != null) {
    return t('Hold at {0} reps to solidify volume', p.reps)
  }
  return commonSummaryText(ctx)
}

/** @param {SummaryContext} ctx @returns {string} */
function doubleSummaryText(ctx) {
  const { p, unit, oldWeight, isLoadless } = ctx
  if (p.kind === 'deload' && p.reps != null) {
    return t('Deload to {0} {1}, back to {2} reps', fmtNum(Number(p.weight) || 0), unit, p.reps)
  }
  if (p.kind === 'down') {
    return t('Drop {0} {1}, back to {2} reps', Number(p.by) || 0, unit, Number(p.reps) || 0)
  }
  if (p.kind === 'hold' && p.reps != null) {
    const wVal = p.weight ?? oldWeight
    if (wVal > 0 && !isLoadless) return t('Aim for {0} reps at {1} {2}', p.reps, fmtNum(wVal), unit)
    return t('Aim for {0} reps', p.reps)
  }
  return repSummaryText(ctx)
}

/** @param {SummaryContext} ctx @returns {string} */
function timeSummaryText(ctx) {
  const { p, entry } = ctx
  if (p.kind === 'up') {
    if (p.sec != null) {
      const oldSec = entry.target?.sec || 0
      const deltaSec = p.sec - oldSec
      const deltaStr = deltaSec > 0 ? ` (${fmtSigned(deltaSec)}s)` : ''
      return `${oldSec}s → ${p.sec}s${deltaStr}`
    }
    return t('Progress earned')
  }
  if (p.kind === 'deload' && p.sec != null) return t('Deload to {0}s', p.sec)
  if (p.kind === 'hold' && p.sec != null) return t('Hold at {0}s to solidify volume', p.sec)
  return commonSummaryText(ctx)
}

/**
 * Each Progression policy lives in one object: the Modes it applies to, its deload count,
 * whether a Target carries a rep range, its judgement, its Milestone cue, and its Progression
 * summary text. Public exports derive from this table.
 * @type {{ off: PolicySpec & { judge: () => Judgement }, linear: PolicySpec, greyskull: PolicySpec, double: PolicySpec, time: PolicySpec }}
 */
const POLICIES = {
  off: {
    modes: ['reps', 'time', 'cardio'],
    judge: () => judgement({ policy: 'off', kind: 'off' }),
    milestone: () => null,
    summaryText: ({ p }) => baseSummaryText(p),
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

const MODES = /** @type {const} */ (['reps', 'time', 'cardio'])

/** @type {Record<LoggingMode, ProgressionPolicy[]>} */
export const POLICIES_FOR = /** @type {Record<LoggingMode, ProgressionPolicy[]>} */ (
  Object.fromEntries(MODES.map(mode => [
    mode,
    /** @type {ProgressionPolicy[]} */ (Object.keys(POLICIES)).filter(name => POLICIES[name].modes.includes(mode))
  ]))
)

/** @type {Partial<Record<ProgressionPolicy, number>>} */
export const DELOAD_AFTER = Object.fromEntries(
  /** @type {Array<[ProgressionPolicy, PolicySpec]>} */ (Object.entries(POLICIES))
    .filter(([, spec]) => spec.deloadAfter != null)
    .map(([name, spec]) => [name, spec.deloadAfter])
)

/**
 * Whether `policy` carries a rep-range bottom (`repsMin`) on a Target.
 * @param {ProgressionPolicy} policy
 * @returns {boolean}
 */
export function policyHasRepRange(policy) {
  return Boolean(POLICIES[policy]?.hasRepRange)
}

/**
 * Evaluate whether a completed work set achieved a progression milestone.
 *
 * @param {Entry} entry - Active workout entry containing `{ target, sets, id? }` and its Prescription record.
 * @param {number} setIdx - Zero-based index of the set in `entry.sets`.
 * @param {{ state?: Profile | null, reading?: PolicyReading | null }} [context] - This Entry's reading from the Prospective Prescription seam, carrying the policy and judgement.
 * @returns {{ kind: string, label: string, reps?: number, targetReps?: number, sec?: number, targetSec?: number, step?: number, bonusReps?: number, inc?: number, unit?: Unit } | null} Milestone descriptor `{ kind, label, ... }` or null if no milestone.
 */
export function evaluateSetMilestone(entry, setIdx, context = {}) {
  if (!entry || typeof entry !== 'object' || !Array.isArray(entry.sets)) return null
  if (setIdx == null || setIdx < 0 || setIdx >= entry.sets.length) return null

  const setRow = entry.sets[setIdx]
  if (!setRow || typeof setRow !== 'object') return null

  if (!isPerformed(setRow) || isWarmupRow(setRow)) return null

  const verdict = context?.reading
  if (!verdict) throw new TypeError('evaluateSetMilestone requires a Prospective Prescription reading')
  // The cue reads the policy the judgement used, so it cannot cue a session the Prescription reads differently.
  const policy = verdict.prescription.policy
  const spec = POLICIES[policy]
  if (!spec) return null

  const target = entry.target || {}
  const workRows = entry.sets.filter(isWorkSet)
  const prescribed = prescribedOf(entry)
  const plannedCount = plannedSetCount(prescribed, target, workRows.length)
  const workIdx = workRows.indexOf(setRow)
  const targetReps = prescribedReps(prescribed, target)

  return spec.milestone({ setRow, workIdx, plannedCount, targetReps, prescribed, verdict })
}

/** @typedef {import('./types.js').ProspectiveReadingLike & { judged: import('./progression-stream.js').WorkoutReading }} ProspectiveReadingLike */

/**
 * Evaluate a completed Entry against its Prospective Prescription reading, returning a progression
 * descriptor (ADR 0037).
 *
 * @param {Entry} entry Completed workout entry.
 * @param {Partial<Profile> | null | undefined} state Store state S.
 * @param {ProspectiveReadingLike} reading - This Entry's reading from the one seam.
 * @returns {ProgressionDescriptor | null} Progression descriptor or null if no performed work sets.
 */
function evaluateWorkoutProgression(entry, state, reading) {
  if (!entry || doneWorkSets(entry).length <= 0) return null
  if (!reading) throw new TypeError('evaluateWorkoutProgression requires a Prospective Prescription reading')

  const { prescription: p, cfg, unit, judged } = reading
  const routineId = reading.routineId
  const routine = (routineId ? state?.routines?.find(r => r.id === routineId) : null) || null
  const catalogue = catalogueOfProfile(state)
  const exName = catalogue.name({ id: entry.id })
  const policy = p.policy || policyFor(cfg, routine, plannedMode(cfg, catalogue))

  const oldWeight = judged.weight ?? entry.target?.weight ?? 0
  const isLoadless = (p.weight === 0) || (oldWeight <= 0 && isBodyweight(cfg, catalogue)) || (p.weight == null && isBodyweight(cfg, catalogue))

  const spec = POLICIES[policy] || POLICIES.off
  const text = spec.summaryText({ p, entry, unit, oldWeight, isLoadless })
  const label = text

  return {
    id: entry.id,
    date: reading.date ?? null,
    exName,
    policy,
    kind: p.kind,
    weight: p.weight,
    reps: p.reps,
    sec: p.sec,
    sets: p.sets,
    why: p.why,
    label,
    text,
  }
}

/**
 * Derive progression descriptors for all trained exercises in a completed Workout from the
 * Prospective Prescription readings, matching the finished Workout by id (ADR 0037).
 *
 * @param {Workout | null | undefined} workout Completed workout.
 * @param {Partial<Profile> | null | undefined} state Store state S.
 * @param {readonly ProspectiveReadingLike[]} items - The shared reading's per-Entry readings of this `workout`: `items[i]` reads `entries[i]`.
 * @returns {Array<ProgressionDescriptor & { entryIdx: number }>} One descriptor per trained Entry, with its position in `workout.entries`.
 */
export function workoutProgressionItems(workout, state, items) {
  if (!workout?.entries) return []
  if (!items) throw new TypeError('workoutProgressionItems requires a Prospective Prescription reading')

  /** @type {Array<ProgressionDescriptor & { entryIdx: number }>} */
  const summary = []
  workout.entries.forEach((entry, i) => {
    if (doneWorkSets(entry).length <= 0) return
    const item = evaluateWorkoutProgression(entry, state, items[i])
    // The exercise id can repeat, so the position is what tells two rows apart.
    if (item) summary.push({ ...item, entryIdx: i })
  })
  return summary
}
