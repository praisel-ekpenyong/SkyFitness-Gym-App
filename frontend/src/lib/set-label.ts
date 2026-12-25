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
