/** @typedef {import('./types.js').Profile} Profile */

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
