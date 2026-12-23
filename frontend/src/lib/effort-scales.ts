type EffortScales = Record<'rir' | 'rpe', { f: 'rir' | 'rpe', hd: string, step: number, min: number, max: number, zeroIsRating: boolean }>

export const EFFORT: EffortScales = {
  rir: { f: 'rir', hd: 'RIR', step: 0.5, min: 0, max: 10, zeroIsRating: true },
  rpe: { f: 'rpe', hd: 'RPE', step: 0.5, min: 6, max: 10, zeroIsRating: false }
}

export function readEffort(raw: unknown, kind: 'rir' | 'rpe'): number | null {
  if (typeof raw !== 'number' && typeof raw !== 'string') return null
  const text = String(raw).trim()
  if (!text) return null
  const n = parseFloat(text.replace(',', '.'))
  if (!isFinite(n) || n < 0 || (n === 0 && !EFFORT[kind].zeroIsRating)) return null
  return Math.min(EFFORT[kind].max, n)
}
