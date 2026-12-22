export function timerFraction(left: number, total: number): number {
  return total > 0 ? Math.max(0, Math.min(1, left / total)) : 0
}
