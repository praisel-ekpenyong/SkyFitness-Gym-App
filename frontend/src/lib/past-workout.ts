import { buildCompletedWorkout } from './active-finish.ts'
import { buildActiveEntry, createActiveWorkout } from './active-session.ts'
import { weighIns } from './bodyweight.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { exerciseMuscleSnapshot } from './muscles.ts'
import { isoOf, parseDay } from './dates.ts'
import { isDayKey } from './schedule.ts'
import { isCleanSet } from './profile/repair.ts'
import { sortWorkouts } from './profile/workouts.ts'
import { liveActive } from './session-progress.ts'
import { isPerformed, isWorkSet } from './set-row.ts'
import { profileUnit } from './units.ts'
import { weightDoubt } from './weight-doubt.ts'
import type { activeEntriesView } from './active-workout.ts'
import type { ActiveWorkout, Entry, Profile, Target } from './types.ts'

const before = (S: Profile, date: string): Profile => ({ ...S, workouts: S.workouts.filter(w => w.date < date), active: null })

const setDone = (entry: Entry, done: boolean) => { entry.sets = entry.sets.map(s => ({ ...s, done })) }

export function pastProfile(S: Profile, date: string, routineId: string | null, now: number): Profile {
  const then = before(S, date)
  const bw = weighIns(S).findLast(b => b.date <= date)?.weight ?? null
  const active = createActiveWorkout(then, routineId, bw, { repeatReps: true })
  for (const entry of active.entries) setDone(entry, true)
  const start = date === isoOf(new Date(now)) ? now : parseDay(date).getTime()
  return { ...then, active: { ...active, date, start } }
}

export function setExerciseDone(past: Profile, entry: number, done: boolean) {
  setDone(liveActive(past).entries[entry], done)
}

export function addPastExercise(past: Profile, exId: string, target: Partial<Target>) {
  const active = liveActive(past)
  const entry = buildActiveEntry({ ...past, active: { ...active, routineId: null } }, exId, target)
  setDone(entry, true)
  active.entries = [...active.entries, entry]
}

export function firstWithoutWeight(views: ReturnType<typeof activeEntriesView>, accepted: ReadonlySet<number>): number {
  return views.findIndex((view, i) => {
    if (accepted.has(i)) return false
    const at = view.entry.sets.findIndex(s => isWorkSet(s) && isPerformed(s) && !s.weight)
    const open = view.entry.sets.map(s => ({ ...s, done: false }))
    return at >= 0 && weightDoubt({ ...view, entry: { ...view.entry, sets: open } }, at)?.kind === 'missing'
  })
}

export function fillWeight(past: Profile, entry: number, weight: number) {
  const target = liveActive(past).entries[entry]
  target.sets = target.sets.map(s => (isWorkSet(s) && !s.weight ? { ...s, weight } : s))
}

export function logPastWorkout(S: Profile, past: ActiveWorkout, now: number): boolean {
  const { date, entries } = past
  if (!isDayKey(date) || date > isoOf(new Date(now)) || S.workouts.some(w => w.id === past.id)) return false
  const catalogue = catalogueOfProfile(S)
  if (!entries.every(e => catalogue.has(e.id) && e.sets.every(isCleanSet)) || !entries.some(e => e.sets.some(isPerformed))) return false
  const workout = buildCompletedWorkout(past, {
    end: null, unit: profileUnit(S), profile: before(S, date),
    snapshotFor: entry => { const ex = catalogue.get(entry.id); return ex?.custom ? exerciseMuscleSnapshot(ex) : null },
  })
  S.workouts = sortWorkouts([...S.workouts, workout])
  return true
}
