import { describe, expect, it } from 'vitest'
import { chartDomain, chartScaleX, chartScaleY, chartTimeRange, nearestPoint, thinXTicks, tooltipPosition, xTicks, yTickValues } from './chart-scale.js'

describe('chartDomain', () => {
  it('pads the data range on both sides', () => {
    expect(chartDomain([10, 20], null)).toEqual({ ymin: 8.8, ymax: 21.2 })
  })

  it('widens the domain to include a goal outside the data', () => {
    expect(chartDomain([10, 20], 30)).toEqual({ ymin: 7.6, ymax: 32.4 })
    expect(chartDomain([10, 20], 5)).toEqual({ ymin: 3.2, ymax: 21.8 })
  })

  it('ignores a goal that is not a finite number', () => {
    expect(chartDomain([10, 20], Infinity)).toEqual({ ymin: 8.8, ymax: 21.2 })
    expect(chartDomain([10, 20], -Infinity)).toEqual({ ymin: 8.8, ymax: 21.2 })
    expect(chartDomain([10, 20], NaN)).toEqual({ ymin: 8.8, ymax: 21.2 })
  })

  it('gives a flat series a domain to draw on', () => {
    expect(chartDomain([50, 50], null)).toEqual({ ymin: 48.76, ymax: 51.24 })
  })
})

describe('chartTimeRange', () => {
  it('spans the first to the last point', () => {
    expect(chartTimeRange([{ t: 100 }, { t: 400 }])).toEqual({ t0: 100, t1: 400 })
  })

  it('gives an unusable last time (0 or NaN, as a missing timestamp reads) a span of one past the first', () => {
    expect(chartTimeRange([{ t: 100 }, { t: 0 }])).toEqual({ t0: 100, t1: 101 })
    expect(chartTimeRange([{ t: 100 }, { t: NaN }])).toEqual({ t0: 100, t1: 101 })
  })
})

describe('chartScaleX', () => {
  it('places the ends of the time range at the padding edges on a 340-wide chart', () => {
    const X = chartScaleX({ t0: 0, t1: 100, width: 340, padL: 34, padR: 8 })
    expect(X(0)).toBe(34)
    expect(X(50)).toBe(183)
    expect(X(100)).toBe(332)
  })

  it('offsets from a non-zero start time', () => {
    const X = chartScaleX({ t0: 1000, t1: 1100, width: 340, padL: 34, padR: 8 })
    expect(X(1000)).toBe(34)
    expect(X(1050)).toBe(183)
    expect(X(1100)).toBe(332)
  })

  it('centres a single point in time', () => {
    const X = chartScaleX({ t0: 42, t1: 42, width: 340, padL: 34, padR: 8 })
    expect(X(42)).toBe(183)
  })
})

describe('chartScaleY', () => {
  it('places the maximum at the top and the minimum at the bottom', () => {
    const Y = chartScaleY({ ymin: 0, ymax: 100, height: 150, padT: 10, padB: 22, invert: false })
    expect(Y(100)).toBe(10)
    expect(Y(50)).toBe(69)
    expect(Y(0)).toBe(128)
  })

  it('maps from a non-zero domain minimum', () => {
    const Y = chartScaleY({ ymin: 50, ymax: 150, height: 150, padT: 10, padB: 22, invert: false })
    expect(Y(150)).toBe(10)
    expect(Y(100)).toBe(69)
    expect(Y(50)).toBe(128)
  })

  it('flips the axis when inverted, so the maximum sits at the bottom', () => {
    const Y = chartScaleY({ ymin: 0, ymax: 100, height: 150, padT: 10, padB: 22, invert: true })
    expect(Y(100)).toBe(128)
    expect(Y(0)).toBe(10)
  })
})

describe('yTickValues', () => {
  it('chooses round steps that cover the domain', () => {
    expect(yTickValues(8.8, 21.2)).toEqual([10, 15, 20])
    expect(yTickValues(0, 100)).toEqual([0, 50, 100])
    expect(yTickValues(0, 30)).toEqual([0, 10, 20, 30])
  })

  it('crosses zero with symmetric round steps', () => {
    expect(yTickValues(-12.4, 12.4)).toEqual([-10, 0, 10])
  })

  it('uses the two-and-a-half step when the range calls for it', () => {
    expect(yTickValues(0, 7.5)).toEqual([0, 2.5, 5, 7.5])
  })

  it('drops to unit steps for a narrow domain, the flat-series case', () => {
    expect(yTickValues(48.76, 51.24)).toEqual([49, 50, 51])
  })

  it('omits the partial steps at the domain edges, their labels would sit outside the pad', () => {
    expect(yTickValues(3.2, 21.8)).toEqual([10, 20])
  })
})

