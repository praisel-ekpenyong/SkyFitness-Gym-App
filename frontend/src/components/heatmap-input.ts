interface DaySpot { day: string, x: number, y: number }

export function nearestDay(spots: DaySpot[], x: number, y: number, reach: number): string | null {
  let best = null, bestAway = reach
  for (const spot of spots) {
    const away = Math.hypot(spot.x - x, spot.y - y)
    if (away <= bestAway) { best = spot.day; bestAway = away }
  }
  return best
}

export function dayAfterKey(key: string, days: string[], from: string): string | null {
  const at = days.indexOf(from)
  if (key === 'Home') return days.at(0) ?? null
  if (key === 'End') return days.at(-1) ?? null
  if (key === 'ArrowLeft' || key === 'ArrowUp') return days[Math.max(0, at - 1)] ?? null
  if (key === 'ArrowRight' || key === 'ArrowDown') return days[Math.min(days.length - 1, at + 1)] ?? null
  return null
}
