import { isoOf, mondayOf, parseDay } from './dates.ts'
import { isDayKey, isTrainedWorkout, requireDayKey, routineReading } from './schedule.ts'

import type { Profile, Routine, Workout } from './types.ts'

type DayStatus = 'trained' | 'rescheduled' | 'planned' | 'none'
export interface Freed { routine: Routine, by: 'trained' | 'moved', on: string }
interface PlannedDay { iso: string, workouts: Workout[], logged: Workout[], routine: Routine | null, weeklyRoutine: Routine | null, overridden: boolean, swapped: boolean }
export interface DayReading extends PlannedDay { status: DayStatus, missed: boolean, freed: Freed | null }
interface WeekLine { day: DayReading, workout: Workout | null, insteadOf: string | null }
interface WeekReading { days: DayReading[], today: DayReading, lines: WeekLine[], rest: string[], done: number, target: number, extra: number }

type MaybeProfile = Profile | null | undefined

const ofRoutine = (routine: Routine | null) => (w: Workout) => w.routineId === routine?.id

const inRoutine = (day: PlannedDay) => ofRoutine(day.routine)

const sameRoutine = (a: PlannedDay, b: PlannedDay) => a.routine?.id === b.routine?.id

function workoutsByDate(S: MaybeProfile): Map<string, Workout[]> {
  const byDate: Map<string, Workout[]> = new Map()
  for (const w of Array.isArray(S?.workouts) ? S.workouts : []) {
    if (!w || !isDayKey(w.date)) continue
    const list = byDate.get(w.date)
    if (list) list.push(w)
    else byDate.set(w.date, [w])
  }
  return byDate
}

function plannedDay(S: MaybeProfile, iso: string, logged: Workout[]): PlannedDay {
  const { routine, weeklyRoutine, override } = routineReading(S, iso)
  const overridden = !!override?.applied
  return { iso, workouts: logged.filter(isTrainedWorkout), logged, routine, weeklyRoutine, overridden, swapped: overridden && routine?.id !== weeklyRoutine?.id }
}

function daysFrom(from: string, to: string): string[] {
  const days: string[] = []
  const cur = parseDay(from)
  for (let iso = from; iso <= to; iso = isoOf(cur)) {
    days.push(iso)
    cur.setDate(cur.getDate() + 1)
  }
  return days
}

function sundayOf(monday: string): string {
  const day = parseDay(monday)
  day.setDate(day.getDate() + 6)
  return isoOf(day)
}

interface Claims { target: number, claimed: Set<Workout>, filledBy: Map<string, Workout>, open: PlannedDay[], displaced: PlannedDay[] }

function daysMovedTo(days: PlannedDay[]): Set<PlannedDay> {
  const taken = days.filter(day => day.swapped && day.weeklyRoutine)
  return new Set(days.filter(day => {
    if (!day.swapped) return false
    const from = taken.findIndex(d => d.weeklyRoutine?.id === day.routine?.id)
    if (from >= 0) taken.splice(from, 1)
    return from >= 0
  }))
}

function claimDays(days: PlannedDay[], moved: ReadonlyMap<string, string>, replaced: PlannedDay[]): Claims {
  const claimed = new Set<Workout>()
  const filledBy = new Map<string, Workout>()
  const all = days.flatMap(day => day.workouts)
  const claim = (from: Workout[], fits: (w: Workout) => boolean = () => true) => {
    const found = from.find(w => !claimed.has(w) && fits(w))
    if (found) claimed.add(found)
    return found
  }
  const fill = (day: PlannedDay, from: Workout[]) => {
    const found = claim(from, inRoutine(day))
    if (found) filledBy.set(day.iso, found)
    return !!found
  }
  const slots = days.filter(day => day.routine && !moved.has(day.iso))
  const movedTo = daysMovedTo(days)
  const unfilled = slots
    .filter(day => !fill(day, day.workouts))
    .filter(day => !fill(day, day.overridden && !movedTo.has(day) ? all.filter(w => w.date > day.iso) : all))
  const pickedAgain = days
    .filter(day => day.overridden && !day.swapped && day.routine)
    .filter(day => claim(all.filter(w => w.date < day.iso), inRoutine(day)))
  const left = unfilled.filter(day => !claim(day.workouts))
  const kept = replaced.filter(day => claim(all, ofRoutine(day.weeklyRoutine)))
  return { target: slots.length + pickedAgain.length + kept.length, claimed, filledBy, open: left.filter(day => !day.workouts.length), displaced: left.filter(day => day.workouts.length) }
}

function dayMovedLater(day: PlannedDay, days: PlannedDay[], moved: ReadonlyMap<string, string>): PlannedDay | undefined {
  return days.find(d => d.iso < day.iso && !moved.has(d.iso) && sameRoutine(d, day))
}

function dayMovedEarlier(day: PlannedDay, days: PlannedDay[], isUndone: (d: PlannedDay) => boolean, moved: ReadonlyMap<string, string>): PlannedDay | undefined {
  const next = days.find(d => d.iso > day.iso && !d.overridden && !moved.has(d.iso) && sameRoutine(d, day))
  const trained = next && isUndone(next) && days.some(d => d.iso >= day.iso && d.iso < next.iso && d.workouts.some(inRoutine(day)))
  return trained ? next : undefined
}

