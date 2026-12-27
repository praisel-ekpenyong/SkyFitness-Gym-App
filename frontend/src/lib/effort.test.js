import { describe, it, expect } from 'vitest'
import {
  rirOf, toScale, displayScale, avgRir, effortSummary, hasEffort, effortWeeks,
  effortHistogram, isHardSet, HARD_RIR, MIN_RATED,
  stepEffort, capEffort, floorEffort, effortOf, scaleName
} from './effort.ts'
import { isoOf } from './dates.ts'

const NOW = new Date(2026, 6, 15, 12).getTime()
const daysAgo = n => { const d = new Date(NOW); d.setDate(d.getDate() - n); return d }
const W = (n, sets) => {
  const d = daysAgo(n)
  return { id: 'w' + n, date: isoOf(d), start: +d, entries: [{ id: '0025', sets: sets.map(s => ({ weight: 60, r: 8, done: true, ...s })) }] }
}
const S = (...workouts) => ({ workouts })

describe('rirOf', () => {
  it('reads RIR straight and RPE as its mirror — RPE 8 is RIR 2', () => {
    expect(rirOf({ rir: 2 })).toBe(2)
    expect(rirOf({ rpe: 8 })).toBe(2)
    expect(rirOf({ rpe: 9.5 })).toBe(0.5)
  })

  it('keeps a rated 0 and rejects everything that only looks like one', () => {
    expect(rirOf({ rir: 0 })).toBe(0)
    expect(rirOf({ rpe: 10 })).toBe(0)
    expect(rirOf({})).toBe(null)
    expect(rirOf({ rir: null })).toBe(null)
    expect(rirOf(null)).toBe(null)
  })

  it('prefers the scale the set itself was logged on when a file wrote both', () => {
    expect(rirOf({ rir: 3, rpe: 9 })).toBe(3)
  })
})

describe('toScale', () => {
  it('converts back to whichever scale is on screen', () => {
    expect(toScale('rir', 2)).toBe(2)
    expect(toScale('rpe', 2)).toBe(8)
    expect(toScale('rpe', 0)).toBe(10)
    expect(toScale('rir', null)).toBe(null)
  })

  it('does not let the round trip produce float dust', () => {
    expect(toScale('rpe', 10 - 7.5)).toBe(7.5)
  })
})

describe('displayScale', () => {
  it('follows the profile setting when it has one', () => {
    expect(displayScale({ effort: 'rpe', workouts: [] })).toBe('rpe')
    expect(displayScale({ effort: 'rir', workouts: [] })).toBe('rir')
  })

  it('shows an unrated profile the scale its imported history is written in', () => {
    expect(displayScale({ effort: 'none', ...S(W(3, [{ rpe: 8 }, { rpe: 9 }])) })).toBe('rpe')
    expect(displayScale({ effort: 'none', ...S(W(3, [{ rir: 2 }])) })).toBe('rir')
    expect(displayScale({ effort: 'none', workouts: [] })).toBe('rir')
  })
})

describe('avgRir', () => {
  it('averages the rated sets and ignores the rest', () => {
    expect(avgRir([{ rir: 1 }, { rir: 3 }])).toBe(2)
    expect(avgRir([{ rir: 1 }, {}, { rpe: 7 }])).toBe(2)
  })

  it('is null rather than 0 when nothing was rated', () => {
    expect(avgRir([{}, { rir: null }])).toBe(null)
    expect(avgRir([])).toBe(null)
    expect(avgRir(null)).toBe(null)
  })
})

