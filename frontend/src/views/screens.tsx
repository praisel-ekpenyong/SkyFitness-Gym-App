import { lazy, useState } from 'react'
import type { ComponentType } from 'react'

function screen<Props extends object>(load: () => Promise<{ default: ComponentType<Props> }>) {
  let ready: ComponentType<Props> | null = null
  const fetch = () => load().then(m => { ready = m.default; return m })
  const Late = lazy(fetch)
  function Screen(props: Props) {
    const [Page] = useState<ComponentType<Props>>(() => ready ?? Late)
    return <Page {...props} />
  }
  return { Screen, fetch }
}

const plan = screen(() => import('./Plan.tsx'))
const routines = screen(() => import('./Routines.tsx'))
const routineEdit = screen(() => import('./RoutineEdit.tsx'))
const workout = screen(() => import('./Workout.tsx'))
const stats = screen(() => import('./Stats.tsx'))
const history = screen(() => import('./History.tsx'))
const library = screen(() => import('./Library.tsx'))
const settings = screen(() => import('./Settings.tsx'))

export const Plan = plan.Screen
export const Routines = routines.Screen
export const RoutineEdit = routineEdit.Screen
export const Workout = workout.Screen
export const Stats = stats.Screen
export const History = history.Screen
export const Library = library.Screen
export const Settings = settings.Screen

export const warmScreens = () => [workout, plan, routineEdit, routines, stats, history, library, settings]
  .forEach(({ fetch }) => { fetch().catch(() => {}) })
