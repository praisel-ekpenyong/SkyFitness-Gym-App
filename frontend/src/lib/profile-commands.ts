import { PROFILE_CLEAN, isReminderPatch } from './profile/fields.ts'
import { assertProfileInvariants, finishedWorkoutSnapshots } from './profile/invariants.ts'
import { isCleanCustomExercise, isCleanRoutine, isGoodWeighIn } from './profile/normalize.ts'
import { deleteWorkout } from './profile/workouts.ts'
import { correctWorkout } from './correct-workout.ts'
import type { SetCorrection } from './correct-workout.ts'
import { logPastWorkout } from './past-workout.ts'
import { setReminder } from './reminder-days.ts'
import { round1, switchUnit } from './units.ts'
import { deleteWeighIn, recordWeighIn } from './bodyweight.ts'
import { hasOnlyGoodRows, mergeImport } from './import-csv.ts'
import { deleteCustomEx, isUsedByActiveWorkout, keepNameInLog, toggleFavorite, upsertCustomEx } from './catalogue-writes.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { assignWeekday, isDayKey, isSchedulable, isWeekday, isWeekEntry, REST, routineIdsOf, setDayOverride } from './schedule.ts'
import { applyStarterPlan } from './starter.ts'
import { applyHypertrophyPlan } from './plans/hypertrophy-5day.ts'
import { mergePlan } from './plan-share.ts'
import { clearVolumeRanges, setVolumeRange, switchTrainingStyle, TRAINING_STYLES, isExactRangeEdit } from './volume-ranges.ts'
import { cloneProfile } from './profile/plain.ts'
import { DEV } from './env.ts'
import type { ActiveWorkout, Profile, Reminder, TrainingStyle, Unit } from './types.ts'

const SETTABLE = [
  'restSec', 'keepAwake', 'askWeighIn', 'sound', 'effort', 'theme', 'body', 'accent', 'gifSize',
  'displayName', 'sex', 'birthYear', 'targetW', 'lastExport',
] as const
type SettableField = typeof SETTABLE[number]
export type FieldChange = { [F in SettableField]: { field: F, value: Profile[F] } }[SettableField]

const PLANS = { starter: applyStarterPlan, hypertrophy: applyHypertrophyPlan }

interface CommandFields {
  setField: FieldChange
  switchUnit: { unit: Unit }
  setReminder: { patch: Partial<Reminder>, tz: string }
  recordWeighIn: { date: string, weight: number, t: number }
  deleteWeighIn: { date: string }
  deleteWorkout: { id: string }
  correctWorkout: { id: string, corrections: SetCorrection[] }
  logPastWorkout: { workout: ActiveWorkout }
  importHistory: { parsed: Parameters<typeof mergeImport>[1] }
  toggleFavorite: { id: string }
  saveCustomExercise: { id: string | null, name: string, tg?: string, sm?: string[] | string, desc?: string }
  deleteCustomExercise: { id: string }
  setDayOverride: { iso: string, value: string }
  assignWeekday: { day: number, value: string }
  loadPlan: { plan: keyof typeof PLANS }
  importPlan: { bundle: Parameters<typeof mergePlan>[1], schedule: boolean }
  setVolumeRange: { slug: string, range: [number, number] }
  clearVolumeRanges: unknown
  switchTrainingStyle: { style: TrainingStyle }
}
export type CommandType = keyof CommandFields
export type CommandOf<K extends CommandType> = { type: K } & CommandFields[K]
export type ProfileCommand = { [K in CommandType]: CommandOf<K> }[CommandType]
type Refused = { ok: false }
interface ResultOverrides {
  importHistory: { ok: true, added: number, skipped: number } | Refused
  saveCustomExercise: { ok: true, id: string } | Refused
  deleteCustomExercise: { ok: true } | { ok: false, reason: 'active' | 'gone' }
}
export type ProfileResult<K extends CommandType = CommandType> = K extends keyof ResultOverrides ? ResultOverrides[K] : { ok: boolean }
type Outcome<K extends CommandType> = K extends keyof ResultOverrides ? false | ResultOverrides[K] : boolean