describe('effortSummary', () => {
  const st = S(
    W(2, [{ rir: 1 }, { rir: 3 }, { rir: 2 }]),
    W(4, [{ rir: 0 }, { rpe: 6 }, {}]),
    W(40, [{ rir: 5 }, { rir: 5 }])
  )

  it('counts rated sets against every finished set, not against itself', () => {
    const r = effortSummary(st, 0, NOW)
    expect(r.done).toBe(8)
    expect(r.rated).toBe(7)
  })

  it('leaves unrated sets out of the average instead of reading them as failure', () => {
    const r = effortSummary(S(W(2, [{ rir: 4 }, {}, {}, {}, {}, {}])), 0, NOW)
    expect(r.rated).toBe(1)
    expect(r.avg).toBe(null)
  })

  it('waits for a real sample before reporting a number', () => {
    const few = S(W(2, Array.from({ length: MIN_RATED - 1 }, () => ({ rir: 2 }))))
    expect(effortSummary(few, 0, NOW).avg).toBe(null)
    const enough = S(W(2, Array.from({ length: MIN_RATED }, () => ({ rir: 2 }))))
    expect(effortSummary(enough, 0, NOW).avg).toBe(2)
  })

  it('counts the sets taken close to failure', () => {
    const r = effortSummary(st, 0, NOW)
    expect(r.hard).toBe(4)
    expect(r.hardPct).toBeCloseTo(4 / 7)
  })

  it('honours the window', () => {
    const r = effortSummary(st, 7, NOW)
    expect(r.rated).toBe(5)
    expect(effortSummary(st, 3, NOW).rated).toBe(3)
  })

  it('measures the window from the clock it is given, not the wall clock', () => {
    const w = W(10, [{ rir: 1 }])
    const tenDaysOn = w.start + 10 * 86400000
    expect(effortSummary(S(w), 7, w.start + 86400000).done).toBe(1)
    expect(effortSummary(S(w), 7, tenDaysOn).done).toBe(0)
  })

  it('survives a profile with no training at all', () => {
    expect(effortSummary({ workouts: [] }, 30, NOW)).toEqual({ done: 0, rated: 0, hard: 0, avg: null, hardPct: null })
  })

  it('uses the phase to separate warm-up rows', () => {
    const summary = effortSummary(S(W(1, [
      { rir: 0, phase: 'warmup' },
      { rir: 1, phase: 'work' },
      { rir: 2 }, { rir: 2 }, { rir: 2 }, { rir: 2 },
    ])), 0, NOW)
    expect(summary.done).toBe(5)
    expect(summary.rated).toBe(5)
    expect(summary.hard).toBe(5)
  })
})

describe('hasEffort', () => {
  it('decides whether the effort UI exists at all', () => {
    expect(hasEffort(S(W(2, [{ rir: 0 }])))).toBe(true)
    expect(hasEffort(S(W(2, [{ rpe: 8 }])))).toBe(true)
    expect(hasEffort(S(W(2, [{}, { rir: null }])))).toBe(false)
    expect(hasEffort({ workouts: [] })).toBe(false)
  })

  it('ignores sets that were never finished', () => {
    expect(hasEffort(S(W(2, [{ rir: 2, done: false }])))).toBe(false)
  })
})

describe('effortWeeks', () => {
  it('averages per calendar week and carries the week volume alongside', () => {
    const pts = effortWeeks(S(W(1, [{ rir: 1 }, { rir: 3 }, {}])), 0, NOW)
    expect(pts).toHaveLength(1)
    expect(pts[0].rir).toBe(2)
    expect(pts[0].n).toBe(2)
    expect(pts[0].sets).toBe(3)
  })

  it('drops a week that rests on a single tap', () => {
    expect(effortWeeks(S(W(1, [{ rir: 1 }])), 0, NOW)).toEqual([])
  })

  it('comes back oldest first, whatever order the workouts arrived in', () => {
    const pts = effortWeeks(S(W(2, [{ rir: 1 }, { rir: 1 }]), W(30, [{ rir: 3 }, { rir: 3 }])), 0, NOW)
    expect(pts.map(p => p.rir)).toEqual([3, 1])
    expect(pts[0].t).toBeLessThan(pts[1].t)
  })
})

describe('effortHistogram', () => {
  it('bins by whole steps and collapses the far end into a tail', () => {
    const h = effortHistogram(S(W(2, [{ rir: 0 }, { rir: 1.5 }, { rir: 4 }, { rir: 7 }])), 0, NOW)
    expect(h.map(b => b.n)).toEqual([1, 1, 0, 0, 2])
    expect(h[4].tail).toBe(true)
    expect(h[0].pct).toBe(0.25)
  })

  it('is all zeroes, not NaN, when nothing is rated', () => {
    const h = effortHistogram(S(W(2, [{}])), 0, NOW)
    expect(h.every(b => b.n === 0 && b.pct === 0)).toBe(true)
  })
})

