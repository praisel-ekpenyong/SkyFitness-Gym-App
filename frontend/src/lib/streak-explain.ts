import { t } from './i18n.ts'
import { fmtNum } from './format.ts'
import type { WeekState } from './schedule.ts'

export function weekExplanation(week: { state: WeekState; run?: number }): string {
  switch (week.state) {
    case 'counted':
      return t('You trained, so this week counts. Streak: {0}.', fmtNum(week.run ?? 0))
    case 'broke':
      return t('No workout, so the streak started over.')
    case 'missed':
      return t('No workout this week.')
    case 'open':
      return t('Still open. One workout and it counts.')
    default: {
      const _exhaustive: never = week.state
      return _exhaustive
    }
  }
}

export function markLabel(dayLabel: string, state: WeekState): string {
  return t('Week of {0}: {1}', dayLabel, t(state))
}

type MarkIcon = 'check' | 'xmark' | 'minus'
const MARK_ICON: Record<WeekState, MarkIcon | null> = { counted: 'check', broke: 'xmark', missed: 'minus', open: null }

export function markIcon(state: WeekState): MarkIcon | null {
  return MARK_ICON[state]
}
