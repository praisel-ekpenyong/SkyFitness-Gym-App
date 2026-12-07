import { describe, expect, it } from 'vitest'
import { reminderDays } from './reminder-days.js'

describe('reminderDays', () => {
  const routines = [{ id: 'a', name: 'Push' }, { id: 'b', name: 'Pull' }]

  it('lists each weekday whose Routine exists, with that Routine', () => {
    expect(reminderDays({ week: { 1: 'a', 3: 'b' }, routines })).toEqual([
      { day: 1, routine: routines[0] },
      { day: 3, routine: routines[1] },
    ])
  })

  it('skips rest days and weekdays pointing at a missing Routine', () => {
    expect(reminderDays({ week: { 0: null, 1: '', 2: 'gone', 4: 'a' }, routines })).toEqual([{ day: 4, routine: routines[0] }])
  })

  it('copes with no week or no routines', () => {
    expect(reminderDays({})).toEqual([])
    expect(reminderDays({ week: { 1: 'a' } })).toEqual([])
  })
})
