import { fmtDur, fmtNum, fmtSigned, fmtVol } from './format.ts'

type DeltaKey = 'vol' | 'sets' | 'workouts' | 'durationMs'
interface RecapDeltaRec { deltas?: Record<DeltaKey, number | null>, prev?: Record<DeltaKey, number | null> }

export function recapDelta(rec: RecapDeltaRec, key: DeltaKey, unit: string, isCurrent: boolean): { label: string; tone: 'ahead' | 'behind' | 'level' } | null {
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
