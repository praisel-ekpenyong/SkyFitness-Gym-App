/**
 * @param {number[]} values
 * @param {number | null} goal
 * @returns {{ ymin: number, ymax: number }}
 */
export function chartDomain(values, goal) {
  let ymin = Math.min(...values), ymax = Math.max(...values)
  if (goal != null && isFinite(goal)) { ymin = Math.min(ymin, goal); ymax = Math.max(ymax, goal) }
  if (ymin === ymax) { ymin -= 1; ymax += 1 }
  const pad = (ymax - ymin) * 0.12
  return { ymin: ymin - pad, ymax: ymax + pad }
}

/**
 * @param {Array<{ t: number }>} points
 * @returns {{ t0: number, t1: number }}
 */
export function chartTimeRange(points) {
  const t0 = points[0].t
  return { t0, t1: points[points.length - 1].t || t0 + 1 }
}

/**
 * @param {number} t0
 * @param {number} t1
 * @param {number} width
 * @param {number} padL
 * @param {number} padR
 * @returns {(v: number) => number}
 */
export const chartScaleX = (t0, t1, width, padL, padR) =>
  v => (t1 === t0 ? (padL + width - padR) / 2 : padL + (v - t0) / (t1 - t0) * (width - padL - padR))

/**
 * @param {number} ymin
 * @param {number} ymax
 * @param {number} height
 * @param {number} padT
 * @param {number} padB
 * @param {boolean} invert
 * @returns {(y: number) => number}
 */
export const chartScaleY = (ymin, ymax, height, padT, padB, invert) =>
  y => {
    const f = (y - ymin) / (ymax - ymin)
    return padT + (invert ? f : 1 - f) * (height - padT - padB)
  }

/**
 * @param {number} ymin
 * @param {number} ymax
 * @returns {number[]}
 */
export function yTickValues(ymin, ymax) {
  const range = ymax - ymin, raw = range / 3
  const pow = Math.pow(10, Math.floor(Math.log10(raw)))
  let step = 10 * pow
  for (const m of [1, 2, 2.5, 5, 10]) if (raw <= m * pow) { step = m * pow; break }
  const ticks = []
  for (let v = Math.ceil(ymin / step) * step; v <= ymax + 1e-9; v += step) ticks.push(v)
  return ticks
}

/**
 * @param {number} t0
 * @param {number} t1
 * @param {boolean} single
 * @returns {Array<{ t: number, month: number, day?: number, anchor: 'start' | 'middle' | 'end' }>}
 */
export function xTicks(t0, t1, single) {
  const d0 = new Date(t0), d1 = new Date(t1)
  /** @type {Array<{ t: number, month: number, day?: number, anchor: 'start' | 'middle' | 'end' }>} */
  const ticks = []
  let m = new Date(d0.getFullYear(), d0.getMonth() + 1, 1)
  while (m <= d1) { ticks.push({ t: +m, month: m.getMonth(), anchor: 'middle' }); m = new Date(m.getFullYear(), m.getMonth() + 1, 1) }
  if (ticks.length === 0 && !single) {
    for (let i = 0; i <= 2; i++) {
      const tv = t0 + (t1 - t0) * i / 2, dd = new Date(tv)
      ticks.push({ t: tv, month: dd.getMonth(), day: dd.getDate(), anchor: i === 0 ? 'start' : i === 2 ? 'end' : 'middle' })
    }
  }
  return ticks
}

/**
 * @template T
 * @param {T[]} ticks
 * @param {number} width
 * @returns {T[]}
 */
export function thinXTicks(ticks, width) {
  const every = Math.max(1, Math.ceil(ticks.length / (width < 480 ? 6 : 10)))
  return ticks.filter((_, i) => i % every === 0)
}

/**
 * @template {{ x: number }} T
 * @param {T[]} hoverPts
 * @param {number} pointerX
 * @returns {T}
 */
export function nearestPoint(hoverPts, pointerX) {
  let best = hoverPts[0]
  hoverPts.forEach(p => { if (Math.abs(p.x - pointerX) < Math.abs(best.x - pointerX)) best = p })
  return best
}

/**
 * @param {{ width: number, tipWidth: number, tipHeight: number, x: number, y: number, height: number }} args
 * @returns {{ left: number, top: number }}
 */
export function tooltipPosition({ width, tipWidth, tipHeight, x, y, height }) {
  const M = 4
  return {
    left: Math.max(M, Math.min(width - tipWidth - M, x - tipWidth / 2)),
    top: y < tipHeight + 14 ? Math.min(height - tipHeight - M, y + 14) : M,
  }
}
