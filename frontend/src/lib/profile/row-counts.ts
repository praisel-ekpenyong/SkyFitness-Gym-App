import { isRecord } from './plain.ts'

const countRows = (rows: unknown): number => (Array.isArray(rows) ? rows.length : 0)

const childRows = (rows: unknown[], key: string): unknown[] => rows.flatMap((row): unknown[] => {
  const children = isRecord(row) ? row[key] : null
  return Array.isArray(children) ? children : []
})

export function rowCounts(S: unknown): Record<string, number> {
  const profile = (isRecord(S) ? S : {}) as Record<string, unknown>
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  const unreadableSets = childRows(childRows(workouts, 'entries'), 'sets').filter(set => !isRecord(set)).length
  return {
    workouts: workouts.length,
    entries: childRows(workouts, 'entries').length,
    unreadableSets,
    routines: routines.length,
    routineExercises: childRows(routines, 'ex').length,
    bodyweight: countRows(profile.bodyweight),
    customEx: countRows(profile.customEx),
    favorites: countRows(profile.favorites),
    week: isRecord(profile.week) ? Object.keys(profile.week).length : 0,
    dayPlan: isRecord(profile.dayPlan) ? Object.keys(profile.dayPlan).length : 0,
  }
}

export function droppedRows(before: Record<string, number>, after: Record<string, number>): Record<string, number> {
  return Object.fromEntries(Object.entries(before)
    .map(([collection, count]): [string, number] => [collection, count - after[collection]])
    .filter(([, dropped]) => dropped > 0))
}

export const totalOf = (dropped: Record<string, number | undefined>): number =>
  Object.values(dropped).reduce<number>((total, n) => total + (n ?? 0), 0)
