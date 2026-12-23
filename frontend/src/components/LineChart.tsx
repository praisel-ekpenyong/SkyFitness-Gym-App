import { useLayoutEffect, useRef, useState } from 'react'
import type { MouseEvent, RefObject, TouchEvent } from 'react'
import { fmtNum, NBSP } from '../lib/format.ts'
import { fmtDate, MONTHS, isoOf } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { chartDomain, chartScaleX, chartScaleY, chartTimeRange, nearestPoint, thinXTicks, tooltipPosition, xTicks, yTickValues } from '../lib/chart-scale.ts'

const FALLBACK_W = 340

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
  color?: string
  axes?: boolean
  goal?: number | null
  invert?: boolean
}
interface HoverPoint { x: number, y: number, iso: string, v: number, note?: string }

export default function LineChart({ points, h = 150, unit = '', color = 'var(--data)', axes = true, goal = null, invert = false }: LineChartProps) {
  const [wrapRef, W] = useWidth()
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
  const P = { l: axes ? 34 : 6, r: 8, t: 10, b: axes ? 22 : 8 }
  const single = points.length === 1
  const pts = single ? [points[0], points[0]] : points
  const { ymin, ymax } = chartDomain(pts.map(p => p.y), goal)
  const { t0, t1 } = chartTimeRange(pts)
  const X = chartScaleX({ t0, t1, width: W, padL: P.l, padR: P.r })
  const Y = chartScaleY({ ymin, ymax, height: H, padT: P.t, padB: P.b, invert })

  const grid = []
  if (axes) {
    for (const v of yTickValues(ymin, ymax)) {
      const y = Y(v)
      grid.push(<g key={'y' + v}>
        <line x1={P.l} y1={y} x2={W - P.r} y2={y} stroke="var(--sep-op)" strokeWidth="1" />
        <text x={P.l - 7} y={y + 4} textAnchor="end" fill="var(--label-3)">{fmtNum(v)}</text>
      </g>)
    }
    thinXTicks(xTicks(t0, t1, single), W).forEach((tk, i) => {
      const txt = tk.day != null ? t('{0} {1}', tk.day, t(MONTHS[tk.month])) : t(MONTHS[tk.month])
      grid.push(<text key={'x' + i} x={X(tk.t)} y={H - 6} textAnchor={tk.anchor} fill="var(--label-3)">{txt}</text>)
    })
  }

  const poly = pts.map(p => X(p.t).toFixed(1) + ',' + Y(p.y).toFixed(1)).join(' ')
  const last = pts[pts.length - 1]
  const hoverPts = (single ? [points[0]] : points).map(p => ({ x: X(p.t), y: Y(p.y), iso: p.date || isoOf(new Date(p.t)), v: p.y, note: p.note }))
  const marked = points.some(p => p.m != null)

  const onMove = (e: MouseEvent | TouchEvent) => {
    const c = 'touches' in e ? e.touches[0] : e
    if (!c || c.clientX === undefined || !wrapRef.current) return
    const r = wrapRef.current.getBoundingClientRect()
    setHover(nearestPoint(hoverPts, c.clientX - r.left))
  }

  return (
    <div className="chart-i" ref={wrapRef}
      onMouseMove={onMove} onMouseDown={onMove}
      onMouseLeave={() => setHover(null)}
      onTouchStart={onMove} onTouchMove={onMove}>
      <svg width={W} height={H} viewBox={`0 0 ${W} ${H}`} role="img" aria-label={t('Chart of {0} readings, latest {1}', points.length, fmtNum(last.y) + (unit ? NBSP + unit : ''))}>
        {grid}
        {goal != null && isFinite(goal) && <>
          <line x1={P.l} y1={Y(goal)} x2={W - P.r} y2={Y(goal)} stroke="var(--label-2)" strokeWidth="1" strokeDasharray="3 3" />
          <text className="chart-goal" x={W - P.r} y={Y(goal) - 5} textAnchor="end" fill="var(--label-2)">{t('Goal')} {fmtNum(goal)}</text>
        </>}
        <polygon points={`${X(pts[0].t).toFixed(1)},${H - P.b} ${poly} ${X(last.t).toFixed(1)},${H - P.b}`} fill={color} opacity=".1" />
        <polyline points={poly} fill="none" stroke={color} strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
        {marked && pts.map((p, i) => (p.m == null ? null :
          <circle key={'m' + i} cx={X(p.t)} cy={Y(p.y)} r={2 + p.m * 2.5} fill={color} opacity={0.3 + p.m * 0.7} />))}
        <circle cx={X(last.t)} cy={Y(last.y)} r="3.5" fill={color} />
        {hover && <g>
          <line className="cvl" x1={hover.x} y1={P.t} x2={hover.x} y2={H - P.b} stroke="var(--label-3)" strokeWidth="1" />
          <circle cx={hover.x} cy={hover.y} r="4.5" fill={color} stroke="var(--surface)" strokeWidth="2" />
        </g>}
      </svg>
      {hover && <div className="ctip" ref={tipRef}>
        {fmtDate(hover.iso, true)} · {fmtNum(hover.v)}{unit ? NBSP + unit : ''}{hover.note ? ' · ' + hover.note : ''}
      </div>}
    </div>
  )
}