const COMMANDS: { [K in CommandType]: (S: Profile, command: CommandOf<K>, now: number) => Outcome<K> } = {
  setField(S, { field, value }, now) {
    if (!SETTABLE.includes(field) || PROFILE_CLEAN[field](value, now) !== value) return false
    Object.assign(S, { [field]: value })
    return true
  },
  switchUnit: (S, { unit }) => PROFILE_CLEAN.unit(unit) === unit && switchUnit(S, unit),
  setReminder(S, { patch, tz }) {
    if (!isReminderPatch(patch, tz)) return false
    setReminder(S, patch, tz)
    return true
  },
  recordWeighIn(S, { date, weight, t }) {
    if (!isGoodWeighIn({ date, weight }) || !isGoodWeighIn({ date, weight: round1(weight) })) return false
    recordWeighIn(S, { date, weight, t })
    return true
  },
  deleteWeighIn: (S, { date }) => deleteWeighIn(S, date) > 0,
  deleteWorkout: (S, { id }) => deleteWorkout(S, id),
  correctWorkout: (S, { id, corrections }) => correctWorkout(S, id, corrections),
  logPastWorkout: (S, { workout }, now) => logPastWorkout(S, workout, now),
  importHistory: (S, { parsed }) => hasOnlyGoodRows(parsed) && { ok: true, ...mergeImport(S, parsed) },
  toggleFavorite(S, { id }) {
    if (!S.favorites?.includes(id) && !(typeof id === 'string' && catalogueOfProfile(S).has(id))) return false
    toggleFavorite(S, id)
    return true
  },
  saveCustomExercise(S, { id, name, tg, sm, desc }) {
    if (id && !S.customEx?.some(x => x.id === id)) return false
    const saved = upsertCustomEx(S, { id: id ?? undefined, name, tg, sm, desc }, isCleanCustomExercise)
    return saved !== null && { ok: true, id: saved }
  },
  deleteCustomExercise(S, { id }) {
    const ex = S.customEx?.find(x => x.id === id)
    if (!ex) return { ok: false, reason: 'gone' }
    return deleteCustomEx(S, ex).ok ? { ok: true } : { ok: false, reason: 'active' }
  },
  setDayOverride(S, { iso, value }) {
    if (!isDayKey(iso) || (value && !isSchedulable(S, value))) return false
    setDayOverride(S, iso, value)
    return true
  },
  assignWeekday(S, { day, value }) {
    if (!isWeekday(day) || (value && (value === REST || !isWeekEntry(String(day), value, routineIdsOf(S))))) return false
    assignWeekday(S, day, value)
    return true
  },
  loadPlan(S, { plan }) {
    if (!Object.hasOwn(PLANS, plan)) return false
    PLANS[plan](S)
    return true
  },
  importPlan(S, { bundle, schedule }) {
    if (!bundle.routines.every(isCleanRoutine) || !bundle.customEx.every(isCleanCustomExercise)) return false
    const routineIds = new Set(bundle.routines.map(r => r.id))
    if (!Object.entries(bundle.week).every(([day, id]) => isWeekEntry(day, id, routineIds))) return false
    mergePlan(S, bundle, { schedule })
    return true
  },
  setVolumeRange(S, { slug, range }) {
    if (!isExactRangeEdit(slug, range)) return false
    setVolumeRange(S, slug, range)
    return true
  },
  clearVolumeRanges(S) {
    clearVolumeRanges(S)
    return true
  },
  switchTrainingStyle(S, { style }) {
    if (!TRAINING_STYLES.includes(style)) return false
    switchTrainingStyle(S, style)
    return true
  },
}

function snapshotsWithNameKept(S: Profile, id: string): string[] {
  const ex = S.customEx?.find(x => x.id === id)
  if (!ex || isUsedByActiveWorkout(S, id)) return finishedWorkoutSnapshots(S)
  const after = { ...S, workouts: cloneProfile(S.workouts) }
  keepNameInLog(after, ex)
  return finishedWorkoutSnapshots(after)
}

function untouchedWorkouts(S: Profile, command: ProfileCommand): string[] {
  if (command.type === 'switchUnit') return []
  if (command.type === 'deleteCustomExercise') return snapshotsWithNameKept(S, command.id)
  const named = command.type === 'deleteWorkout' || command.type === 'correctWorkout' ? command.id : null
  return finishedWorkoutSnapshots({ ...S, workouts: (S.workouts || []).filter(w => w.id !== named) })
}

const run = <K extends CommandType>(S: Profile, command: CommandOf<K>, now: number): Outcome<K> => COMMANDS[command.type](S, command, now)

export function actProfile<K extends CommandType>(S: Profile, command: CommandOf<K>, now: number): ProfileResult<K>
export function actProfile(S: Profile, command: ProfileCommand, now: number): { ok: boolean } {
  if (!Object.hasOwn(COMMANDS, command?.type)) throw new Error(`Unknown Profile command: ${command?.type}`)
  const finished = DEV ? untouchedWorkouts(S, command) : []
  const out = run(S, command, now)
  const res = typeof out === 'boolean' ? { ok: out } : out
  if (DEV) assertProfileInvariants(S, { finished, effects: [] })
  return res
}
