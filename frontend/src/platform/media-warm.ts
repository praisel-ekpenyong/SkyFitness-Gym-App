import { routineReading } from '../lib/schedule.ts'
import { isoOf } from '../lib/dates.ts'
import { imgSrc, gifSrc } from '../lib/exercise-media.ts'
import type { Catalogue } from '../lib/catalogue.ts'
import type { Profile } from '../lib/types.ts'

interface WarmedExercise { id?: string }
interface WarmSource {
  active?: { id?: string, entries?: WarmedExercise[] } | null
  routines?: Array<{ id: string, name?: string, ex?: WarmedExercise[] }>
  week?: Record<string, string>
  dayPlan?: Record<string, string>
  workouts?: unknown[]
}

export function exercisesToWarm(S: WarmSource | null | undefined, iso: string, cap = 24) {
  const ids: string[] = []
  const add = (id: string | undefined) => { if (id && !ids.includes(id)) ids.push(id) }
  for (const e of S?.active?.entries || []) add(e.id)
  const [y, m, d] = iso.split('-').map(Number)
  for (let i = 0; i < 7; i++) {
    const r = routineReading(S as Profile | null | undefined, isoOf(new Date(y, m - 1, d + i))).routine
    for (const e of r?.ex || []) add(e.id)
  }
  return ids.slice(0, cap)
}

export async function warmArt(ids: string[], catalogue: Catalogue) {
  if (typeof navigator === 'undefined' || !navigator.onLine || !navigator.serviceWorker?.controller) return
  for (const id of ids) {
    const ex = catalogue.get(id)
    for (const url of [imgSrc(ex), gifSrc(ex)]) {
      if (!url) continue
      try { await fetch(url, { mode: 'cors', credentials: 'omit' }) } catch {  }
    }
  }
}
