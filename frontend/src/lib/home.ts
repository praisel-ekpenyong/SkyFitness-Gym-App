import { activeWorkoutView } from './active-workout.ts'
import { isoOf, mondayOf, parseDay } from './dates.ts'
import { durPart, exCount, fmtNum, fmtVol, setCount } from './format.ts'
import { dateLocale, t } from './i18n.ts'
import { loadOfActive, loadOfRoutine, rankOf } from './muscle-load.ts'
import { muscleName } from './muscles.ts'
import { summarizeWorkouts } from './workout-summary.ts'

import type { ActiveWorkout, Profile, Routine, Workout } from './types.ts'
import type { Catalogue } from './catalogue.ts'

export type HeroStatus = 'active' | 'done' | 'scheduled' | 'rest'

export function muscleNames(muscles: string[]): string {
  return muscles.slice(0, 3).map(m => muscleName(m)).join(' · ')
}

export function heroReading(active: ActiveWorkout | null | undefined, routine: Routine | null, doneToday: boolean, catalogue: Catalogue) {
  const read = (status: HeroStatus, name: string, meta: string, load: Record<string, number> | null) =>
    ({ status, name, meta, load, muscles: load ? muscleNames(rankOf(load).worked) : '' })
  if (active) {
    const { done } = activeWorkoutView(active).progress
    return read('active', active.name, t(done === 1 ? '{0} set logged' : '{0} sets logged', fmtNum(done)), loadOfActive(active, catalogue))
  }
  if (!routine) return read('rest', t('Rest day'), t('Time to recover and rebuild'), null)
  const meta = routine.ex?.length ? exCount(routine.ex.length) : t("Today's routine")
  return read(doneToday ? 'done' : 'scheduled', routine.name, meta, loadOfRoutine(routine, catalogue))
}

export function weekSpan(today: Date, offset: number) {
  const monday = parseDay(mondayOf(isoOf(today)))
  monday.setDate(monday.getDate() + offset * 7)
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

export function weekBlocks(planned: number, trained: number): { nth: number, filled: boolean }[] {
  if (!planned) return []
  return Array.from({ length: Math.max(planned, trained) }, (_, i) => ({ nth: i + 1, filled: i < trained }))
}

export function goalProgressText(target: number, weight: number, unit: string): string {
  const gap = Math.abs(target - weight)
  if (gap < 0.05) return t('reached!')
  return t(target > weight ? '{0} to gain' : '{0} to lose', fmtVol(gap, unit))
}

export function daySummary(S: Profile, workouts: Workout[]): string {
  const sum = summarizeWorkouts(S, workouts)
  return [...durPart(sum.durationMs), setCount(sum.workSets), fmtVol(sum.tonnage, S.unit)].join(' · ')
}
