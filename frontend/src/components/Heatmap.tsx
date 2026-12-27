import { useEffect, useRef, useState } from 'react'
import type { KeyboardEvent, MouseEvent } from 'react'
import { fmtVol } from '../lib/format.ts'
import { DAYS_MONDAY_FIRST_SHORT, MONTHS, parseDay } from '../lib/dates.ts'
import { dailyActivity, heatGrid, heatLevel, heatThresholds } from '../lib/heatmap.ts'
import { t } from '../lib/i18n.ts'
import { dayAfterKey, nearestDay } from './heatmap-input.ts'
import { useToday } from './use-today.ts'
import type { Profile } from '../lib/types.ts'

const FINGER_REACH = 22
const dayOf = (target: EventTarget) => (target instanceof HTMLElement ? target.dataset.day : undefined)

interface HeatmapProps { S: Profile, caption?: string, onDay: (iso: string) => void }

export default function Heatmap({ S, caption, onDay }: HeatmapProps) {
  const wrapRef = useRef<HTMLFieldSetElement>(null)
  const [reached, setReached] = useState('')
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
  const trained = weeks.flatMap(week => week.days).filter(day => agg[day.key]).map(day => day.key)
  const tabStop = trained.includes(reached) ? reached : trained.at(-1)

  const squares = () => [...wrapRef.current?.querySelectorAll<HTMLElement>('[data-day]') ?? []]
  const onTap = (e: MouseEvent) => {
    const spots = squares().map(el => {
      const box = el.getBoundingClientRect()
      return { day: el.dataset.day ?? '', x: box.left + box.width / 2, y: box.top + box.height / 2 }
    })
    const day = dayOf(e.target) ?? nearestDay(spots, e.clientX, e.clientY, FINGER_REACH)
    if (day) onDay(day)
  }
  const onKey = (e: KeyboardEvent) => {
    const from = dayOf(e.target)
    if (!from || e.altKey || e.ctrlKey || e.metaKey) return
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDay(from); return }
    const next = dayAfterKey(e.key, trained, from)
    if (!next) return
    e.preventDefault()
    squares().find(el => el.dataset.day === next)?.focus()
  }

  const months = weeks.map(week => <span key={week.key}>{week.month != null ? t(MONTHS[week.month]) : ''}</span>)
  const cols = weeks.map(week => {
    const cells = week.days.map(dayInfo => {
      const key = dayInfo.key
      const a = agg[key]
      const cls = 'hm-c l' + heatLevel(a, thresholds) + (dayInfo.today ? ' today' : '') + (dayInfo.future ? ' future' : '')
      const dayLabel = a ? [key, t(a.workouts === 1 ? '{0} workout' : '{0} workouts', a.workouts), ...(a.minutes ? [t('{0} min', a.minutes)] : []), fmtVol(a.tonnage, S.unit)].join(' · ') : key
      return <div key={key} className={cls}
        role={a ? 'button' : dayInfo.today ? 'img' : undefined}
        data-day={a ? key : undefined}
        tabIndex={a ? (key === tabStop ? 0 : -1) : undefined}
        aria-current={dayInfo.today ? 'date' : undefined}
        aria-label={dayLabel}
        title={dayLabel} />
    })
    return <div key={week.key} className="hm-col">{cells}</div>
  })

  return <>
    <fieldset className="hm-wrap" ref={wrapRef} aria-label={t('Training days')}
      onClick={onTap} onKeyDown={onKey} onFocus={e => setReached(dayOf(e.target) ?? '')}>
      <div className="hm-months" style={{ marginLeft: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days">{DAYS_MONDAY_FIRST_SHORT.map((l, i) => (i % 2 === 0 && i < 5 ? <span key={l}>{t(l)}</span> : <span key={l} />))}</div>
        <div className="hm-grid">{cols}</div>
      </div>
    </fieldset>
    <div className="hm-legend">{caption && <span className="hm-caption">{caption}</span>}{t('Less time')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {t('More time')}</div>
  </>
}
