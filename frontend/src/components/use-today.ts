import { useSyncExternalStore } from 'react'
import { todayISO } from '../lib/dates.ts'

function subscribe(check: () => void) {
  const interval = setInterval(check, 60_000)
  document.addEventListener('visibilitychange', check)
  return () => {
    clearInterval(interval)
    document.removeEventListener('visibilitychange', check)
  }
}

export const useToday = (): string => useSyncExternalStore(subscribe, todayISO)
