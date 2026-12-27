import { useId, useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, RefObject, TouchEvent } from 'react'
import { fmtNum, fmtVol } from '../lib/format.ts'
import { fmtDate, MONTHS, isoOf } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { chartDomain, chartScaleX, chartScaleY, chartTimeRange, nearestPoint, thinXTicks, tooltipPosition, xTicks } from '../lib/chart-scale.ts'

const FALLBACK_W = 340
const FIRST_MONTH_ROOM = 44

function useWidth(): [RefObject<HTMLDivElement | null>, number] {
  const ref = useRef<HTMLDivElement>(null)
  const [w, setW] = useState(FALLBACK_W)
  useLayoutEffect(() => {
    const el = ref.current
    if (!el) return
    const read = () => { const cw = el.clientWidth; if (cw > 0) setW(cw) }
    read()
    if (typeof ResizeObserver === 'undefined') return
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])
  return [ref, w]
}

interface ChartPoint { t: number, y: number, date?: string, note?: string, m?: number | null }
interface LineChartProps {
  points: ChartPoint[]
  h?: number
  unit?: string
  goal?: number | null
  invert?: boolean
}
const reading = (v: number, unit: string) => (unit ? fmtVol(v, unit) : fmtNum(v))
const goalSpot = (goal: number, first: number, last: number, left: number, right: number) => (Math.abs(last - goal) < Math.abs(first - goal)
  ? { x: left, textAnchor: 'start' as const }
  : { x: right, textAnchor: 'end' as const })

interface HoverPoint { i: number, x: number, y: number, iso: string, v: number, note?: string }

const pointText = (p: HoverPoint, unit: string) => [fmtDate(p.iso, true), reading(p.v, unit), p.note].filter(Boolean).join(' · ')

export default function LineChart({ points, h = 150, unit = '', goal = null, invert = false }: LineChartProps) {
  const [wrapRef, W] = useWidth()
  const fillId = useId()
  const tipRef = useRef<HTMLDivElement>(null)
  const [hover, setHover] = useState<HoverPoint | null>(null)

  useLayoutEffect(() => {
    const tip = tipRef.current, wrap = wrapRef.current
    if (!hover || !tip || !wrap) return
    const pos = tooltipPosition({ width: wrap.clientWidth, tipWidth: tip.offsetWidth, tipHeight: tip.offsetHeight, x: hover.x, y: hover.y, height: h })
    tip.style.left = pos.left + 'px'
    tip.style.top = pos.top + 'px'
  })

  if (!points || points.length === 0) return <div className="chart-nodata" ref={wrapRef}>{t('No data yet')}</div>
  const H = h
  const P = { l: 2, r: 12, t: 12, b: 38 }
  const single = points.length === 1
  const pts = single ? [points[0], points[0]] : points
  const { ymin, ymax } = chartDomain(pts.map(p => p.y), null)
  const { t0, t1 } = chartTimeRange(pts)
  const X = chartScaleX({ t0, t1, width: W, padL: P.l, padR: P.r })
  const Y = chartScaleY({ ymin, ymax, height: H, padT: P.t, padB: P.b, invert })

  const ticks = thinXTicks(xTicks(t0, t1, single), W)
  const firstMonth = ticks.length && ticks[0].day == null && X(ticks[0].t) > FIRST_MONTH_ROOM ? [{ t: t0, month: new Date(t0).getMonth(), anchor: 'start' as const }] : []
  const labels = [...firstMonth, ...ticks].map((tk, i) => <text key={'x' + i} x={Math.min(X(tk.t), W - P.r)} y={H - 8} textAnchor={tk.anchor} fill="var(--label-3)">
    {'day' in tk && tk.day != null ? t('{0} {1}', tk.day, t(MONTHS[tk.month])) : t(MONTHS[tk.month])}
  </text>)

  const poly = pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')
  const last = pts[pts.length - 1]
  const hoverPts = (single ? [points[0]] : points).map((p, i) => ({ i, x: X(p.t), y: Y(p.y), iso: p.date || isoOf(new Date(p.t)), v: p.y, note: p.note }))
  const marked = points.some(p => p.m != null)

  const onMove = (e: MouseEvent | TouchEvent) => {
    const c = 'touches' in e ? e.touches[0] : e
    if (!c || c.clientX === undefined || !wrapRef.current) return
    const r = wrapRef.current.getBoundingClientRect()
    setHover(nearestPoint(hoverPts, c.clientX - r.left))
  }

  const latest = hoverPts[hoverPts.length - 1]
  const read = hover ?? latest
  return (
    <div className="chart-i" ref={wrapRef}
      onMouseMove={onMove} onMouseDown={onMove}
      onMouseLeave={() => setHover(null)}
      onTouchStart={onMove} onTouchMove={onMove} onTouchEnd={() => setHover(null)} onTouchCancel={() => setHover(null)}>
      <input type="range" className="sr-only" min={1} max={hoverPts.length} value={read.i + 1}
        aria-label={t('Chart of {0} readings, latest {1}', points.length, reading(last.y, unit))} aria-valuetext={pointText(read, unit)}
        onChange={e => setHover(hoverPts[Number(e.target.value) - 1])}
        onFocus={() => setHover(latest)} onBlur={() => setHover(null)} />
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} aria-hidden="true">
        <defs><linearGradient id={fillId} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="var(--acc)" stopOpacity=".26" /><stop offset="1" stopColor="var(--acc)" stopOpacity="0" /></linearGradient></defs>
        {labels}
        {goal != null && goal > ymin && goal < ymax && <>
          <line x1={P.l} y1={Y(goal)} x2={W - P.r} y2={Y(goal)} stroke="var(--label-2)" strokeWidth="1" strokeDasharray="3 3" />
          <text className="chart-goal" {...goalSpot(goal, pts[0].y, last.y, P.l, W - P.r)} y={Y(goal) - 5} fill="var(--label-2)">{t('Goal')} {fmtNum(goal)}</text>
        </>}
        <polygon points={`${X(pts[0].t).toFixed(1)},${H - P.b} ${poly} ${X(last.t).toFixed(1)},${H - P.b}`} fill={`url(#${fillId})`} />
        <polyline points={poly} fill="none" stroke="var(--acc)" strokeWidth="3.5" strokeLinejoin="round" strokeLinecap="round" />
        {marked && pts.map((p, i) => (p.m == null ? null :
          <circle key={'m' + i} cx={X(p.t)} cy={Y(p.y)} r={2 + p.m * 2.5} fill="var(--acc)" opacity={0.3 + p.m * 0.7} />))}
        <circle cx={X(last.t)} cy={Y(last.y)} r="8" fill="var(--acc)" stroke="var(--bg)" strokeWidth="3" />
        {hover && <g>
          <line className="cvl" x1={hover.x} y1={P.t} x2={hover.x} y2={H - P.b} stroke="var(--label-3)" strokeWidth="1" />
          <circle cx={hover.x} cy={hover.y} r="4.5" fill="var(--acc)" stroke="var(--bg)" strokeWidth="2" />
        </g>}
      </svg>
      {hover && <div className="ctip" ref={tipRef}>
        {pointText(hover, unit)}
      </div>}
    </div>
  )
}
