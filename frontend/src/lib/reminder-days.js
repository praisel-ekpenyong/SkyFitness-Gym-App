/** @typedef {import('./types.js').Profile} Profile */

/**
 * The weekdays that have a Routine to remind about.
 * @param {Pick<Profile, 'week' | 'routines'> | Partial<Profile>} S
 * @returns {Array<{ day: number, routine: { id: string, name: string } }>} day is getDay() 0…6
 */
export function reminderDays(S) {
  const routines = S.routines || []
  return Object.entries(S.week || {}).flatMap(([day, rid]) => {
    const routine = rid ? routines.find(x => x.id === rid) : undefined
    return routine ? [{ day: Number(day), routine }] : []
  })
}
