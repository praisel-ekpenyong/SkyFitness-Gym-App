import { DEF } from './profile/def.ts'

import type { Profile, Reminder } from './types.ts'

export function setReminder(S: Profile, patch: Partial<Reminder>, tz: string) {
  S.reminder = { ...(S.reminder || DEF.reminder), ...patch, tz }
}

export function reminderDays(S: Pick<Partial<Profile>,'week' | 'routines'>): Array<{ day: number; routine: { id: string; name: string } }> {
  const routines = S.routines || []
  return Object.entries(S.week || {}).flatMap(([day, rid]) => {
    const routine = rid ? routines.find(x => x.id === rid) : undefined
    return routine ? [{ day: Number(day), routine }] : []
  })
}
