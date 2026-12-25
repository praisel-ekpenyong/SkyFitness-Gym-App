import type { Profile, Routine } from '../types.ts'

export function ownCopy(S: Pick<Profile, 'routines' | 'week'>, name: string, exIds: string[]): Routine | undefined {
  const scheduled = new Set(Object.values(S.week || {}))
  const copies = (Array.isArray(S.routines) ? S.routines : []).filter(routine => {
    const has = new Set((routine?.ex || []).map(row => row.id))
    return routine?.name === name && exIds.filter(id => has.has(id)).length * 2 >= exIds.length
  })
  return copies.find(routine => scheduled.has(routine.id)) ?? copies[0]
}
