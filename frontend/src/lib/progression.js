import { catalogueOf } from './catalogue.js'
import { isWarmupRow, modeOf, repStep, makeRow, isBw, hasWorkSet } from './workout-model.js'
import { isWorkSet, isPerformed, workSets, doneWorkSets, modeForSet } from './workout-sets.js'
import { resolveSetWeight, normalizeWeight, targetIn, entryUnit, round1 } from './units.js'
import { fmtNum, fmtSigned } from './format.js'
import { t } from './i18n.js'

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

/**
 * @typedef {{
 *   mode: LoggingMode,
 *   goal: number,
 *   enough: boolean,
 *   weight: number | null,
 *   low: number,
 *   ok: boolean,
 *   held?: number[],
 *   best?: number,
 *   reps?: number[],
 *   firstPerformed?: boolean,
 *   count?: number,
 *   amrap?: number,
 *   d?: string,
 *   target?: Partial<Target> | null,
 *   plan?: PrescriptionRecord | Prescription | null,
 * }} SessionReading
 */

/**
 * A policy's judgement: the Prescription and the facts it was decided on, so the Milestone cue
 * reads what the policy decided instead of deriving it again (ADR 0018, 0037).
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
 *   d: string | null,
 *   exName: string,
 *   policy: ProgressionPolicy,
 *   policyName: string,
 *   kind: PrescriptionKind,
 *   weight: number | undefined,
 *   reps: number | undefined,
 *   sec: number | undefined,
 *   sets: number | undefined,
 *   why: Array<string | number> | undefined,
 *   label: string,
 *   text: string,
 *   iconName: string,
 *   ariaLabel: string,
 * }} ProgressionDescriptor
 */

/**
 * One slot among a session's or a Routine's Targets, each carrying its exercise id, in order. An
 * exercise can hold several slots, and an Entry has no identity of its own (ADR 0032).
 * @typedef {{ targets: Array<Partial<Target>>, index: number }} Slot
 */

/**
 * A Workout's Entries as the Targets of its slots.
 * @param {Entry[]} entries
 * @returns {Array<Partial<Target>>}
 */
export const slotTargets = entries => entries.map(e => ({ ...(e.target || {}), id: e.id }))

/** @type {ProgressionPolicy[]} */
export const POLICIES = ['off', 'linear', 'greyskull', 'double', 'time']

/** @type {Record<LoggingMode, ProgressionPolicy[]>} */
export const POLICIES_FOR = {
  reps: ['off', 'linear', 'greyskull', 'double'],
  time: ['off', 'time'],
  cardio: ['off']
}
/** @type {Record<ProgressionPolicy, string>} */
export const POLICY_NAME = {
  off: 'No automatic progression',
  linear: 'Linear progression',
  greyskull: 'Greyskull LP',
  double: 'Double progression',
  time: 'Add time'
}
/** @type {Record<ProgressionPolicy, string>} */
export const POLICY_DESC = {
  off: 'Targets stay where you set them.',
  linear: 'Hit every rep in every set and the weight goes up. Repeated misses trigger a deload.',
  greyskull: 'Two straight sets plus a final set taken to failure. Beat the target on that set and the weight goes up — double if you double the reps. One failure resets 10 %.',
  double: 'Work up through a rep range at the same weight. Reach the top of the range in every set and the weight goes up, reps back to the bottom. Fall below the bottom on your first set and it drops.',
  time: 'Hold every set for the full duration and the target goes up.'
}

/** @type {Partial<Record<ProgressionPolicy, number>>} */
export const DELOAD_AFTER = { linear: 3, greyskull: 1, double: 4, time: 3 }
const DELOAD_FACTOR = 0.9

const HEAVY_BP = ['upper legs', 'lower legs', 'back', 'hips', 'glutes']

/**
 * @param {string} exId
 * @param {Unit | string} unit
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @returns {number}
 */
export function defaultIncrement(exId, unit, catalogue) {
  const ex = catalogue.get(exId)
  const heavy = ex && HEAVY_BP.includes(ex.bp)
  if (unit === 'lb') return heavy ? 10 : 5
  return heavy ? 5 : 2.5
}
export const DEFAULT_SEC_INCREMENT = 5

