import { describe, it, expect } from 'vitest'
import { heroStatus, heroName, heroMeta, heroLoad, muscleNames, weekSpan, weekLabel, weekProgressText, goalProgressText, daySummary } from './home.ts'
import { catalogueOfProfile } from './catalogue.ts'
import { DEF } from './profile/index.ts'

const push = { id: 'r1', name: 'Push', icon: 'pushup', ex: [] }
const active = (entries = []) => ({ id: 'a1', date: '2026-07-01', start: 0, routineId: null, name: 'Arms', bw: null, cur: 0, entries })
const target = id => ({ id, sets: 1, reps: 5, weight: 10 })
const entry = (id, ...sets) => ({ id, target: target(id), sets })
const set = done => ({ done, weight: 10, r: 5 })
const live = active()

describe('heroStatus', () => {
  it('puts an Active workout ahead of the schedule and of a trained day', () => {
    expect(heroStatus(live, push, true)).toBe('active')
    expect(heroStatus(live, null, false)).toBe('active')
  })

  it('reads a scheduled day as done once trained', () => {
    expect(heroStatus(null, push, false)).toBe('scheduled')
    expect(heroStatus(null, push, true)).toBe('done')
  })

  it('reads a day with no Routine as rest, trained or not', () => {
    expect(heroStatus(null, null, false)).toBe('rest')
    expect(heroStatus(null, null, true)).toBe('rest')
  })
})

describe('heroName and heroMeta', () => {
  const two = { ...push, ex: [target('a'), target('b')] }
  const logged = active([entry('a', set(true), set(false))])

  it('names and counts the Active workout over the scheduled Routine', () => {
    expect(heroName(logged, two)).toBe('Arms')
    expect(heroMeta(logged, two)).toBe('1 sets logged')
  })

  it('names the Routine and counts its exercises', () => {
    expect(heroName(null, two)).toBe('Push')
    expect(heroMeta(null, two)).toBe('2 exercises')
  })

  it('calls an empty Routine today\'s routine', () => {
    expect(heroMeta(null, push)).toBe("Today's routine")
  })

  it('words a day with no Routine as rest', () => {
    expect(heroName(null, null)).toBe('Rest day')
    expect(heroMeta(null, null)).toBe('Time to recover and rebuild')
  })
})

describe('heroLoad and muscleNames', () => {
  const catalogue = catalogueOfProfile({ customEx: [] })
  const bench = { ...push, ex: [{ id: '0025', sets: 3, reps: 5, weight: 60 }] }
  const curling = active([entry('0031', set(true))])

  it('loads the muscles of the Active workout over the scheduled Routine', () => {
    expect(muscleNames(heroLoad(curling, bench, catalogue))).toContain('Biceps')
    expect(muscleNames(heroLoad(null, bench, catalogue))).toContain('Chest')
  })

  it('has no load on a day with no Routine', () => {
    expect(heroLoad(null, null, catalogue)).toBeNull()
    expect(muscleNames(null)).toBe('')
  })

  it('names the three hardest-worked muscles, hardest first', () => {
    expect(muscleNames({ biceps: 1, chest: 4, triceps: 3, abs: 2 })).toBe('Chest · Triceps · Abs')
  })
})

describe('weekSpan and weekLabel', () => {
  const wednesday = new Date(2026, 6, 1, 12)
  const sunday = new Date(2026, 6, 5, 12)

  it('spans the Monday to Sunday holding today', () => {
    expect(weekSpan(wednesday, 0)).toMatchObject({ from: '2026-06-29', to: '2026-07-05' })
    expect(weekSpan(sunday, 0)).toMatchObject({ from: '2026-06-29', to: '2026-07-05' })
  })

  it('shifts by whole weeks without moving the day it was given', () => {
    expect(weekSpan(wednesday, -1)).toMatchObject({ from: '2026-06-22', to: '2026-06-28' })
    expect(weekSpan(wednesday, 2)).toMatchObject({ from: '2026-07-13', to: '2026-07-19' })
    expect(wednesday.getDate()).toBe(1)
  })

  it('says "This week" only for the current one and dates the others', () => {
    expect(weekLabel(weekSpan(wednesday, 0), 0)).toBe('This week')
    expect(weekLabel(weekSpan(wednesday, -1), -1)).toMatch(/^22 Jun – 28 Jun$|^Jun 22 – 28 Jun$|^22 Jun. – 28 Jun.$/)
  })
})

describe('weekProgressText', () => {
  it('counts against the plan when there is one', () => {
    expect(weekProgressText(3, 1, true)).toBe('1 of 3 workouts this week')
    expect(weekProgressText(3, 0, false)).toBe('0 of 3 workouts')
  })

  it('counts none, one and several without a plan', () => {
    expect([0, 1, 2].map(n => weekProgressText(0, n, true))).toEqual(['No workouts this week', '1 workout this week', '2 workouts this week'])
    expect([0, 1, 2].map(n => weekProgressText(0, n, false))).toEqual(['No workouts', '1 workout', '2 workouts'])
  })
})

describe('goalProgressText', () => {
  it('says which way the goal lies', () => {
    expect(goalProgressText(75, 80, 'kg')).toBe('5\u00a0kg to lose')
    expect(goalProgressText(85, 80, 'lb')).toBe('5\u00a0lb to gain')
  })

  it('counts the goal reached only within 0.05', () => {
    expect(goalProgressText(80.04, 80, 'kg')).toBe('reached!')
    expect(goalProgressText(80.06, 80, 'kg')).toBe('0.1\u00a0kg to gain')
  })
})

describe('daySummary', () => {
  const workout = extra => ({ date: '2026-07-01', entries: [{ id: '0025', sets: [{ done: true, weight: 60, r: 5 }] }], ...extra })

  it('gives duration, work sets and tonnage', () => {
    expect(daySummary(DEF, [workout({ start: 0, end: 3_000_000 })])).toBe('50 min · 1 sets · 300\u00a0kg')
  })

  it('drops a duration under a minute', () => {
    expect(daySummary(DEF, [workout()])).toBe('1 sets · 300\u00a0kg')
  })
})