describe('stepEffort', () => {
  it('starts an unrated set at the bottom of the scale, and not below it', () => {
    expect(stepEffort('rir', null, 1)).toBe(0)
    expect(stepEffort('rpe', null, 1)).toBe(6)
    expect(stepEffort('rir', null, -1)).toBe(null)
    expect(stepEffort('rpe', undefined, -1)).toBe(null)
  })

  it('steps back past the bottom of the scale to unrated instead of flooring', () => {
    expect(stepEffort('rir', 0, -1)).toBe(null)
    expect(stepEffort('rpe', 6, -1)).toBe(null)
    expect(stepEffort('rpe', 6.2, -1)).toBe(null)
    expect(stepEffort('rir', 0.4, -1)).toBe(null)
  })

  it('steps by half a point and caps at the top of the scale', () => {
    expect(stepEffort('rir', 2, 1)).toBe(2.5)
    expect(stepEffort('rir', 2, -1)).toBe(1.5)
    expect(stepEffort('rpe', 7, -1)).toBe(6.5)
    expect(stepEffort('rir', 10, 1)).toBe(10)
    expect(stepEffort('rpe', 9.8, 1)).toBe(10)
    expect(stepEffort('rir', 9.7, 1)).toBe(10)
  })

  it('rounds the stepped value to hundredths', () => {
    expect(stepEffort('rir', 2.25, 1)).toBe(2.75)
    expect(stepEffort('rpe', 7.24, 1)).toBe(7.74)
  })

  it('leaves the value alone for an unknown scale', () => {
    expect(stepEffort('bogus', 5, 1)).toBe(5)
    expect(stepEffort('bogus', null, 1)).toBe(null)
  })

  it('treats a zero step as no step, starting unrated at the scale bottom', () => {
    expect(stepEffort('rir', null, 0)).toBe(0)
    expect(stepEffort('rpe', null, 0)).toBe(6)
    expect(stepEffort('rir', 2, 0)).toBe(2)
    expect(stepEffort('rir', 12, 0)).toBe(12)
    expect(stepEffort('rpe', 3, 0)).toBe(6)
  })

  it('lands exactly on the bottom of the scale instead of dropping to unrated', () => {
    expect(stepEffort('rpe', 6.5, -1)).toBe(6)
    expect(stepEffort('rir', 0.5, -1)).toBe(0)
    expect(stepEffort('rpe', 5, 1)).toBe(5.5)
  })
})

describe('capEffort and floorEffort', () => {
  it('caps a rating at the top of its scale without raising a low one', () => {
    expect(capEffort('rpe', 12)).toBe(10)
    expect(capEffort('rir', 3)).toBe(3)
    expect(capEffort('rpe', 3)).toBe(3)
    expect(capEffort('rir', null)).toBe(null)
    expect(capEffort('bogus', 99)).toBe(99)
    expect(capEffort('rir', undefined)).toBe(undefined)
  })

  it('floors a rating at the bottom of its scale without lowering a high one', () => {
    expect(floorEffort('rpe', 3)).toBe(6)
    expect(floorEffort('rir', -2)).toBe(0)
    expect(floorEffort('rpe', 9)).toBe(9)
    expect(floorEffort('rir', null)).toBe(null)
    expect(floorEffort('bogus', -5)).toBe(-5)
  })
})

describe('effortOf and scaleName', () => {
  it('reads a stored scale and treats anything else as none', () => {
    expect(effortOf({ effort: 'rir' })).toBe('rir')
    expect(effortOf({ effort: 'rpe' })).toBe('rpe')
    expect(effortOf({ effort: 'none' })).toBe('none')
    expect(effortOf({ effort: 'bogus' })).toBe('none')
    expect(effortOf({})).toBe('none')
    expect(effortOf(null)).toBe('none')
    expect(effortOf(undefined)).toBe('none')
  })

  it('names the two scales as the lifter sees them', () => {
    expect(scaleName('rir')).toBe('RIR')
    expect(scaleName('rpe')).toBe('RPE')
  })
})

