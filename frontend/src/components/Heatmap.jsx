import { useEffect, useRef } from 'react'
import { fmtVol } from '../lib/format.js'
import { isoOf, todayISO, mondayIndexOf, DAYS_MONDAY_FIRST_SHORT, MONTHS } from '../lib/dates.js'
import { summarizeWorkouts } from '../lib/workout-summary.js'
import { t } from '../lib/i18n.js'

export default function Heatmap({ S, onDay }) {
  const wrapRef = useRef(null)
  useEffect(() => {
    const el = wrapRef.current
    if (!el) return
    const clip = () => {
      for (const s of el.querySelectorAll('.hm-months span')) {
        s.style.visibility = s.textContent && s.offsetLeft < el.scrollLeft ? 'hidden' : ''
      }
    }
    el.scrollLeft = el.scrollWidth
    clip()
    el.addEventListener('scroll', clip, { passive: true })
    return () => el.removeEventListener('scroll', clip)
  }, [])

  const byDay = {}
  for (const w of S.workouts || []) (byDay[w.date] = byDay[w.date] || []).push(w)
  const agg = {}
  for (const [d, ws] of Object.entries(byDay)) {
    const sum = summarizeWorkouts(S, ws)
    agg[d] = { n: sum.workouts, vol: sum.tonnage, min: Math.round(sum.durationMs / 60000) }
  }
  const mins = Object.values(agg).map(a => a.min).filter(v => v > 0).sort((a, b) => a - b)
  const q = p => (mins.length ? mins[Math.min(mins.length - 1, Math.floor(p * mins.length))] : 0)
  const t1 = q(0.25), t2 = q(0.5), t3 = q(0.75)
  const level = a => !a ? 0 : !a.min ? 1 : a.min >= t3 ? 4 : a.min >= t2 ? 3 : a.min >= t1 ? 2 : 1

  const today = new Date(); today.setHours(12, 0, 0, 0)
  const end = new Date(today); end.setDate(today.getDate() - mondayIndexOf(today))
  const start = new Date(end); start.setDate(end.getDate() - 52 * 7)

  const months = [], cols = []
  let lastMonth = -1
  for (let wk = 0; wk <= 52; wk++) {
    const colStart = new Date(start); colStart.setDate(start.getDate() + wk * 7)
    const mo = colStart.getMonth()
    const showM = mo !== lastMonth && colStart.getDate() <= 7 && wk < 51
    months.push(<span key={wk}>{showM ? t(MONTHS[mo]) : ''}</span>)
    if (colStart.getDate() <= 7) lastMonth = mo
    const cells = []
    for (let d = 0; d < 7; d++) {
      const day = new Date(colStart); day.setDate(colStart.getDate() + d)
      const key = isoOf(day)
      const a = agg[key]
      const cls = 'hm-c l' + level(a) + (key === todayISO() ? ' today' : '') + (day > today ? ' future' : '')
      const dayLabel = a ? [key, t(a.n === 1 ? '{0} workout' : '{0} workouts', a.n), ...(a.min ? [t('{0} min', a.min)] : []), fmtVol(a.vol, S.unit)].join(' · ') : key
      cells.push(<div key={d} className={cls}
        role={a ? 'button' : undefined}
        tabIndex={a ? 0 : undefined}
        aria-label={dayLabel}
        title={dayLabel}
        onClick={a ? () => onDay(key) : undefined}
        onKeyDown={a ? e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); onDay(key) } } : undefined} />)
    }
    cols.push(<div key={wk} className="hm-col">{cells}</div>)
  }

  return <>
    <div className="hm-wrap" ref={wrapRef}>
      <div className="hm-months" style={{ marginLeft: 30 }}>{months}</div>
      <div className="hm-body">
        <div className="hm-days">{DAYS_MONDAY_FIRST_SHORT.map((l, i) => (i % 2 === 0 && i < 5 ? <span key={l}>{t(l)}</span> : <span key={l} />))}</div>
        <div className="hm-grid">{cols}</div>
      </div>
    </div>
    <div className="hm-legend">{t('Less time')} <div className="hm-c l0" /><div className="hm-c l1" /><div className="hm-c l2" /><div className="hm-c l3" /><div className="hm-c l4" /> {t('More time')}</div>
  </>
}
