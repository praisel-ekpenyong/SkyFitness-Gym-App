import { DEF } from './profile/def.js'

/** @typedef {import('./types.ts').Profile} Profile */
/** @typedef {import('./types.ts').Reminder} Reminder */

/**
 * @param {Profile} S
 * @param {Partial<Reminder>} patch
 * @param {string} tz
 */
export function setReminder(S, patch, tz) {
  S.reminder = { ...(S.reminder || DEF.reminder), ...patch, tz }
}

/**
 * @param {Pick<Partial<Profile>, 'week' | 'routines'>} S
 * @returns {Array<{ day: number, routine: { id: string, name: string } }>}
 */
export function reminderDays(S) {
  const routines = S.routines || []
  return Object.entries(S.week || {}).flatMap(([day, rid]) => {
    const routine = rid ? routines.find(x => x.id === rid) : undefined
    return routine ? [{ day: Number(day), routine }] : []
  })
}