function replacedDays(days: PlannedDay[], movedNothing: PlannedDay[]): PlannedDay[] {
  const replaced = days.filter(day => day.swapped && day.weeklyRoutine)
  for (const taker of movedNothing) {
    const from = replaced.findIndex(day => day.weeklyRoutine?.id === taker.routine?.id)
    if (from >= 0) replaced.splice(from, 1)
  }
  return replaced
}

function matchWeek(days: PlannedDay[], today: string): Claims & { moved: ReadonlyMap<string, string> } {
  const moved = new Map<string, string>()
  const move = (from: PlannedDay | undefined, to: PlannedDay) => {
    if (from) moved.set(from.iso, to.iso)
    return !from
  }
  const undoneBefore = (day: PlannedDay) => {
    const { filledBy } = claimDays(days, moved, [])
    return (d: PlannedDay) => (filledBy.get(d.iso)?.date ?? day.iso) >= day.iso
  }
  const missedBefore = (day: PlannedDay) => days.filter(d => d.iso < today && !d.workouts.length).filter(undoneBefore(day))
  const unmatched = days
    .filter(day => day.overridden && day.routine)
    .filter(day => move(dayMovedLater(day, missedBefore(day), moved), day))
  const { displaced } = claimDays(days, moved, [])
  const movedNothing = unmatched
    .filter(day => move(dayMovedLater(day, displaced, moved), day) && day.swapped && move(dayMovedEarlier(day, days, undoneBefore(day), moved), day))
  return { ...claimDays(days, moved, replacedDays(days, movedNothing)), moved }
}

function firstOnPlan(S: MaybeProfile): string | undefined {
  const planned = new Set((S?.routines ?? []).map(r => r?.id))
  return (S?.workouts ?? []).filter(w => w?.routineId && planned.has(w.routineId)).map(w => w.date).toSorted()[0]
}

function statusOf(day: PlannedDay): DayStatus {
  if (day.workouts.length) return 'trained'
  if (!day.routine) return 'none'
  return day.overridden ? 'rescheduled' : 'planned'
}

function settle(days: PlannedDay[], today: string, started: string | undefined) {
  const { target, claimed, filledBy, open, moved } = matchWeek(days, today)
  const thisWeek = days[0].iso === mondayOf(today)
  const freedOf = (day: PlannedDay, routine: Routine): Freed => {
    let on = day.iso
    for (let next = moved.get(on); next; next = moved.get(on)) on = next
    const done = filledBy.get(on)
    return done ? { routine, by: 'trained', on: done.date } : { routine, by: 'moved', on }
  }
  const settled = days.map((day): DayReading => {
    const leftIt = moved.has(day.iso) || filledBy.has(day.iso)
    if (day.routine && leftIt && !day.workouts.some(inRoutine(day))) {
      const freed = { ...day, routine: null, overridden: false, swapped: false }
      return { ...freed, status: statusOf(freed), missed: false, freed: freedOf(day, day.routine) }
    }
    return { ...day, status: statusOf(day), missed: open.includes(day) && thisWeek && day.iso < today && !!started && started < day.iso, freed: null }
  })
  return { days: settled, target, claimed }
}

function settledWeek(S: MaybeProfile, monday: string, today: string, byDate: Map<string, Workout[]>, started: string | undefined) {
  return settle(daysFrom(monday, sundayOf(monday)).map(iso => plannedDay(S, iso, byDate.get(iso) ?? [])), today, started)
}

function insteadOf(day: DayReading, workout: Workout | null): string | null {
  if (!day.swapped || !day.routine || (workout && !inRoutine(day)(workout))) return null
  return day.weeklyRoutine?.name ?? null
}

export function weekReading(S: MaybeProfile, today: string): WeekReading {
  requireDayKey(today)
  const { days, target, claimed } = settledWeek(S, mondayOf(today), today, workoutsByDate(S), firstOnPlan(S))
  const line = (day: DayReading, workout: Workout | null): WeekLine => ({ day, workout, insteadOf: insteadOf(day, workout) })
  return {
    days,
    today: days.find(day => day.iso === today) ?? days[0],
    lines: days.flatMap(day => (day.workouts.length ? day.workouts.map(w => line(day, w)) : day.routine ? [line(day, null)] : [])),
    rest: days.filter(day => !day.workouts.length && !day.routine).map(day => day.iso),
    done: claimed.size,
    target,
    extra: days.flatMap(day => day.workouts).length - claimed.size,
  }
}

export function rangeReading(S: MaybeProfile, from: string, to: string, today: string): DayReading[] {
  requireDayKey(from)
  requireDayKey(to)
  requireDayKey(today)
  if (from > to) throw new RangeError(`from must not be after to: ${from} > ${to}`)
  const byDate = workoutsByDate(S)
  const started = firstOnPlan(S)
  const mondays = [...new Set(daysFrom(from, to).map(mondayOf))]
  return mondays.flatMap(monday => settledWeek(S, monday, today, byDate, started).days).filter(day => day.iso >= from && day.iso <= to)
}

export const dayReading = (S: MaybeProfile, iso: string, today: string): DayReading => rangeReading(S, iso, iso, today)[0]
