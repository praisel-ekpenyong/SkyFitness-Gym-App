import { describe, it, expect } from 'vitest'
import { routinePhoto } from './routine-photo.ts'
import { DEF } from './profile/index.ts'

const BENCH = '0025', ROW = '0027', SQUAT = '0043', CURL = '0031', SITUP = '0001', WALK = '3672'
const photo = (...plan) => routinePhoto(structuredClone(DEF), plan.map(([id, sets]) => ({ id, sets })))

describe('routinePhoto', () => {
  it.each([
    ['push', BENCH], ['pullup', ROW], ['barbell', SQUAT], ['curl', CURL], ['plank', SITUP], ['treadmill', WALK],
  ])('shows %s for a Routine of one kind of exercise', (name, id) => {
    expect(photo([id, 3])).toBe(name)
  })

  it('goes by sets, not by the number of exercises', () => {
    expect(photo([CURL, 2], [CURL, 2], [ROW, 5])).toBe('pullup')
  })

  it('falls back to push for an empty, unknown or evenly split Routine', () => {
    expect(photo()).toBe('push')
    expect(photo(['not-in-the-catalogue', 4])).toBe('push')
    expect(photo([SQUAT, 3], [BENCH, 3])).toBe('push')
  })
})
