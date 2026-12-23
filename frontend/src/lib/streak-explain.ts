import { t } from './i18n.ts'
import { fmtNum } from './format.ts'

export function weekExplanation(week: { state: string; run?: number }): string {
  switch (week.state) {
    case 'counted':
      return t('You trained, so this week counts. Streak: {0}.', fmtNum(week.run ?? 0))
    case 'broke':
      return t('No workout, so the streak started over.')
    case 'missed':
      return t('No workout this week.')
    case 'open':
      return t('Still open. One workout and it counts.')
    default:
      return ''
  }
}

export function markLabel(dayLabel: string, state: string): string {
  return t('Week of {0}: {1}', dayLabel, t(state))
}

type MarkIcon = 'check' | 'xmark' | 'minus'
const MARK_ICON: Record<string, MarkIcon> = { counted: 'check', broke: 'xmark', missed: 'minus' }

export function markIcon(state: string): MarkIcon | null {
  return MARK_ICON[state] ?? null
}
