export interface DragSample { y: number, at: number }

const RECENT_MS = 100
const MIN_DISTANCE = 20
const MIN_SPEED = 0.5
const MIN_RISE = 8

export const recentSamples = (samples: readonly DragSample[], now: number): DragSample[] => samples.filter(s => now - s.at <= RECENT_MS)

export function isDownwardFlick(samples: readonly DragSample[], releasedAt: number): boolean {
  const recent = recentSamples(samples, releasedAt)
  const first = recent.at(0), last = recent.at(-1)
  if (!first || !last) return false
  const distance = last.y - first.y
  return distance >= MIN_DISTANCE && distance >= MIN_SPEED * (releasedAt - first.at)
}

export function isHeadingUp(samples: readonly DragSample[], releasedAt: number): boolean {
  const recent = recentSamples(samples, releasedAt)
  const first = recent.at(0), last = recent.at(-1)
  return !!first && !!last && first.y - last.y >= MIN_RISE
}
