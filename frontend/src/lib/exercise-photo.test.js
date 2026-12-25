import { describe, it, expect } from 'vitest'
import { exercisePhoto } from './exercise-photo.ts'
import { EXIDX } from './exercises.ts'

const photo = (id, mode = 'reps') => exercisePhoto(EXIDX[id], mode)

describe('exercisePhoto', () => {
  it.each([
    ['0662', 'push-up', 'pushup'],
    ['0652', 'pull-up', 'pullup'],
    ['0043', 'barbell full squat', 'squat'],
    ['0032', 'barbell deadlift', 'deadlift'],
    ['0085', 'barbell romanian deadlift', 'deadlift'],
    ['0585', 'lever leg extension', 'legs'],
    ['0739', 'sled 45° leg press', 'legs'],
    ['1409', 'barbell glute bridge', 'squat'],
    ['0605', 'lever standing calf raise', 'calves'],
    ['0241', 'cable triceps pushdown (v-bar)', 'pushdown'],
    ['0334', 'dumbbell lateral raise', 'shoulders'],
    ['0405', 'dumbbell seated shoulder press', 'shoulders'],
    ['0313', 'dumbbell hammer curl', 'curl'],
    ['0274', 'crunch floor', 'situp'],
    ['0027', 'barbell bent over row', 'deadlift'],
    ['0025', 'barbell bench press', 'barbell'],
  ])('%s %s shows %s', (id, name, shown) => {
    expect(EXIDX[id].name).toBe(name)
    expect(photo(id)).toBe(shown)
  })

  it('reads the movement from the name, not from the equipment in brackets', () => {
    const curl = EXIDX['2400']
    expect(curl.name).toBe('inverse leg curl (on pull-up cable machine)')
    expect(photo('2400')).toBe('squat')
  })

  it('shows a plank for a timed core hold, and the muscle for any other hold', () => {
    expect(photo('0274', 'time')).toBe('plank')
    expect(photo('0043', 'time')).toBe('squat')
  })

  it('shows cardio for anything logged as cardio', () => {
    expect(photo('0043', 'cardio')).toBe('treadmill')
  })

  it('goes by the muscle a lifter gives their own exercise', () => {
    expect(exercisePhoto({ id: 'c1', name: 'Zercher thing', bodyPart: '', tg: 'quads', eq: 'barbell', custom: true }, 'reps')).toBe('squat')
  })

  it('shows weights with nobody lifting when the muscle is not known', () => {
    expect(exercisePhoto({ id: 'c2', name: 'Mystery', bodyPart: '', custom: true }, 'reps')).toBe('dumbbell')
  })

  it('never shows a pull-up or a pulldown for an exercise that is not for the back', () => {
    const back = new Set(['back', 'neck'])
    const wrong = Object.values(EXIDX).filter(ex => !back.has(ex.bodyPart) && ['pullup', 'pulldown'].includes(exercisePhoto(ex, 'reps')))
    expect(wrong.map(ex => ex.name).filter(name => !/pull|chin/i.test(name))).toEqual([])
  })
})