export const MIN_TIME_SEC = 5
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
  const allowed = POLICIES_FOR[mode] || ['off']
  const pick = (cfg && cfg.prog) || (routine && routine.prog) || (mode === 'reps' ? 'linear' : 'off')
  return allowed.includes(pick) ? pick : 'off'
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
export function reduceLoad(cur, step) {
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

/**
 * @param {Pick<SessionReading, 'mode' | 'target'>} session
 * @param {Partial<Target>} cfg
 * @param {LoggingMode} mode
 * @param {Catalogue} catalogue
 * @returns {boolean}
 */
function inStream(session, cfg, mode, catalogue) {
  if (session.mode !== mode) return false
  const target = session.target || {}
  const bodyweight = mode === 'reps' && isBw(cfg, catalogue) && (cfg.weight === 0 || cfg.weight == null)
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

/** @param {SessionReading} session @param {number | undefined} fallback @returns {number} */
const loadOf = (session, fallback) => {
  const w = session.weight ?? session.plan?.weight ?? session.target?.weight
  return typeof w === 'number' && Number.isFinite(w) ? w : (typeof fallback === 'number' && Number.isFinite(fallback) ? fallback : 0)
}

/** @param {SessionReading[]} sessions @returns {number} */
function afterLastDeload(sessions) {
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (sessions[i].plan?.kind === 'deload') return i + 1
  }
  return 0
}

/**
 * @param {SessionReading[]} sessions
 * @param {(s: SessionReading) => number} valueOf
 * @returns {number}
 */
function runStart(sessions, valueOf) {
  if (!sessions.length) return 0
  const value = valueOf(sessions[sessions.length - 1])
  let start = sessions.length - 1
  while (start > 0 && valueOf(sessions[start - 1]) === value) start--
  return start
}

/**
 * @param {SessionReading[]} sessions
 * @param {SessionReading} last
 * @param {Partial<Target>} cfg
 * @returns {SessionReading[]}
 */
function linearRun(sessions, last, cfg) {
  if (!last.plan) return sessions.slice(afterLastDeload(sessions))
  const start = runStart(sessions, s => loadOf(s, cfg.weight))
  return sessions.slice(start > 0 ? start + 1 : start)
}

/**
 * @param {SessionReading[]} sessions
 * @param {number} start
 * @param {(s: SessionReading, prev: SessionReading) => boolean} progressed
 * @returns {number}
 */
function noProgressSince(sessions, start, progressed) {
  let n = 0
  for (let i = sessions.length - 1; i > start; i--) {
    const s = sessions[i]
    const prev = sessions[i - 1]
    if (progressed(s, prev)) break
    n++
  }
  return n
}

/** @param {{ top: number, bottom: number, step: number }} range @param {number} low @returns {number} */
const aimUp = (range, low) => Math.min(range.top, Math.max(range.bottom, (low || 0) + range.step))

/**
 * @param {SessionReading[]} sessions
 * @param {number} start
 * @param {{ top: number, bottom: number, step: number }} range
 * @returns {number}
 */
function doubleNoProgress(sessions, start, range) {
  return noProgressSince(sessions, start, (s, prev) => {
    const aim = aimUp(range, prev.low)
    return s.ok || (s.enough && s.low >= aim)
  })
}

/** @param {Partial<Entry> | SessionReading | null | undefined} entry @returns {number | null} */
function prescribedSeconds(entry) {
  const plan = entry?.plan
  if (plan && plan.kind !== 'first' && plan.kind !== 'off' && positive(plan.sec)) return positive(plan.sec)
  return positive(entry?.target?.sec) ?? null
}

/**
 * The Prescription's rep target for an Entry or a SessionReading: the plan's reps, then the goal
 * (a SessionReading's `goal`, else the Target's reps), then the config's reps.
 * The Milestone cue judges against it too, so the two never disagree (ADR 0018).
 * @param {Partial<Entry> | SessionReading | null | undefined} entry
 * @param {Partial<Target>} cfg
 * @returns {number}
 */
export function prescribedReps(entry, cfg) {
  const goal = entry && 'goal' in entry ? entry.goal : undefined
  return positive(entry?.plan?.reps) ?? positive(goal) ?? positive(entry?.target?.reps) ?? positive(cfg.reps) ?? 0
}

/** @param {SessionReading} session @param {Partial<Target>} cfg @returns {number} */
function sessionSeconds(session, cfg) {
  return prescribedSeconds(session) ?? positive(cfg.sec) ?? MIN_TIME_SEC
}

/** @param {SessionReading} session @returns {number} */
function weakestPerformed(session) {
  const held = (session.held || []).filter(v => v > 0)
  return held.length ? Math.min(...held) : 0
}

/** @param {SessionReading} session @param {Partial<Target>} cfg @param {number} inc @returns {number} */
function timeAim(session, cfg, inc) {
  const working = sessionSeconds(session, cfg)
  const weak = weakestPerformed(session)
  return clampTimeSec(weak > 0 ? Math.min(working, weak + inc) : working)
}

/** @param {SessionReading} session @param {Partial<Target>} cfg @returns {boolean} */
function timeHit(session, cfg) {
  const working = sessionSeconds(session, cfg)
  const held = session.held || []
  return session.goal > 0 && !!session.enough && held.length > 0 && held.every(h => h >= working)
}

/** @param {SessionReading[]} sessions @param {number} start @param {Partial<Target>} cfg @param {number} inc @returns {number} */
function timeNoProgress(sessions, start, cfg, inc) {
  return noProgressSince(sessions, start, (s, prev) => {
    const aim = timeAim(prev, cfg, inc)
    return s.enough && s.low > 0 && s.low >= aim
  })
}

/** @param {Entry | null | undefined} entry @param {Partial<Target>} target @param {number} fallbackCount @returns {number} */
function plannedSetCount(entry, target, fallbackCount) {
  return positive(entry?.plan?.sets) ?? positive(target.sets) ?? fallbackCount
}

/**
 * Read a logged Entry into a normalized progression reading.
 * @param {Entry | null | undefined} entry
 * @param {Partial<Target> | null | undefined} fallback
 * @param {Workout | ActiveWorkout | Unit | null} workout
 * @param {Unit} targetUnit
 * @param {Catalogue} catalogue - The exercises the Entry's id is looked up in.
 * @returns {SessionReading}
 */
export function readSession(entry, fallback, workout, targetUnit, catalogue) {
  const target = (entry && entry.target) || fallback || {}
  const mode = modeOf({ ...target, id: entry?.id }, catalogue)
  /** @type {Workout | ActiveWorkout | null} */
  const workoutContext = typeof workout === 'string' ? { id: '', d: '', start: 0, end: 0, routineId: null, name: '', bw: null, entries: [], unit: workout } : workout
  const sets = workSets(entry)
  const planned = plannedSetCount(entry, target, sets.length)
  const judged = sets.slice(0, planned)
  const enough = sets.length >= planned

  const performed = judged.filter(isPerformed)
  const performedWeight = performed.length
    ? Math.max(0, ...performed.map(s => resolveSetWeight(s, entry, workoutContext, targetUnit)))
    : null

  if (mode === 'time') {
    const goal = target.sec || 0
    const held = judged.map(s => (isPerformed(s) ? (s.sec || 0) : 0))
    return {
      mode, goal, held, enough,
      weight: performedWeight || 0,
      best: Math.max(0, ...held),
      low: held.length ? Math.min(...held) : 0,
      ok: goal > 0 && enough && held.length > 0 && held.every(h => h >= goal)
    }
  }
  const goal = target.reps || 0
  const reps = judged.map(s => (isPerformed(s) ? (s.r || 0) : 0))
  return {
    mode, goal, reps, enough,
    firstPerformed: isPerformed(judged[0]),
    weight: performedWeight,
    count: judged.length,
    low: reps.length ? Math.min(...reps) : 0,
    amrap: reps.length ? reps[reps.length - 1] : 0,
    ok: goal > 0 && enough && reps.length > 0 && reps.every(r => r >= goal)
  }
}

/**
 * A frozen Prescription in the Profile unit (ADR 0031); the stored one is never rewritten.
 * @param {PrescriptionRecord | Prescription | null | undefined} plan
 * @param {Unit} from
 * @param {Unit} to
 * @returns {PrescriptionRecord | Prescription | null | undefined}
 */
function planIn(plan, from, to) {
  if (!plan || typeof plan.weight !== 'number' || !Number.isFinite(plan.weight) || plan.weight === 0) return plan
  const weight = normalizeWeight(plan.weight, from, to)
  return weight === plan.weight ? plan : { ...plan, weight }
}

/**
 * Pick one slot's Entry among a Workout's Entries of the same stream. Slots take the Entry at
 * their own Target weight first; the rest take, in order, the Entries no slot's weight claims.
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {number[]} wanted - Each slot's Target weight, in slot order.
 * @param {number} mine - The position of the slot being read in `wanted`.
 * @returns {Entry | undefined}
 */
function pickForSlot(logged, wanted, mine) {
  const taken = new Set()
  const matched = wanted.map(weight => {
    const hit = logged.find(c => !taken.has(c) && c.weight === weight)
    if (hit) taken.add(hit)
    return hit
  })
  const own = matched[mine]
  if (own) return own.entry
  const spare = logged.filter(c => !wanted.includes(c.weight))
  const waiting = matched.slice(0, mine).filter(hit => !hit).length
  return spare[waiting]?.entry
}

/**
 * A Workout's Entry as a candidate for the slot with Target `cfg`: its Target weight, and whether it
 * is in that slot's stream (ADR 0011).
 * @param {Entry} entry
 * @param {Workout} workout
 * @param {Partial<Target>} cfg - Carrying its exercise id.
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ entry: Entry, weight: number, matches: boolean }}
 */
function candidateOf(entry, workout, cfg, unit, catalogue) {
  const target = targetIn(entry.target || null, entryUnit(entry, workout, unit), unit)
  const session = { mode: modeOf({ ...(entry.target || cfg), id: entry.id }, catalogue), target }
  return { entry, weight: target?.weight ?? 0, matches: inStream(session, cfg, modeOf(cfg, catalogue), catalogue) }
}

/** @param {Workout} workout @param {string | undefined} exId @returns {Entry[]} */
const entriesOf = (workout, exId) => (workout.entries || []).filter(e => e?.id === exId)

/**
 * The positions of the exercise's slots, the one being read included.
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @returns {number[]}
 */
const slotsOf = (exId, { targets, index }) => targets.flatMap((target, i) => (i === index || target.id === exId ? [i] : []))

/**
 * Pick the read slot's Entry among those it competes for with the `rivals` slots.
 * @param {Array<{ entry: Entry, weight: number }>} logged
 * @param {Slot} slot
 * @param {number[]} rivals - Slot positions, `slot.index` among them.
 * @returns {Entry | undefined}
 */
const pickAmong = (logged, { targets, index }, rivals) =>
  pickForSlot(logged, rivals.map(i => targets[i].weight ?? 0), rivals.indexOf(index))

/**
 * A Workout read against one slot's stream. Progression and row pre-filling both pick through this.
 * @param {Workout} workout
 * @param {Partial<Target>} cfg - The slot's Target, carrying its exercise id.
 * @param {Slot | undefined} slot - Without it, the only one.
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {{ found: boolean, entry: Entry | undefined }} Whether any Entry is in the stream, and
 *   the one this slot takes, if one is left for it.
 */
function readStream(workout, cfg, slot, unit, catalogue) {
  const logged = entriesOf(workout, cfg.id).map(e => candidateOf(e, workout, cfg, unit, catalogue)).filter(c => c.matches)
  if (!logged.length) return { found: false, entry: undefined }
  const at = slot ?? { targets: [cfg], index: 0 }
  const mode = modeOf(cfg, catalogue)
  const peers = slotsOf(cfg.id, at).filter(i => {
    const target = at.targets[i]
    return i === at.index || inStream({ mode: modeOf(target, catalogue), target }, cfg, mode, catalogue)
  })
  return { found: true, entry: pickAmong(logged, at, peers) }
}

/**
 * The Entry a duplicate slot takes from a Workout when its stream was never trained: one in no other
 * slot's stream, by Target weight and then order among the slots that have none there either.
 * @param {Workout} workout
 * @param {string | undefined} exId
 * @param {Slot} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {Entry | undefined}
 */
function unclaimedEntry(workout, exId, slot, unit, catalogue) {
  const entries = entriesOf(workout, exId)
  /** @param {Entry} entry @param {number} i */
  const inSlot = (entry, i) => candidateOf(entry, workout, slot.targets[i], unit, catalogue).matches
  const slots = slotsOf(exId, slot)
  const others = slots.filter(i => i !== slot.index)
  const spare = entries.filter(e => !others.some(i => inSlot(e, i))).map(e => candidateOf(e, workout, slot.targets[slot.index], unit, catalogue))
  const rivals = slots.filter(i => i === slot.index || !entries.some(e => inSlot(e, i)))
  return pickAmong(spare, slot, rivals)
}

/**
 * How one slot picks the past Entries that pre-fill its rows (ADR 0011). A lone slot reads its
 * stream's Entry of a Workout when that holds a performed Work set, else every Entry of the exercise.
 * A duplicate slot reads only its stream's Entries; when none in the Training log (in `routineId`,
 * if given) has a performed Work set, it reads Entries in no other slot's stream instead.
 * @param {Profile} S
 * @param {Partial<Target>} cfg - The slot's Target, carrying its exercise id.
 * @param {string | null | undefined} routineId
 * @param {Slot} slot
 * @returns {(workout: Workout) => Entry[]}
 */
export function prefillPick(S, cfg, routineId, slot) {
  const unit = S.unit
  const catalogue = catalogueOf(S.customEx)
  /** @param {Entry | undefined} entry */
  const only = entry => (entry ? [entry] : [])
  /** @param {Workout} workout */
  const streamEntry = workout => readStream(workout, cfg, slot, unit, catalogue).entry

  if (slotsOf(cfg.id, slot).length === 1) {
    return workout => {
      const entry = streamEntry(workout)
      return entry && hasWorkSet(entry) ? [entry] : entriesOf(workout, cfg.id)
    }
  }
  const trained = (S.workouts || []).some(w => (!routineId || w?.routineId === routineId)
    && (w?.entries || []).some(e => e?.id === cfg.id && hasWorkSet(e) && candidateOf(e, w, cfg, unit, catalogue).matches))
  return trained
    ? workout => only(streamEntry(workout))
    : workout => only(unclaimedEntry(workout, cfg.id, slot, unit, catalogue))
}

/**
 * The Entry of a Workout that one slot reads (ADR 0011). A Workout with no Entry in the slot's
 * stream yields its first Entry of the exercise, which the stream filter then drops.
 * @param {Workout} workout
 * @param {string} exId
 * @param {Partial<Target> | null | undefined} cfg
 * @param {Slot | undefined} slot
 * @param {Unit} unit
 * @param {Catalogue} catalogue
 * @returns {Entry | undefined}
 */
function entryForSlot(workout, exId, cfg, slot, unit, catalogue) {
  const first = entriesOf(workout, exId)[0]
  if (!cfg) return first
  const { found, entry } = readStream(workout, { ...cfg, id: exId }, slot, unit, catalogue)
  return found ? entry : first
}

/**
 * Read every logged session of `exId` from the Profile's Training log in the Profile's unit.
 * @param {Partial<Profile> | null | undefined} S
 * @param {string} exId
 * @param {Partial<Target> | null | undefined} fallback
 * @param {Slot} [slot] - Which of the exercise's slots is read; without it, the only one.
 * @returns {SessionReading[]}
 */
export function sessionsFor(S, exId, fallback, slot) {
  /** @type {SessionReading[]} */
  const out = []
  const targetUnit = S?.unit || 'kg'
  const catalogue = catalogueOf(S?.customEx)
  ;(S?.workouts || []).forEach(w => {
    const entry = entryForSlot(w, exId, fallback, slot, targetUnit, catalogue)
    if (entry && workSets(entry).length) {
      const from = entryUnit(entry, w, targetUnit)
      out.push({
        d: w.d,
        ...readSession(entry, fallback, w, targetUnit, catalogue),
        target: targetIn(entry.target || null, from, targetUnit),
        plan: planIn(entry.plan || null, from, targetUnit),
      })
    }
  })
  return out
}

/** @param {SessionReading[]} sessions @returns {number} */
export function stallCount(sessions) {
  let n = 0
  for (let i = sessions.length - 1; i >= 0; i--) {
    if (sessions[i].ok) break
    n++
  }
  return n
}

/** @param {SessionReading} last @param {Partial<Target>} cfg @returns {number} */
function workingLoad(last, cfg) {
  return last.weight ?? last.plan?.weight ?? cfg.weight ?? 0
}

/**
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, sessions: SessionReading[], last: SessionReading, deloadAt: number }} args
 * @returns {Judgement}
 */
function timePrescription({ policy, cfg, inc, sessions, last, deloadAt }) {
  if (timeHit(last, cfg)) {
    const base = Math.max(sessionSeconds(last, cfg), weakestPerformed(last))
    const sec = round1(base + inc)
    return judgement({ policy, kind: 'up', sec, why: ['Held every set for the full time — target up by {0}s.', inc] }, { step: round1(sec - base) })
  }
  const prev = sessions.length >= 2 ? sessions[sessions.length - 2] : null
  /** @param {number} sec */
  const progressTo = sec => (prev ? Math.max(0, sec - timeAim(prev, cfg, inc)) : 0)
  const start = runStart(sessions, s => sessionSeconds(s, cfg))
  const noProgress = timeNoProgress(sessions, start, cfg, inc)
  const weak = weakestPerformed(last)
  const base = weak > 0 ? weak : sessionSeconds(last, cfg)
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
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, last: SessionReading }} args
 * @returns {Judgement}
 */
