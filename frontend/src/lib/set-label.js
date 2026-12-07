import { isBodyweight } from './set-row.js'
import { plannedMode } from './set-row.js'
import { EFFORT } from './effort-scales.js'
import { fmtNum, fmtSigned, fmtSec } from './format.js'

/** @typedef {import('./types.js').SetRow} SetRow */
/** @typedef {import('./types.js').Target} Target */
/** @typedef {import('./catalogue.js').Catalogue} Catalogue */

/** @param {SetRow | null | undefined} s */
const effortTail = s => {
  const k = s?.rir != null ? 'rir' : s?.rpe != null ? 'rpe' : null
  if (!k) return ''
  const v = k === 'rir' ? s?.rir : s?.rpe
  return v != null ? ` (${EFFORT[k].hd} ${fmtNum(v)})` : ''
}

/**
 * @param {string} id
 * @param {SetRow} s
 * @param {Catalogue} catalogue - The exercises the id is looked up in.
 * @param {Partial<Target> & { id?: string, perSide?: boolean }} [cfg]
 * @returns {string}
 */
export function setLabel(id, s, catalogue, cfg) {
  const c = cfg || { id }
  const mode = plannedMode(c, catalogue)
  const w = Number(s.weight)
  if (mode === 'cardio') return `${s.min || 0} min @ ${fmtNum(s.speed || 0)} km/h`
  if (mode === 'time') return fmtSec(Number(s.sec) || 0) + (w > 0 ? ` · ${fmtNum(w)}` : '')
  const reps = s.r || 0
  if (isBodyweight({ ...c, id: c.id ?? id }, catalogue)) {
    const load = w > 0 ? `${fmtSigned(w)} × ` : ''
    return `${load}${reps}` + effortTail(s)
  }
  return `${fmtNum(s.weight || 0)}×${reps}` + effortTail(s)
}
