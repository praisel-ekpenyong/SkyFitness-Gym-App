import { MONTHS_LONG } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'

export const calendarDayProps = (trained: boolean, isToday: boolean) => ({
  className: 'cal-d' + (trained ? ' trained' : '') + (isToday ? ' today' : ''),
  'aria-current': isToday ? 'date' as const : undefined,
})

interface MonthHeadProps { month: Date, onMonth: (month: Date) => void, last?: boolean }

export function MonthHead({ month, onMonth, last = false }: MonthHeadProps) {
  const y = month.getFullYear(), mo = month.getMonth()
  return <div className="cal-top">
    <h3>{t(MONTHS_LONG[mo])} <span>{y}</span></h3>
    <button className="iconbtn" onClick={() => onMonth(new Date(y, mo - 1, 1))} aria-label={t('Previous month')}><Icon name="chevronLeft" /></button>
    <button className="iconbtn" disabled={last} onClick={() => onMonth(new Date(y, mo + 1, 1))} aria-label={t('Next month')}><Icon name="chevronRight" /></button>
  </div>
}
