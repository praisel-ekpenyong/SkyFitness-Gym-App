import { useEffect, useState } from 'react'

const GUARD_MS = 1000

export function useTapGuard(place: string, { fromStart = false }: { fromStart?: boolean } = {}) {
  const [ready, setReady] = useState<string | null>(fromStart ? null : place)
  useEffect(() => {
    const wake = setTimeout(() => setReady(place), GUARD_MS)
    return () => clearTimeout(wake)
  }, [place])
  const paused = ready !== place
  return { paused, tap: (fn: () => void) => () => { if (!paused) fn() } }
}
