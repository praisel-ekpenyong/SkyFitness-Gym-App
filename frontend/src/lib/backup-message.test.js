import { describe, expect, it } from 'vitest'
import { restoreMessage } from './backup-message.ts'
import { freshProfile } from './profile/index.ts'

const profileWith = (...dates) => ({
  ...freshProfile(),
  workouts: dates.map((date, i) => ({ id: 'w' + i, date, start: i, end: i + 1, routineId: null, name: 'Push', bw: null, entries: [] })),
})

/** @param {Parameters<typeof restoreMessage>} args */
const lines = (...args) => restoreMessage(...args).replaceAll('\u00a0', ' ').split('\n')

describe('restoreMessage', () => {
  it('sets the log on this device beside the log in the file, with years', () => {
    const mine = profileWith('2026-10-30', '2026-11-02', '2026-11-06')
    expect(lines(mine, { profile: profileWith('2025-10-02'), skipped: 0 })).toEqual([
      'This replaces all current data with the backup file.', '',
      'On this device: 3 workouts, last 6 Nov 2026', 'In the file: 1 workout, 2 Oct 2025',
    ])
  })

  it('says when the file holds no workouts at all', () => {
    expect(lines(profileWith('2026-11-06'), { profile: freshProfile(), skipped: 0 }).at(-1)).toBe('In the file: no workouts')
  })

  it('leaves the comparison out when there is no log here to lose', () => {
    expect(lines(freshProfile(), { profile: profileWith('2026-11-06'), skipped: 0 })).toEqual(['This replaces all current data with the backup file.'])
  })

  it.each([[1, '1 damaged record will be skipped.'], [2, '2 damaged records will be skipped.']])('counts %i damaged', (skipped, line) => {
    expect(lines(freshProfile(), { profile: freshProfile(), skipped }).at(-1)).toBe(line)
  })
})
