import { isTrainedWorkout, weekReading } from './schedule.ts'

import type { Profile, Routine, Workout } from './types.ts'

type DayReading = ReturnType<typeof weekReading>['days'][number]
interface WeekLine { day: DayReading, workout: Workout | null, insteadOf: string | null }
interface WeekPlan { lines: WeekLine[], rest: string[], done: number, target: number, extra: number, missed: ReadonlySet<string> }

const ofRoutine = (routine: Routine | null) => (w: Workout) => w.routineId === routine?.id

const inRoutine = (day: DayReading) => ofRoutine(day.routine)

const trainedOnly = (days: DayReading[]): DayReading[] => days.map(day => {
  const workouts = day.workouts.filter(isTrainedWorkout)
  return workouts.length === day.workouts.length ? day : { ...day, workouts }
})

interface Settled { target: number, claimed: Set<Workout>, open: DayReading[], displaced: DayReading[] }

const sameRoutine = (a: DayReading, b: DayReading) => a.routine?.id === b.routine?.id

function claimDays(days: DayReading[], moved: ReadonlySet<string>, replaced: DayReading[] = []): Settled {
  const claimed = new Set<Workout>()
  const all = days.flatMap(day => day.workouts)
  const claim = (from: Workout[], fits: (w: Workout) => boolean = () => true) => {
    const found = from.find(w => !claimed.has(w) && fits(w))
    if (found) claimed.add(found)
    return !!found
  }
  const slots = days.filter(day => day.routine && !moved.has(day.iso))
  const unfilled = slots
    .filter(day => !claim(day.workouts, inRoutine(day)))
    .filter(day => !claim(day.overridden ? all.filter(w => w.date > day.iso) : all, inRoutine(day)))
  const kept = replaced.filter(day => claim(all, ofRoutine(day.weeklyRoutine)))
  const left = unfilled.filter(day => !claim(day.workouts))
  return { target: slots.length + kept.length, claimed, open: left.filter(day => !day.workouts.length), displaced: left.filter(day => day.workouts.length) }
}

function dayMovedLater(day: DayReading, days: DayReading[], moved: ReadonlySet<string>): DayReading | undefined {
  return days.find(d => d.iso < day.iso && !moved.has(d.iso) && sameRoutine(d, day))
}

function dayMovedEarlier(day: DayReading, days: DayReading[], moved: ReadonlySet<string>): DayReading | undefined {
  const next = days.find(d => d.iso > day.iso && !d.overridden && !moved.has(d.iso) && sameRoutine(d, day))
  const trained = next && days.some(d => d.iso >= day.iso && d.iso < next.iso && d.workouts.some(inRoutine(day)))
  return trained ? next : undefined
}

function replacedDays(days: DayReading[], swaps: DayReading[]): DayReading[] {
  const replaced = days.filter(day => day.swapped && day.weeklyRoutine)
  for (const swap of swaps) {
    const from = replaced.findIndex(day => day.weeklyRoutine?.id === swap.routine?.id)
    if (from >= 0) replaced.splice(from, 1)
  }
  return replaced
}

function settle(days: DayReading[], today: string): Settled {
  const moved = new Set<string>()
  const move = (from: DayReading | undefined) => {
    if (from) moved.add(from.iso)
    return !from
  }
  const missed = days.filter(d => d.iso < today && !d.workouts.length)
  const unmatched = days
    .filter(day => day.overridden && day.routine)
    .filter(day => move(dayMovedLater(day, missed, moved)))
  const { displaced } = claimDays(days, moved)
  const swaps = unmatched
    .filter(day => move(dayMovedLater(day, displaced, moved)) && day.swapped && move(dayMovedEarlier(day, days, moved)))
  return claimDays(days, moved, replacedDays(days, swaps))
}

function insteadOf(day: DayReading, workout: Workout | null): string | null {
  if (!day.swapped || !day.routine || (workout && !inRoutine(day)(workout))) return null
  return day.weeklyRoutine?.name ?? null
}

export function withoutMoved(week: DayReading[], today: string): DayReading[] {
  const days = trainedOnly(week)
  const { open } = settle(days, today)
  return days.map(day => (day.routine && !day.workouts.length && !open.includes(day) ? { ...day, routine: null, status: 'none', overridden: false, swapped: false } : day))
}

export function weekPlan(S: Profile, week: DayReading[], today: string): WeekPlan {
  const days = trainedOnly(week)
  const { target, claimed, open } = settle(days, today)
  const planned = new Set(S.routines.map(r => r.id))
  const started = S.workouts.filter(w => w.routineId && planned.has(w.routineId)).map(w => w.date).toSorted()[0]
  const line = (day: DayReading, workout: Workout | null): WeekLine => ({ day, workout, insteadOf: insteadOf(day, workout) })
  return {
    lines: days.flatMap(day => (open.includes(day) ? [line(day, null)] : day.workouts.map(w => line(day, w)))),
    rest: days.filter(day => !day.workouts.length && !open.includes(day)).map(day => day.iso),
    done: claimed.size,
    target,
    extra: days.flatMap(day => day.workouts).length - claimed.size,
    missed: new Set(open.filter(day => day.iso < today && started && started < day.iso).map(day => day.iso)),
  }
}
