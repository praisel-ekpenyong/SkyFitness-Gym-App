import { fmtDur, fmtNum, fmtSigned, fmtVol } from './format.js'

/**
 * @param {{ deltas?: Record<string, number | null>, prev?: Record<string, number | null> }} rec
 * @param {string} key
 * @param {string} unit
 * @param {boolean} isCurrent
 * @returns {{ label: string, tone: 'ahead' | 'behind' | 'level' } | null}
 */
export function recapDelta(rec, key, unit, isCurrent) {
  if (isCurrent) return null
  const v = rec.deltas?.[key]
  if (v == null) return null
  const prevVal = rec.prev?.[key]
  const isAbs = prevVal === 0 || prevVal == null
  let label = ''
  if (isAbs) {
    if (key === 'vol') label = fmtSigned(v, n => fmtVol(n, unit))
    else if (key === 'durationMs') label = v ? fmtSigned(v, fmtDur) : '—'
    else label = fmtSigned(v)
  } else {
    label = fmtSigned(Math.round(v), n => fmtNum(n) + '%')
  }
  const tone = v > 0 ? 'ahead' : v < 0 ? 'behind' : 'level'
  return { label, tone }
}
