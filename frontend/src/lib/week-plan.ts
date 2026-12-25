import { isTrainedWorkout, routineReading, weekReading } from './schedule.ts'

import type { Profile, Workout } from './types.ts'

type DayReading = ReturnType<typeof weekReading>['days'][number]
interface WeekLine { day: DayReading, workout: Workout | null, insteadOf: string | null }
interface WeekPlan { lines: WeekLine[], rest: string[], done: number, target: number, extra: number, missed: ReadonlySet<string> }

const inRoutine = (day: DayReading) => (w: Workout) => w.routineId === day.routine?.id

const trainedOnly = (days: DayReading[]): DayReading[] => days.map(day => {
  const workouts = day.workouts.filter(isTrainedWorkout)
  return workouts.length === day.workouts.length ? day : { ...day, workouts }
})

function movedByOverride(days: DayReading[], today: string): Set<string> {
  const moved = new Set<string>()
  for (const day of days) {
    if (!day.overridden || !day.routine) continue
    const from = days.find(d => d.iso < day.iso && d.iso < today && !d.workouts.length && !moved.has(d.iso) && d.routine?.id === day.routine?.id)
    if (from) moved.add(from.iso)
  }
  return moved
}

function settle(days: DayReading[], today: string): { claimed: Set<Workout>, open: DayReading[] } {
  const moved = movedByOverride(days, today)
  const claimed = new Set<Workout>()
  const all = days.flatMap(day => day.workouts)
  const claim = (from: Workout[], fits: (w: Workout) => boolean = () => true) => {
    const found = from.find(w => !claimed.has(w) && fits(w))
    if (found) claimed.add(found)
    return !!found
  }
  const slots = days.filter(day => day.routine && !moved.has(day.iso))
  const open = slots
    .filter(day => !claim(day.workouts, inRoutine(day)))
    .filter(day => !claim(day.overridden ? all.filter(w => w.date > day.iso) : all, inRoutine(day)))
    .filter(day => !claim(day.workouts) && !day.workouts.length)
  return { claimed, open }
}

function insteadOf(S: Profile, day: DayReading, workout: Workout | null): string | null {
  if (!day.overridden || !day.routine || (workout && !inRoutine(day)(workout))) return null
  const { weeklyRoutine } = routineReading(S, day.iso)
  return weeklyRoutine && weeklyRoutine.id !== day.routine.id ? weeklyRoutine.name : null
}

export function withoutMoved(week: DayReading[], today: string): DayReading[] {
  const days = trainedOnly(week)
  const { open } = settle(days, today)
  return days.map(day => (day.routine && !day.workouts.length && !open.includes(day) ? { ...day, routine: null, status: 'none', overridden: false } : day))
}

export function weekPlan(S: Profile, week: DayReading[], today: string): WeekPlan {
  const days = trainedOnly(week)
  const { claimed, open } = settle(days, today)
  const planned = new Set(S.routines.map(r => r.id))
  const started = S.workouts.filter(w => w.routineId && planned.has(w.routineId)).map(w => w.date).toSorted()[0]
  const line = (day: DayReading, workout: Workout | null): WeekLine => ({ day, workout, insteadOf: insteadOf(S, day, workout) })
  return {
    lines: days.flatMap(day => (open.includes(day) ? [line(day, null)] : day.workouts.map(w => line(day, w)))),
    rest: days.filter(day => !day.workouts.length && !open.includes(day)).map(day => day.iso),
    done: claimed.size,
    target: claimed.size + open.length,
    extra: days.flatMap(day => day.workouts).length - claimed.size,
    missed: new Set(open.filter(day => day.iso < today && started && started < day.iso).map(day => day.iso)),
  }
}
