import { isBodyweight } from './set-row.ts'
import { loggedMode } from './set-row.ts'
import { EFFORT } from './effort-scales.ts'
import { fmtLoad, fmtNum, fmtSigned, fmtSec } from './format.ts'

import type { SetRow, Target } from './types.ts'
import type { Catalogue } from './catalogue.ts'

const effortTail = (s: SetRow | null | undefined) => {
  const k = s?.rir != null ? 'rir' : s?.rpe != null ? 'rpe' : null
  if (!k) return ''
  const v = k === 'rir' ? s?.rir : s?.rpe
  return v != null ? ` (${EFFORT[k].hd} ${fmtNum(v)})` : ''
}

export function setLabel(id: string, s: SetRow, catalogue: Catalogue, cfg?: (Partial<Target> & { id?: string; perSide?: boolean }) | null): string {
  const c = cfg || { id }
  const mode = loggedMode(s, { target: c })
  const w = Number(s.weight)
  if (mode === 'cardio') return `${s.min || 0} min @ ${fmtNum(s.speed || 0)} km/h`
  if (mode === 'time') return fmtSec(Number(s.sec) || 0) + (w > 0 ? ` · ${fmtLoad(w)}` : '')
  const reps = s.r || 0
  if (isBodyweight({ ...c, id: c.id ?? id }, catalogue)) {
    const load = w > 0 ? `${fmtSigned(w, fmtLoad)} × ` : ''
    return `${load}${reps}` + effortTail(s)
  }
  return `${fmtLoad(s.weight || 0)}×${reps}` + effortTail(s)
}

type SetConfig = Parameters<typeof setLabel>[3]
interface SameSets { load: string, count: string }

export function sameSets(id: string, sets: SetRow[], catalogue: Catalogue, unit: string, cfg?: SetConfig): SameSets | null {
  const [first, ...others] = sets
  if (!first || !others.length) return null
  const label = setLabel(id, first, catalogue, cfg)
  if (others.some(s => setLabel(id, s, catalogue, cfg) !== label)) return null
  const mode = loggedMode(first, { target: cfg || { id } })
  const times = (what: string) => `${sets.length} × ${what}`
  const w = Number(first.weight) || 0
  if (mode === 'cardio') return { load: '', count: times(label) }
  if (mode === 'time') return { load: w > 0 ? `${fmtLoad(w)} ${unit}` : '', count: times(fmtSec(Number(first.sec) || 0)) }
  const count = times(String(first.r || 0)) + effortTail(first)
  if (isBodyweight({ ...cfg, id: cfg?.id ?? id }, catalogue)) return { load: w > 0 ? `${fmtSigned(w, fmtLoad)} ${unit}` : '', count }
  return { load: `${fmtLoad(w)} ${unit}`, count }
}

export function setsLabel(id: string, sets: SetRow[], catalogue: Catalogue, unit: string, cfg?: SetConfig, between = ', '): string {
  const same = sameSets(id, sets, catalogue, unit, cfg)
  if (same) return [same.load, same.count].filter(Boolean).join(', ')
  return sets.map(s => setLabel(id, s, catalogue, cfg)).join(between)
}
