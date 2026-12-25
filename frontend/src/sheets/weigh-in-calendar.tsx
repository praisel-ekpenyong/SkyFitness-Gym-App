import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { weighIns } from '../lib/bodyweight.ts'
import { DAYS_MONDAY_FIRST, fmtDate, isoOf, mondayIndexOf, monthKey, parseDay } from '../lib/dates.ts'
import { fmtNum, fmtVol } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { calendarDayProps, MonthHead } from '../components/MonthHead.tsx'
import { useToday } from '../components/use-today.ts'
import type { Unit } from '../lib/types.ts'

function monthSummary(weights: number[], unit: Unit): string {
  if (!weights.length) return t('No weigh-ins this month')
  const low = Math.min(...weights), high = Math.max(...weights)
  const count = t(weights.length === 1 ? '{0} weigh-in' : '{0} weigh-ins', fmtNum(weights.length))
  return fmtNum(low) === fmtNum(high)
    ? t('{0}, {1}', count, fmtVol(high, unit))
    : t('{0}, {1} to {2}', count, fmtNum(low), fmtVol(high, unit))
}

interface WeighInCalendarProps { start: string, onPick: (date: string) => void }

function WeighInCalendar({ start, onPick }: WeighInCalendarProps) {
  const st = useStore(s => s.S)
  const today = useToday()
  const [month, setMonth] = useState(() => { const d = parseDay(start); d.setDate(1); return d })
  const y = month.getFullYear(), mo = month.getMonth()
  const key = monthKey(isoOf(month))
  const logged = new Map(weighIns(st).filter(b => monthKey(b.date) === key).map(b => [b.date, b.weight]))
  const days = Array.from({ length: new Date(y, mo + 1, 0).getDate() }, (_, i) => isoOf(new Date(y, mo, i + 1)))
  return (
    <>
      <MonthHead month={month} onMonth={setMonth} last={key >= monthKey(today)} />
      <p className="para cal-sum">{monthSummary([...logged.values()], st.unit)}</p>
      <div className="cal-grid days-only">
        {DAYS_MONDAY_FIRST.map(l => <div key={l} className="cal-h">{t(l)}</div>)}
        {days.map((iso, i) => {
          const weight = logged.get(iso)
          return (
            <button
              key={iso}
              type="button"
              {...calendarDayProps(weight !== undefined, iso === today)}
              style={i === 0 ? { gridColumnStart: mondayIndexOf(month) + 1 } : undefined}
              disabled={iso > today}
              aria-label={weight === undefined ? fmtDate(iso, true) : t('{0}, {1}', fmtDate(iso, true), fmtVol(weight, st.unit))}
              onClick={() => onPick(iso)}
            >
              <span>{i + 1}</span>
            </button>
          )
        })}
      </div>
      <div className="cal-legend"><span><i className="done" />{t('Weighed in')}</span></div>
      <p className="para">{t('Tap a yellow day to change it, or any other day to add one.')}</p>
    </>
  )
}

export const weighInCalendarSheet = (start: string, onPick: (date: string) => void) =>
  useUI.getState().openSheet(close => <WeighInCalendar start={start} onPick={date => { close(); onPick(date) }} />)