function loadlessPrescription({ policy, cfg, last }) {
  const prescribed = prescribedReps(last, cfg)
  const planSets = positive(last.plan?.sets)
  const baseSets = cfg.sets == null ? null : Math.max(1, cfg.sets)
  const workingSets = Math.max(1, planSets ?? baseSets ?? last.count ?? 1)
  const carrySets = planSets != null ? { sets: workingSets } : {}
  const hit = prescribed > 0 && last.enough && last.low >= prescribed
  if (!hit) return judgement({ policy, kind: 'hold', weight: 0, reps: Math.max(1, prescribed), ...carrySets, why: ['Bodyweight — same target again until every set is clean.'] })
  const goal = Math.max(prescribed, last.low || 0)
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

/** @param {SessionReading} session @param {number} bottom @returns {boolean} */
const belowRange = (session, bottom) => !!session.firstPerformed && (session.reps?.[0] || 0) < bottom

/**
 * A Drop from a heavier Run back to this weight, where the Run before it ended in a Hit (ADR 0033).
 * @param {SessionReading[]} sessions
 * @param {number} start
 * @param {(s: SessionReading) => number} load
 * @param {number} bottom
 * @returns {boolean}
 */
function bouncedBack(sessions, start, load, bottom) {
  if (start < 2) return false
  const w = load(sessions[start])
  if (!belowRange(sessions[start - 1], bottom)) return false
  const above = runStart(sessions.slice(0, start), load)
  if (above < 1 || !(load(sessions[above]) > w)) return false
  const before = sessions[above - 1]
  return load(before) === w && !!before.ok
}

/**
 * @param {{ policy: ProgressionPolicy, cfg: Partial<Target>, inc: number, unit: Unit, sessions: SessionReading[], last: SessionReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function doublePrescription({ policy, cfg, inc, unit, sessions, last, deloadAt, w }) {
  const top = Math.max(1, positive(cfg.reps) ?? (last.goal || 10))
  const cfgMin = positive(cfg.repsMin)
  const bottom = cfgMin != null ? Math.min(cfgMin, top) : Math.max(1, top - 2)
  const step = repStep(cfg)
  const range = { top, bottom, step }
  /** @param {SessionReading} s */
  const load = s => loadOf(s, cfg.weight)
  const start = runStart(sessions, load)
  if (last.ok) {
    if (bouncedBack(sessions, start, load, bottom) && sessions.slice(start).filter(s => s.ok).length < 2) {
      return judgement({ policy, kind: 'hold', weight: w, reps: top, why: ['Top again: one more time at this weight before adding {0} {1}, since the last jump was too big.', inc, unit] })
    }
    const nextW = round1(w + inc)
    return judgement({ policy, kind: 'up', weight: nextW, reps: bottom, why: ['Top of the rep range in every set — {0} {1} more, back to {2} reps.', inc, unit, bottom] }, { step: round1(nextW - w) })
  }

  const drop = belowRange(last, bottom)
  const noProgress = doubleNoProgress(sessions, start, range)
  if (!drop && noProgress < deloadAt) {
    const aim = aimUp(range, last.low)
    // Rep progress is measured against the previous session only when it was at the same load.
    const prev = sessions.length >= 2 ? sessions[sessions.length - 2] : null
    const progress = prev && load(prev) === load(last) ? Math.max(0, aim - aimUp(range, prev.low)) : 0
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
 * @param {{ policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, sessions: SessionReading[], last: SessionReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function linearPrescription({ policy, inc, unit, cfg, sessions, last, deloadAt, w }) {
  const stalls = stallCount(linearRun(sessions, last, cfg))
  if (last.ok) {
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
 * @param {{ policy: ProgressionPolicy, inc: number, unit: Unit, cfg: Partial<Target>, sessions: SessionReading[], last: SessionReading, deloadAt: number, w: number }} args
 * @returns {Judgement}
 */
function greyskullPrescription({ policy, inc, unit, cfg, sessions, last, deloadAt, w }) {
  const stalls = stallCount(sessions)
  if (last.ok) {
    const dbl = last.goal > 0 && (last.amrap ?? 0) >= last.goal * 2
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
 * the step and progress the policy decided it on. The Prospective Prescription reads this, so the
 * Milestone cue never derives a second judgement (ADR 0018, 0037).
 * @param {Partial<Profile>} S
 * @param {Target} cfg
 * @param {Routine | null | undefined} [routine]
 * @param {Slot} [slot]
 * @returns {Judgement}
 */
export function judgeNextPrescription(S, cfg, routine, slot) {
  const catalogue = catalogueOf(S.customEx)
  const mode = modeOf(cfg, catalogue)
  const policy = policyFor(cfg, routine, mode)
  const unit = S.unit || 'kg'
  const inc = positive(cfg.inc) ?? (mode === 'time' ? DEFAULT_SEC_INCREMENT : defaultIncrement(cfg.id ?? '', unit, catalogue))
  if (policy === 'off') return judgement({ policy, kind: 'off' })

  const logged = cfg.id ? sessionsFor(S, cfg.id, cfg, slot) : []
  const sessions = logged.filter(s => inStream(s, cfg, mode, catalogue))
  const last = sessions[sessions.length - 1]
  if (!last) {
    const everLogged = (S.workouts || []).some(w => (w.entries || []).some(e => e.id === cfg.id && workSets(e).length))
    const why = everLogged ? 'New target. This session sets the baseline.' : 'Nothing logged yet — this session sets the baseline.'
    return judgement({ policy, kind: 'first', why: [why] })
  }

  const deloadAt = DELOAD_AFTER[policy] || 3
  if (mode === 'time') return timePrescription({ policy, inc, cfg, sessions, last, deloadAt })

  const w = workingLoad(last, cfg)
  if (w <= 0) return loadlessPrescription({ policy, cfg, last })
  if (policy === 'double') return doublePrescription({ policy, inc, unit, cfg, sessions, last, deloadAt, w })
  if (policy === 'greyskull') return greyskullPrescription({ policy, inc, unit, cfg, sessions, last, deloadAt, w })
  return linearPrescription({ policy, inc, unit, cfg, sessions, last, deloadAt, w })
}

/**
 * Derive the next Prescription for `cfg` in `routine` from the Profile's log.
 * @param {Partial<Profile>} S
 * @param {Target} cfg
 * @param {Routine | null | undefined} [routine]
 * @param {Slot} [slot]
 * @returns {Prescription}
 */
export function nextPrescription(S, cfg, routine, slot) {
  return judgeNextPrescription(S, cfg, routine, slot).prescription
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
    if (p.weight != null) o.w = p.weight
    if (p.reps != null) o.r = p.reps
    if (p.sec != null) o.sec = p.sec
    return o
  })
  const workRows = out.filter(isWorkSet)
  if (p.sets != null && p.sets > workRows.length) {
    if (!workRows.length) return out
    const seed = workRows[workRows.length - 1]
    const seedMode = modeForSet(seed, {})
    while (out.filter(isWorkSet).length < p.sets) out.push(makeRow(seedMode, {}, { prev: seed }))
  }
  return out
}

/**
 * The part of one Entry's Prospective Prescription reading the Milestone cue reads: the policy's
 * judgement, the unit it is stated in, and the Entry's own session reading.
 * @typedef {Judgement & { unit: Unit, judged: SessionReading, routineId?: string | null }} PolicyReading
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

/** @param {SetRow} setRow @param {string} key @returns {unknown} */
function legacySetField(setRow, key) {
  return key in setRow ? /** @type {Record<string, unknown>} */ (setRow)[key] : undefined
}

/**
 * Evaluate whether a completed work set achieved a progression milestone.
 *
 * @param {Entry} entry - Active workout entry containing `{ target, sets, plan?, id? }`.
 * @param {number} setIdx - Zero-based index of the set in `entry.sets`.
 * @param {{ state?: Profile | null, reading?: PolicyReading | null }} [context] - This Entry's reading from the Prospective Prescription seam. The policy and the judgement come from that reading, never from a second Active stub.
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
  if (policy === 'off') return null

  const target = entry.target || {}
  const verdictOf = () => verdict

  const workRows = entry.sets.filter(isWorkSet)
  const plannedCount = plannedSetCount(entry, target, workRows.length)
  const workIdx = workRows.indexOf(setRow)
  const targetReps = prescribedReps(entry, target)
  const legacySetReps = legacySetField(setRow, 'reps')
  const legacySetSec = legacySetField(setRow, 'seconds')

  if (policy === 'linear') {
    if (targetReps <= 0) return null

    const reps = Number(setRow.r ?? legacySetReps) || 0
    if (reps < targetReps) return null

    if (workIdx === plannedCount - 1) {
      const unlocked = unlockedCue(verdictOf(), { reps, targetReps })
      if (unlocked) return unlocked
    }

    return {
      kind: 'hit',
      label: t('{0}/{1} reps', reps, targetReps),
      reps,
      targetReps
    }
  }

  if (policy === 'time') {
    const targetSec = prescribedSeconds(entry) || 0
    if (targetSec <= 0) return null

    const sec = Number(setRow.sec ?? legacySetSec) || 0

    if (workIdx === plannedCount - 1) {
      const { prescription: p, progress, step } = verdictOf()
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

  if (policy === 'double') {
    if (targetReps <= 0) return null

    const reps = Number(setRow.r ?? legacySetReps) || 0

    if (workIdx >= 0 && workIdx < plannedCount - 1 && reps >= targetReps) {
      return {
        kind: 'hit',
        label: t('{0}/{1} reps · On track', reps, targetReps),
        reps,
        targetReps
      }
    }

    if (workIdx === plannedCount - 1) {
      const verdict = verdictOf()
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
      if (reps >= targetReps) {
        return {
          kind: 'hit',
          label: t('{0}/{1} reps', reps, targetReps),
          reps,
          targetReps
        }
      }
    }

    if (workIdx >= plannedCount && reps >= targetReps) {
      return {
        kind: 'hit',
        label: t('{0}/{1} reps', reps, targetReps),
        reps,
        targetReps
      }
    }

    return null
  }

  if (policy === 'greyskull') {
    if (targetReps <= 0) return null

    const reps = Number(setRow.r ?? legacySetReps) || 0

    const isAMRAP = workIdx === plannedCount - 1

    if (isAMRAP) {
      const verdict = verdictOf()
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
      if (reps >= targetReps && verdict.judged.ok) {
        return {
          kind: 'hit',
          label: t('{0}/{1} reps', reps, targetReps),
          reps,
          targetReps
        }
      }
      return null
    }

    if (reps >= targetReps) {
      return {
        kind: 'hit',
        label: t('{0}/{1} reps', reps, targetReps),
        reps,
        targetReps
      }
    }

    return null
  }

  return null
}

/**
 * Maps a Prescription kind (up, down, deload, hold, first, off) to an icon name.
 *
 * @param {PrescriptionKind | Prescription | PrescriptionRecord | string} kindOrPlan Prescription kind string or prescription object.
 * @param {{ policy?: ProgressionPolicy, reps?: number, workoutView?: boolean }} [options] Optional { policy, reps, workoutView }.
 * @returns {string} Icon identifier.
 */
export function prescriptionIcon(kindOrPlan, options = {}) {
  const plan = typeof kindOrPlan === 'object' && kindOrPlan ? /** @type {Partial<Prescription>} */ (kindOrPlan) : null
  const kind = plan ? plan.kind : kindOrPlan
  if (kind === 'up') return 'arrowUp'
  if (kind === 'deload') return 'info'
  if (kind === 'down') return 'arrowDown'
  if (options.workoutView) return 'lightbulb'
  const policy = options.policy ?? plan?.policy
  const reps = options.reps ?? plan?.reps
  if (kind === 'first' || (kind === 'hold' && policy === 'double' && reps != null)) return 'target'
  return 'check'
}

/**
 * Maps a Prescription kind or object to its CSS presentation class ('up' or empty string).
 *
 * @param {PrescriptionKind | Prescription | PrescriptionRecord | string | null | undefined} kindOrPlan Prescription kind string or prescription object.
 * @returns {string} Presentation class ('up' or '').
 */
export function prescriptionStyle(kindOrPlan) {
  const kind = typeof kindOrPlan === 'object' && kindOrPlan !== null ? kindOrPlan.kind : kindOrPlan
  return kind === 'up' ? 'up' : ''
}

/** @typedef {import('./types.js').ProspectiveReadingLike & { judged: ReturnType<typeof readSession> }} ProspectiveReadingLike */

/**
 * Evaluate a completed Entry against the one Prospective Prescription reading, returning a
 * progression descriptor. No as-if-finished Workout, fixed future date, placeholder id or second
 * Prescription judgement is constructed here (ADR 0037).
 *
 * @param {Entry} entry Completed workout entry.
 * @param {Partial<Profile> | null | undefined} state Store state S.
 * @param {ProspectiveReadingLike} reading - This Entry's reading from the one seam.
 * @returns {ProgressionDescriptor | null} Progression descriptor or null if no performed work sets.
 */
export function evaluateSessionProgression(entry, state, reading) {
  if (!entry || doneWorkSets(entry).length <= 0) return null
  if (!reading) throw new TypeError('evaluateSessionProgression requires a Prospective Prescription reading')

  const { prescription: p, cfg, unit, judged } = reading
  const routineId = reading.routineId
  const routine = (routineId ? state?.routines?.find(r => r.id === routineId) : null) || null
  const catalogue = catalogueOf(state?.customEx)
  const exName = catalogue.get(entry.id)?.n || entry.id
  const policy = p.policy || policyFor(cfg, routine, modeOf(cfg, catalogue))
  const policyName = POLICY_NAME[policy] || policy

  const oldWeight = judged.weight ?? entry.target?.weight ?? 0
  const isLoadless = (p.weight === 0) || (oldWeight <= 0 && isBw(cfg, catalogue)) || (p.weight == null && isBw(cfg, catalogue))

  let text = ''

  if (p.kind === 'up') {
    if (!isLoadless && p.weight != null && p.weight > 0) {
      const delta = Math.round((p.weight - oldWeight) * 10) / 10
      const deltaStr = delta > 0 ? ` (${fmtSigned(delta)} ${unit})` : ''
      text = `${fmtNum(oldWeight)} ${unit} → ${fmtNum(p.weight)} ${unit}${deltaStr}`
    } else if (p.sec != null) {
      const oldSec = entry.target?.sec || 0
      const deltaSec = p.sec - oldSec
      const deltaStr = deltaSec > 0 ? ` (${fmtSigned(deltaSec)}s)` : ''
      text = `${oldSec}s → ${p.sec}s${deltaStr}`
    } else if (p.sets != null) {
      text = t('{0} sets ({1} set)', p.sets, fmtSigned(1))
    } else if (p.reps != null) {
      text = t('Aim for {0} reps', p.reps)
    } else {
      text = t('Progress earned')
    }
  } else if (p.kind === 'deload') {
    if (p.sec != null) {
      text = t('Deload to {0}s', p.sec)
    } else if (policy === 'double' && p.reps != null) {
      text = t('Deload to {0} {1}, back to {2} reps', fmtNum(Number(p.weight) || 0), unit, p.reps)
    } else if (p.weight != null) {
      text = t('Deload to {0} {1}', fmtNum(p.weight), unit)
    } else {
      text = t('Deload to reset and rebuild')
    }
  } else if (p.kind === 'down') {
    text = t('Drop {0} {1}, back to {2} reps', Number(p.by) || 0, unit, Number(p.reps) || 0)
  } else if (p.kind === 'hold') {
    if (policy === 'double' && p.reps != null) {
      const wVal = p.weight ?? oldWeight
      if (wVal > 0 && !isLoadless) {
        text = t('Aim for {0} reps at {1} {2}', p.reps, fmtNum(wVal), unit)
      } else {
        text = t('Aim for {0} reps', p.reps)
      }
    } else if (p.sec != null) {
      text = t('Hold at {0}s to solidify volume', p.sec)
    } else if (isLoadless && p.reps != null) {
      text = t('Hold at {0} reps to solidify volume', p.reps)
    } else if (oldWeight <= 0 && p.reps != null) {
      text = t('Hold at {0} reps to solidify volume', p.reps)
    } else {
      const wVal = p.weight ?? oldWeight
      text = t('Hold at {0} {1} to solidify volume', fmtNum(wVal), unit)
    }
  } else if (p.kind === 'first') {
    text = t('First session baseline')
  } else {
    text = t('Targets stay where you set them')
  }

  const iconName = prescriptionIcon(p.kind, { policy, reps: p.reps })
  const label = text
  const ariaLabel = `${exName}: ${policyName}, ${text}`

  return {
    id: entry.id,
    d: reading.d ?? null,
    exName,
    policy,
    policyName,
    kind: p.kind,
    weight: p.weight,
    reps: p.reps,
    sec: p.sec,
    sets: p.sets,
    why: p.why,
    label,
    text,
    iconName,
    ariaLabel,
  }
}

/**
 * Derives progression descriptors for all trained exercises in a completed workout from the one
 * Prospective Prescription reading. The finished Workout is recognised by id, never appended as a
 * second stand-in (ADR 0037).
 *
 * @param {Workout | null | undefined} workout Completed workout.
 * @param {Partial<Profile> | null | undefined} state Store state S.
 * @param {{ items: readonly ProspectiveReadingLike[] }} prospective - The shared reading of this `workout`: `items[i]` reads `entries[i]`.
 * @returns {Array<ProgressionDescriptor & { entryIdx: number }>} One descriptor per trained Entry, with its position in `workout.entries`.
 */
export function sessionProgressionItems(workout, state, prospective) {
  if (!workout?.entries) return []
  if (!prospective?.items) throw new TypeError('sessionProgressionItems requires a Prospective Prescription reading')

  /** @type {Array<ProgressionDescriptor & { entryIdx: number }>} */
  const summary = []
  workout.entries.forEach((entry, i) => {
    if (doneWorkSets(entry).length <= 0) return
    const item = evaluateSessionProgression(entry, state, prospective.items[i])
    // The exercise id can repeat, so the position is what tells two rows apart.
    if (item) summary.push({ ...item, entryIdx: i })
  })
  return summary
}
