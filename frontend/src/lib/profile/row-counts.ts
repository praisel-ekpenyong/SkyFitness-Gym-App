import { isRecord } from './plain.ts'

const countRows = (rows: unknown): number => (Array.isArray(rows) ? rows.length : 0)

export function rowCounts(S: unknown): Record<string, number> {
  const profile = (isRecord(S) ? S : {}) as Record<string, unknown>
  const workouts = Array.isArray(profile.workouts) ? profile.workouts : []
  const routines = Array.isArray(profile.routines) ? profile.routines : []
  const nestedCount = (rows: unknown, key: string): number => (Array.isArray(rows) ? rows : []).reduce<number>((total, row: unknown) => {
    if (!isRecord(row)) return total
    const children = row[key]
    return total + (Array.isArray(children) ? children.length : 0)
  }, 0)
  return {
    workouts: workouts.length,
    entries: nestedCount(workouts, 'entries'),
    routines: routines.length,
    routineExercises: nestedCount(routines, 'ex'),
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
