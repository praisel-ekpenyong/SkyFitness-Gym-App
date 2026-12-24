import { activeWorkoutView } from './active-workout.ts'
import { DAYN, isoOf, parseDay } from './dates.ts'
import { durPart, fmtDur, exCount, fmtNum, fmtVol, setCount } from './format.ts'
import { t } from './i18n.ts'
import { rangeReading } from './schedule.ts'
import { lastWorkoutInRoutine } from './training-log.ts'
import { summarizeWorkouts, workoutSummary } from './workout-summary.ts'

import type { Profile, Routine } from './types.ts'

export type HeroStatus = 'active' | 'done' | 'scheduled' | 'rest'
type DayReading = ReturnType<typeof rangeReading>['days'][number]

const SET_SECONDS = 45

function aboutTime(minutes: number): string {
  if (minutes >= 53 && minutes <= 70) return t('about an hour')
  if (minutes < 53) return t('about {0} min', Math.max(5, Math.round(minutes / 5) * 5))
  return t('about {0}', fmtDur(Math.round(minutes / 15) * 15 * 60000))
}

export function routineLine(S: Profile, routine: Routine): string {
  if (!routine.ex.length) return t('No exercises yet')
  const last = lastWorkoutInRoutine(S, routine.id)
  const logged = last ? workoutSummary(S, last).durationMs : null
  const planned = routine.ex.reduce((sec, ex) => sec + (ex.sets || 1) * (SET_SECONDS + (ex.rest ?? S.restSec)), 0)
  return t('{0}, {1}', exCount(routine.ex.length), aboutTime(logged ? logged / 60000 : planned / 60))
}

function nextLine(S: Profile, today: string): string {
  const from = parseDay(today)
  from.setDate(from.getDate() + 1)
  const to = parseDay(today)
  to.setDate(to.getDate() + 7)
  const next = rangeReading(S, isoOf(from), isoOf(to)).days.find(day => day.routine)
  if (!next?.routine) return t('Nothing planned this week')
  if (next.iso === isoOf(from)) return t('{0} is next, tomorrow', next.routine.name)
  return t('{0} is next, on {1}', next.routine.name, t(DAYN[parseDay(next.iso).getDay()]))
}

function dayLine(S: Profile, day: DayReading): string {
  const sum = summarizeWorkouts(S, day.workouts)
  return [setCount(sum.workSets), ...durPart(sum.durationMs), fmtVol(sum.tonnage, S.unit)].join(', ')
}

export function missedDays(S: Profile, days: DayReading[], today: string): ReadonlySet<string> {
  const planned = new Set(S.routines.map(r => r.id))
  const started = S.workouts.filter(w => w.routineId && planned.has(w.routineId)).map(w => w.date).toSorted()[0]
  const madeUp = new Set(days.flatMap(day => day.workouts.flatMap(w => (w.routineId && w.routineId !== day.routine?.id ? [w.routineId] : []))))
  return new Set(days
    .filter(day => day.routine && !day.workouts.length && day.iso < today && started && started < day.iso && !madeUp.has(day.routine.id))
    .map(day => day.iso))
}

export function todayReading(S: Profile, today: DayReading): { status: HeroStatus, name: string, line: string } {
  if (S.active) {
    const { done } = activeWorkoutView(S.active).progress
    return { status: 'active', name: S.active.name, line: t(done === 1 ? '{0} set logged' : '{0} sets logged', fmtNum(done)) }
  }
  if (today.status === 'trained') return { status: 'done', name: today.workouts.at(-1)?.name || t('Done'), line: dayLine(S, today) }
  if (today.routine) return { status: 'scheduled', name: today.routine.name, line: routineLine(S, today.routine) }
  return { status: 'rest', name: t('Rest day'), line: nextLine(S, today.iso) }
}
