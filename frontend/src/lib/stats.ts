import { fmtNum } from './format.ts'
import { t } from './i18n.ts'

import type { selectExerciseStats } from './stats-selectors.ts'

export type ExerciseStats = NonNullable<ReturnType<typeof selectExerciseStats>>
export type ExerciseMetric = 'top' | 'e1rm' | 'effort'

export function streakUnit(weeks: number): string {
  return weeks === 1 ? t('week') : t('weeks')
}

export function untrainedText(hardOnly: boolean): string {
  return hardOnly ? t('no hard sets') : t('not trained')
}

export function effectiveSetsText(sets: number, hardOnly: boolean): string {
  if (!sets) return untrainedText(hardOnly)
  return t('{0} effective sets', Number.isInteger(sets) ? `${sets}.0` : fmtNum(sets))
}

export function fatigueLabel(state: string): string {
  return t(state === 'ready' ? 'Ready' : state === 'recovering' ? 'Recovering' : 'Fatigued')
}

export function exerciseMetrics(exercise: ExerciseStats, chosen: string) {
  const options: { value: ExerciseMetric, label: string }[] = [{ value: 'top', label: t('Top set') }]
  if (exercise.e1rmPoints.length) options.push({ value: 'e1rm', label: t('Est. 1RM') })
  if (exercise.effort?.hasCurve) options.push({ value: 'effort', label: t('Effort') })
  const metric: ExerciseMetric = options.find(o => o.value === chosen)?.value ?? 'top'
  return { metric, options }
}

export function exerciseHeadline(exercise: ExerciseStats, metric: ExerciseMetric, profileUnit: string) {
  if (metric === 'effort') return null
  if (metric === 'e1rm') return { label: t('Best estimate'), value: exercise.e1rmBest?.est, unit: profileUnit, caption: t('The chart shows your estimated 1RM in each workout') }
  const read = (label: string, value: number | null, caption: string) => ({ label, value, unit: exercise.unit, caption })
  if (exercise.mode === 'cardio') return read(t('Top speed'), exercise.peak, t('The chart shows your top speed in each workout'))
  if (exercise.mode === 'time') return read(t('Longest hold'), exercise.peak, t('The chart shows your longest hold in each workout'))
  if (exercise.unweighted) return read(t('Best'), exercise.peak, t('The chart shows your most reps in one set in each workout'))
  return read(t('Best'), exercise.best, t('The chart shows your heaviest set in each workout'))
}

export function bestUnweighted(exercise: ExerciseStats | null) {
  if (!exercise || (exercise.mode === 'reps' && !exercise.unweighted)) return null
  return exercise.peak > 0 ? { value: exercise.peak, unit: exercise.unit } : null
}

export function topSetPoints(points: ExerciseStats['points'], scaleName: string) {
  return points.map(point => ({
    ...point, note: point.effort == null ? undefined : t('{0} {1}', scaleName, fmtNum(point.effort)),
  }))
}
