import { weekKey, mondayOf, workoutTimestamp, assertClock, DAY_MS, parseDay } from './dates.ts'
import { doneWorkSets } from './set-row.ts'
import { EFFORT } from './effort-scales.ts'

import type { Profile, Workout, Entry, SetRow, EffortScale } from './types.ts'

export function stepEffort(kind: 'rir' | 'rpe', cur: number | null | undefined, dir: number): number | null {
  const e = EFFORT[kind]
  if (!e) return cur ?? null
  if (cur == null) return dir < 0 ? null : e.min
  const n = Math.round((cur + dir * e.step) * 100) / 100
  if (dir < 0 && n < e.min) return null
  return dir > 0 ? Math.min(e.max, n) : Math.max(e.min, n)
}

export const capEffort = <Value extends number | null | undefined>(kind: 'rir' | 'rpe', v: Value): Value | number =>
  (v == null || !EFFORT[kind] ? v : Math.min(EFFORT[kind].max, v))

export const floorEffort = <Value extends number | null | undefined>(kind: 'rir' | 'rpe', v: Value): Value | number =>
  (v == null || !EFFORT[kind] ? v : Math.max(EFFORT[kind].min, v))

export const effortOf = (S: Profile | null | undefined): EffortScale => {
  const e = S && S.effort
  return e === 'none' || e === 'rir' || e === 'rpe' ? e : 'none'
}

export const HARD_RIR = 3
export const MIN_RATED = 5

export const rirOf = (s: Partial<SetRow> | null | undefined): number | null =>
  !s ? null : s.rir != null ? s.rir : s.rpe != null ? 10 - s.rpe : null

export function toScale(kind: 'rir' | 'rpe', rir: number): number
export function toScale(kind: 'rir' | 'rpe', rir: number | null | undefined): number | null
export function toScale(kind: 'rir' | 'rpe', rir: number | null | undefined): number | null {
  return rir == null ? null : Math.round((kind === 'rpe' ? 10 - rir : rir) * 10) / 10
}

export function displayScale(S: Profile | null | undefined): 'rir' | 'rpe' {
  const k = effortOf(S)
  if (k === 'rir' || k === 'rpe') return k
  let rir = 0, rpe = 0
  eachDoneSet(S, s => { if (s.rir != null) rir++; else if (s.rpe != null) rpe++ })
  return rpe > rir ? 'rpe' : 'rir'
}
export const scaleName = (kind: 'rir' | 'rpe'): string => EFFORT[kind].hd

function eachDoneSet(S: Profile | null | undefined, fn: (set: SetRow, workout: Workout, entry: Entry) => void) {
  for (const w of S?.workouts || []) {
    for (const e of w?.entries || []) {
      for (const s of doneWorkSets(e)) fn(s, w, e)
    }
  }
}

const inWindow = (w: Workout, days: number | undefined, now: number): boolean =>
  !days || workoutTimestamp(w) > now - days * DAY_MS

export const avgRir = (sets: Array<SetRow> | null | undefined): number | null => {
  const vs = (sets || []).map(rirOf).filter(v => v != null)
  return vs.length ? vs.reduce((a, b) => a + b, 0) / vs.length : null
}

export function effortSummary(S: Profile | null | undefined, days: number | undefined, now: number) {
  assertClock(now)
  let done = 0, rated = 0, sum = 0, hard = 0
  eachDoneSet(S, (s, w) => {
    if (!inWindow(w, days, now)) return
    done++
    const r = rirOf(s)
    if (r == null) return
    rated++; sum += r
    if (r <= HARD_RIR) hard++
  })
  return {
    done, rated, hard,
    avg: rated >= MIN_RATED ? sum / rated : null,
    hardPct: rated >= MIN_RATED ? hard / rated : null
  }
}

export function hasEffort(S: Profile | null | undefined): boolean {
  let any = false
  eachDoneSet(S, s => { if (!any && rirOf(s) != null) any = true })
  return any
}

export function effortWeeks(S: Profile | null | undefined, days: number | undefined, now: number) {
  assertClock(now)
  const wk: Map<string,{ k: string; t: number; sum: number; n: number; sets: number }> = new Map()
  eachDoneSet(S, (s, w) => {
    if (!inWindow(w, days, now)) return
    const k = weekKey(w.date)
    let e = wk.get(k)
    if (!e) wk.set(k, e = { k, t: mondayNoon(w.date), sum: 0, n: 0, sets: 0 })
    e.sets++
    const r = rirOf(s)
    if (r != null) { e.sum += r; e.n++ }
  })
  return [...wk.values()].filter(e => e.n >= 2).sort((a, b) => a.t - b.t)
    .map(e => ({ t: e.t, rir: e.sum / e.n, n: e.n, sets: e.sets }))
}
const mondayNoon = (iso: string): number => parseDay(mondayOf(iso)).getTime()

export const BUCKETS = 4
export function effortHistogram(S: Profile | null | undefined, days: number | undefined, now: number) {
  assertClock(now)
  const bins: number[] = new Array(BUCKETS + 1).fill(0)
  let rated = 0
  eachDoneSet(S, (s, w) => {
    if (!inWindow(w, days, now)) return
    const r = rirOf(s)
    if (r == null) return
    rated++
    bins[Math.min(BUCKETS, Math.max(0, Math.floor(r)))]++
  })
  return bins.map((n, i) => ({ rir: i, tail: i === BUCKETS, n, pct: rated ? n / rated : 0 }))
}

export const isHardSet = (s: Partial<SetRow> | null | undefined): boolean => { const r = rirOf(s); return r != null && r <= HARD_RIR }
