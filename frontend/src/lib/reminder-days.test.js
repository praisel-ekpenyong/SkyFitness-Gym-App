import { describe, expect, it } from 'vitest'
import { reminderDays, setReminder } from './reminder-days.ts'

describe('setReminder', () => {
  it('merges a patch over the stored reminder and stamps the device timezone last', () => {
    const S = { reminder: { on: false, time: '08:00', tz: 'Europe/London' } }
    setReminder(S, { on: true, tz: 'ignored' }, 'Pacific/Kiritimati')
    expect(S.reminder).toEqual({ on: true, time: '08:00', tz: 'Pacific/Kiritimati' })
  })

  it('starts from the default reminder when none is stored', () => {
    const S = {}
    setReminder(S, { time: '07:30' }, 'Europe/London')
    expect(S.reminder).toEqual({ on: false, time: '07:30', tz: 'Europe/London' })
  })

  it('re-stamps only the timezone when the patch is empty', () => {
    const S = { reminder: { on: true, time: '06:00', tz: 'Europe/London' } }
    setReminder(S, {}, 'America/New_York')
    expect(S.reminder).toEqual({ on: true, time: '06:00', tz: 'America/New_York' })
  })
})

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
