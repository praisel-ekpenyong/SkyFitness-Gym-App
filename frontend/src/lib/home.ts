import { activeWorkoutView } from './active-workout.ts'
import { isoOf, mondayIndexOf } from './dates.ts'
import { durPart, exCount, fmtNum, fmtVol } from './format.ts'
import { dateLocale, t } from './i18n.ts'
import { loadOfActive, loadOfRoutine, rankOf } from './muscle-load.ts'
import { muscleName } from './muscles.ts'
import { summarizeWorkouts } from './workout-summary.ts'

import type { ActiveWorkout, Profile, Routine, Workout } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export type HeroStatus = 'active' | 'done' | 'scheduled' | 'rest'

export function heroStatus(active: ActiveWorkout | null | undefined, routine: Routine | null, doneToday: boolean): HeroStatus {
  if (active) return 'active'
  if (!routine) return 'rest'
  return doneToday ? 'done' : 'scheduled'
}

export function heroName(active: ActiveWorkout | null | undefined, routine: Routine | null): string {
  if (active) return active.name
  return routine ? routine.name : t('Rest day')
}

export function heroMeta(active: ActiveWorkout | null | undefined, routine: Routine | null): string {
  if (active) return t('{0} sets logged', fmtNum(activeWorkoutView(active).progress.done))
  if (!routine) return t('Time to recover and rebuild')
  return routine.ex?.length ? exCount(routine.ex.length) : t("Today's routine")
}

export function heroLoad(active: ActiveWorkout | null | undefined, routine: Routine | null, catalogue: Catalogue) {
  if (active) return loadOfActive(active, catalogue)
  return routine ? loadOfRoutine(routine, catalogue) : null
}

export function muscleNames(load: Record<string, number> | null): string {
  if (!load) return ''
  return rankOf(load).worked.slice(0, 3).map(m => muscleName(m)).join(' · ')
}

export function weekSpan(today: Date, offset: number) {
  const monday = new Date(today)
  monday.setDate(today.getDate() - mondayIndexOf(today) + offset * 7)
  const sunday = new Date(monday)
  sunday.setDate(monday.getDate() + 6)
  return { monday, sunday, from: isoOf(monday), to: isoOf(sunday) }
}

export function weekLabel({ monday, sunday }: { monday: Date, sunday: Date }, offset: number): string {
  if (offset === 0) return t('This week')
  const month = (d: Date) => d.toLocaleDateString(dateLocale(), { month: 'short' })
  return t('{0} {1} – {2} {3}', monday.getDate(), month(monday), sunday.getDate(), month(sunday))
}

export function weekProgressText(planned: number, trained: number, thisWeek: boolean): string {
  if (planned) return t(thisWeek ? '{0} of {1} workouts this week' : '{0} of {1} workouts', trained, planned)
  if (trained === 0) return t(thisWeek ? 'No workouts this week' : 'No workouts')
  if (trained === 1) return t(thisWeek ? '1 workout this week' : '1 workout')
  return t(thisWeek ? '{0} workouts this week' : '{0} workouts', trained)
}

export function goalProgressText(target: number, weight: number, unit: string): string {
  const gap = Math.abs(target - weight)
  if (gap < 0.05) return t('reached!')
  return t(target > weight ? '{0} to gain' : '{0} to lose', fmtVol(gap, unit))
}

export function daySummary(S: Profile, workouts: Workout[]): string {
  const sum = summarizeWorkouts(S, workouts)
  return [...durPart(sum.durationMs), t('{0} sets', fmtNum(sum.workSets)), fmtVol(sum.tonnage, S.unit)].join(' · ')
}
