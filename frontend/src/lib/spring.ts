export interface Moving { at: number, speed: number }

const RESPONSE_MS = 400
const PULL = 2 * Math.PI / RESPONSE_MS
const COAST_MS = 99

export function springTowards(target: number, { at, speed }: Moving, ms: number): Moving {
  const gap = at - target
  const drive = speed + PULL * gap
  const fade = Math.exp(-PULL * ms)
  return { at: target + (gap + drive * ms) * fade, speed: (speed - PULL * drive * ms) * fade }
}

export const hasSettled = (target: number, { at, speed }: Moving): boolean => Math.abs(at - target) < 0.2 && Math.abs(speed) < 0.004

export const coastsTo = ({ at, speed }: Moving): number => at + speed * COAST_MS

const GIVE = 0.55

export const resist = (over: number, room: number): number => (over * room * GIVE) / (room + GIVE * over)

export function unresist(shown: number, room: number): number {
  const within = Math.min(shown, room * 0.9)
  return (within * room) / (GIVE * (room - within))
}