describe('xTicks', () => {
  it('lands on the first of each month inside the range', () => {
    const ticks = xTicks(new Date(2026, 0, 15).getTime(), new Date(2026, 3, 10).getTime(), false)
    expect(ticks).toEqual([
      { t: new Date(2026, 1, 1).getTime(), month: 1, anchor: 'middle' },
      { t: new Date(2026, 2, 1).getTime(), month: 2, anchor: 'middle' },
      { t: new Date(2026, 3, 1).getTime(), month: 3, anchor: 'middle' },
    ])
  })

  it('includes a month starting exactly at the end of the range', () => {
    const ticks = xTicks(new Date(2026, 0, 15).getTime(), new Date(2026, 1, 1).getTime(), false)
    expect(ticks).toEqual([{ t: new Date(2026, 1, 1).getTime(), month: 1, anchor: 'middle' }])
  })

  it('crosses the year boundary to January', () => {
    const ticks = xTicks(new Date(2025, 11, 20).getTime(), new Date(2026, 1, 10).getTime(), false)
    expect(ticks.map(tk => tk.month)).toEqual([0, 1])
    expect(ticks[0].t).toBe(new Date(2026, 0, 1).getTime())
  })

  it('falls back to thirds of the range, anchored start middle end, when no month starts inside it', () => {
    const t0 = new Date(2026, 0, 15).getTime(), t1 = new Date(2026, 0, 20).getTime()
    expect(xTicks(t0, t1, false)).toEqual([
      { t: t0, month: 0, day: 15, anchor: 'start' },
      { t: (t0 + t1) / 2, month: 0, day: 17, anchor: 'middle' },
      { t: t1, month: 0, day: 20, anchor: 'end' },
    ])
  })

  it('draws no x ticks for a single point', () => {
    const t = new Date(2026, 0, 15).getTime()
    expect(xTicks(t, t, true)).toEqual([])
  })
})

describe('thinXTicks', () => {
  const ticks = Array.from({ length: 15 }, (_, i) => ({ t: i }))

  it('keeps every third tick on a narrow chart', () => {
    expect(thinXTicks(ticks, 340).map(tk => tk.t)).toEqual([0, 3, 6, 9, 12])
  })

  it('keeps every second tick on a wide chart', () => {
    expect(thinXTicks(ticks, 800).map(tk => tk.t)).toEqual([0, 2, 4, 6, 8, 10, 12, 14])
  })

  it('treats a chart exactly 480 wide as wide', () => {
    expect(thinXTicks(ticks, 480).map(tk => tk.t)).toEqual([0, 2, 4, 6, 8, 10, 12, 14])
  })

  it('keeps a small set whole', () => {
    expect(thinXTicks(ticks.slice(0, 3), 340)).toEqual([{ t: 0 }, { t: 1 }, { t: 2 }])
  })
})

describe('nearestPoint', () => {
  const pts = [{ x: 10, v: 'a' }, { x: 50, v: 'b' }, { x: 90, v: 'c' }]

  it('picks the closest point to the pointer', () => {
    expect(nearestPoint(pts, 44).v).toBe('b')
    expect(nearestPoint(pts, 4).v).toBe('a')
    expect(nearestPoint(pts, 400).v).toBe('c')
  })

  it('keeps the earlier point when the pointer is exactly between two', () => {
    expect(nearestPoint(pts, 30).v).toBe('a')
  })
})

describe('tooltipPosition', () => {
  const base = { width: 340, tipWidth: 120, tipHeight: 30, height: 150 }

  it('centres the tooltip on the point, tucked below it near the top', () => {
    expect(tooltipPosition({ ...base, x: 170, y: 5 })).toEqual({ left: 110, top: 19 })
  })

  it('clamps against the left and right edges of the chart', () => {
    expect(tooltipPosition({ ...base, x: 10, y: 100 }).left).toBe(4)
    expect(tooltipPosition({ ...base, x: 330, y: 100 }).left).toBe(216)
  })

  it('puts the tooltip at the top margin when the point is low enough', () => {
    expect(tooltipPosition({ ...base, x: 170, y: 100 }).top).toBe(4)
    expect(tooltipPosition({ ...base, x: 170, y: 44 }).top).toBe(4)
  })

  it('tucks the tooltip below the point until it would pass the bottom of the chart', () => {
    expect(tooltipPosition({ ...base, x: 170, y: 30 }).top).toBe(44)
    expect(tooltipPosition({ ...base, height: 60, x: 170, y: 40 }).top).toBe(26)
  })
})