describe('displayScale ties and warm-ups', () => {
  it('falls back to RIR when both scales are equally present', () => {
    expect(displayScale({ effort: 'none', ...S(W(3, [{ rir: 2 }, { rpe: 8 }])) })).toBe('rir')
    expect(displayScale(null)).toBe('rir')
  })

  it('lets the profile setting win over a history written in the other scale', () => {
    expect(displayScale({ effort: 'rir', ...S(W(3, [{ rpe: 8 }, { rpe: 9 }])) })).toBe('rir')
    expect(displayScale({ effort: 'rpe', ...S(W(3, [{ rir: 1 }, { rir: 2 }])) })).toBe('rpe')
  })

  it('does not count warm-up sets when picking the scale', () => {
    const warmRpe = W(3, [
      { rpe: 8, phase: 'warmup' }, { rpe: 9, phase: 'warmup' }, { rir: 2 },
    ])
    expect(displayScale({ effort: 'none', ...S(warmRpe) })).toBe('rir')
  })
})

describe('effort windows at the edge', () => {
  const at = offset => ({
    workouts: [{
      id: 'w',
      date: isoOf(new Date(NOW + offset)),
      start: NOW + offset,
      entries: [{ id: 'x', sets: [{ weight: 60, r: 8, done: true, rir: 1 }] }],
    }],
  })

  it('excludes a workout logged exactly at the window edge', () => {
    expect(effortSummary(at(-7 * 86400000), 7, NOW).done).toBe(0)
    expect(effortSummary(at(-7 * 86400000 + 1), 7, NOW).done).toBe(1)
  })

  it('reads a missing profile as no effort at all', () => {
    expect(effortSummary(null, 0, NOW)).toEqual({ done: 0, rated: 0, hard: 0, avg: null, hardPct: null })
    expect(hasEffort(null)).toBe(false)
    expect(hasEffort(undefined)).toBe(false)
  })

  it('skips a missing workout in the list and counts the rest', () => {
    const S2 = { workouts: [null, W(2, [{ rir: 1 }])] }
    expect(hasEffort(S2)).toBe(true)
    expect(effortSummary(S2, 0, NOW).done).toBe(1)
  })

  it('reports the hard share once the sample is exactly large enough', () => {
    const enough = S(W(2, Array.from({ length: MIN_RATED }, () => ({ rir: 2 }))))
    expect(effortSummary(enough, 0, NOW).hardPct).toBe(1)
    const few = S(W(2, Array.from({ length: MIN_RATED - 1 }, () => ({ rir: 2 }))))
    expect(effortSummary(few, 0, NOW).hardPct).toBe(null)
  })
})

describe('effortWeeks window and week start', () => {
  it('stamps each point on the Monday of its week', () => {
    const pts = effortWeeks(S(W(1, [{ rir: 1 }, { rir: 3 }])), 0, NOW)
    expect(pts[0].t).toBe(new Date(2026, 6, 13, 12).getTime())
  })

  it('leaves weeks outside the window out', () => {
    const pts = effortWeeks(S(W(30, [{ rir: 3 }, { rir: 3 }]), W(1, [{ rir: 1 }, { rir: 1 }])), 7, NOW)
    expect(pts.map(p => p.rir)).toEqual([1])
  })
})

describe('effortHistogram clamping', () => {
  it('puts out-of-range ratings in the first and tail bins', () => {
    const h = effortHistogram(S(W(2, [{ rir: -1 }, { rir: 0 }, { rir: 3.9 }, { rir: 4 }, { rir: 100 }])), 0, NOW)
    expect(h.map(b => b.n)).toEqual([2, 0, 0, 1, 2])
    expect(h.map(b => b.tail)).toEqual([false, false, false, false, true])
    expect(h[0].pct).toBe(0.4)
  })

  it('leaves workouts outside the window out of the bins', () => {
    const h = effortHistogram(S(W(30, [{ rir: 0 }]), W(1, [{ rir: 1 }])), 7, NOW)
    expect(h.map(b => b.n)).toEqual([0, 1, 0, 0, 0])
  })
})

describe('isHardSet', () => {
  it('draws the line at the effort that actually drives adaptation', () => {
    expect(isHardSet({ rir: HARD_RIR })).toBe(true)
    expect(isHardSet({ rir: HARD_RIR + 0.5 })).toBe(false)
    expect(isHardSet({ rpe: 10 })).toBe(true)
    expect(isHardSet({})).toBe(false)
  })
})
