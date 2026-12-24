import { useEffect, useRef } from 'react'
import { fmtVol } from '../lib/format.ts'
import { DAYS_MONDAY_FIRST_SHORT, MONTHS, parseDay } from '../lib/dates.ts'
import { dailyActivity, heatGrid, heatLevel, heatThresholds } from '../lib/heatmap.ts'
import { t } from '../lib/i18n.ts'
import { useToday } from './use-today.ts'
import type { Profile } from '../lib/types.ts'

interface HeatmapProps { S: Profile, caption?: string, onDay: (iso: string) => void }

export default function Heatmap({ S, caption, onDay }: HeatmapProps) {
  const wrapRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const clip = () => {
      for (const s of el.querySelectorAll<HTMLElement>('.hm-months span')) {
        s.style.visibility = s.textContent && s.offsetLeft < el.scrollLeft ? 'hidden' : ''
      }
    }
    el.scrollLeft = el.scrollWidth
    clip()
    el.addEventListener('scroll', clip, { passive: true })
    return () => el.removeEventListener('scroll', clip)
  }, [])

  const agg = dailyActivity(S)
  const thresholds = heatThresholds(agg)
  const weeks = heatGrid(parseDay(useToday()))

  const months = weeks.map(week => <span key={week.key}>{week.month != null ? t(MONTHS[week.month]) : ''}</span>)
  const cols = weeks.map(week => {
    const cells = week.days.map(dayInfo => {
      const key = dayInfo.key
      const a = agg[key]
      const cls = 'hm-c l' + heatLevel(a, thresholds) + (dayInfo.today ? ' today' : '') + (dayInfo.future ? ' future' : '')
      const dayLabel = a ? [key, t(a.workouts === 1 ? '{0} workout' : '{0} workouts', a.workouts), ...(a.minutes ? [t('{0} min', a.minutes)] : []), fmtVol(a.tonnage, S.unit)].join(' · ') : key
      return <div key={key} className={cls}
        role={a ? 'button' : dayInfo.today ? 'img' : undefined}
        tabIndex={a ? 0 : undefined}
        aria-current={dayInfo.today ? 'date' : undefined}
        aria-label={dayLabel}
        title={dayLabel}
        onClick={a ? () => onDay(key) : undefined}
        onKeyDown={a ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDay(key) } } : undefined} />
    })
    return <div key={week.key} className="hm-col">{cells}</div>
  })

  return <>
    <div className="hm-wrap" ref={wrapRef}>
      <div className="hm-months" style={{ marginLeft: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days">{DAYS_MONDAY_FIRST_SHORT.map((l, i) => (i % 2 === 0 && i < 5 ? <span key={l}>{t(l)}</span> : <span key={l} />))}</div>
        <div className="hm-grid">{cols}</div>
      </div>
    </div>
    <div className="hm-legend">{caption && <span className="hm-caption">{caption}</span>}{t('Less time')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {t('More time')}</div>
  </>
}
