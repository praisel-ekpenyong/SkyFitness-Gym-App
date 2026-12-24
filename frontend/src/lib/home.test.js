import { describe, it, expect } from 'vitest'
import { missedDays, routineLine, todayReading } from './home.ts'
import { weekReading } from './schedule.ts'
import { parseDay } from './dates.ts'
import { DEF } from './profile/index.ts'

const WED = '2026-07-01'
const push = { id: 'r1', name: 'Push', icon: 'dumbbell', ex: [] }
const ex = (sets, rest) => ({ id: '0025', sets, reps: 5, weight: 60, ...(rest == null ? {} : { rest }) })
const profile = extra => ({ ...structuredClone(DEF), restSec: 90, routines: [push], ...extra })
const day = extra => ({ iso: WED, status: 'rest', workouts: [], routine: null, ...extra })
const set = done => ({ done, weight: 60, r: 5 })
const active = (...sets) => ({ id: 'a1', date: WED, start: 0, routineId: null, name: 'Arms', bw: null, cur: 0, entries: [{ id: '0025', target: ex(1), sets }] })
const workout = extra => ({ id: 'w', date: WED, name: 'Push', entries: [{ id: '0025', sets: [set(true)] }], ...extra })

describe('todayReading status', () => {
  it('puts an Active workout ahead of the schedule and of a trained day', () => {
    const live = profile({ active: active() })
    expect(todayReading(live, day({ status: 'trained', workouts: [workout()], routine: push })).status).toBe('active')
    expect(todayReading(live, day()).status).toBe('active')
  })

  it('reads a scheduled day as done once trained, and a trained rest day too', () => {
    expect(todayReading(profile(), day({ routine: push })).status).toBe('scheduled')
    expect(todayReading(profile(), day({ status: 'trained', routine: push, workouts: [workout()] })).status).toBe('done')
    expect(todayReading(profile(), day({ status: 'trained', workouts: [workout()] })).status).toBe('done')
  })

  it('reads a day with no Routine as rest', () => {
    expect(todayReading(profile(), day())).toMatchObject({ status: 'rest', name: 'Rest day' })
  })
})

describe('todayReading words', () => {
  it('names and counts the Active workout', () => {
    expect(todayReading(profile({ active: active(set(true), set(false)) }), day({ routine: push }))).toMatchObject({ name: 'Arms', line: '1 set logged' })
    expect(todayReading(profile({ active: active(set(false)) }), day()).line).toBe('0 sets logged')
  })

  it('names the latest Workout of a trained day, and sums the whole day', () => {
    const two = [workout({ start: 0, end: 3_000_000 }), workout({ name: 'Arms' })]
    expect(todayReading(profile(), day({ status: 'trained', workouts: two }))).toMatchObject({ name: 'Arms', line: '2 sets, 50 min, 600\u00a0kg' })
  })

  it('drops a duration under a minute, and names an unnamed Workout Done', () => {
    expect(todayReading(profile(), day({ status: 'trained', workouts: [workout({ name: '', start: 0, end: 59_000 })] })))
      .toMatchObject({ name: 'Done', line: '1 set, 300\u00a0kg' })
  })

  it('says what comes next on a rest day', () => {
    expect(todayReading(profile({ week: { 4: 'r1' } }), day()).line).toBe('Push is next, tomorrow')
    expect(todayReading(profile({ week: { 1: 'r1' } }), day()).line).toBe('Push is next, on Monday')
    expect(todayReading(profile({ week: { 3: 'r1' } }), day()).line).toBe('Push is next, on Wednesday')
    expect(todayReading(profile({ week: {} }), day()).line).toBe('Nothing planned this week')
  })
})

describe('routineLine', () => {
  const lineOf = (exercises, extra) => routineLine(profile(extra), { ...push, ex: exercises })

  it('says an empty Routine has no exercises yet', () => {
    expect(lineOf([])).toBe('No exercises yet')
  })

  it('guesses the time from sets and rests, to the nearest five minutes', () => {
    expect(lineOf([ex(3)])).toBe('1 exercise, about 5 min')
    expect(lineOf([ex(4), ex(4)])).toBe('2 exercises, about 20 min')
    expect(lineOf([ex(4, 180), ex(4, 180)])).toBe('2 exercises, about 30 min')
  })

  it('says about an hour around sixty minutes', () => {
    expect(lineOf(Array.from({ length: 8 }, () => ex(3)))).toBe('8 exercises, about an hour')
  })

  it('goes by how long it took last time once it has been trained', () => {
    const last = min => ({ workouts: [workout({ routineId: 'r1', start: 0, end: min * 60_000 })] })
    expect(lineOf([ex(3)], last(42))).toBe('1 exercise, about 40 min')
    expect(lineOf([ex(3)], last(53))).toBe('1 exercise, about an hour')
    expect(lineOf([ex(3)], last(70))).toBe('1 exercise, about an hour')
    expect(lineOf([ex(3)], last(92))).toBe('1 exercise, about 1h 30m')
    expect(lineOf([ex(3)], last(2))).toBe('1 exercise, about 5 min')
  })
})

describe('missedDays', () => {
  const pull = { ...push, id: 'r2', name: 'Pull' }
  const trained = (date, routineId = 'r1') => workout({ id: 'w' + date, date, routineId })
  const missed = (workouts, extra) => {
    const p = profile({ routines: [push, pull], week: { 1: 'r1', 3: 'r2', 5: 'r1' }, workouts, ...extra })
    const today = '2026-07-03'
    return [...missedDays(p, weekReading(p, parseDay(today).getTime()).days, today)]
  }

  it('marks past planned days with no Workout, never today', () => {
    expect(missed([trained('2026-06-26')])).toEqual(['2026-06-29', '2026-07-01'])
    expect(missed([trained('2026-06-26'), trained('2026-06-29')])).toEqual(['2026-07-01'])
  })

  it('marks nothing before the first Workout on the current plan', () => {
    expect(missed([])).toEqual([])
    expect(missed([trained('2026-06-26', 'gone')])).toEqual([])
    expect(missed([trained('2026-07-01', 'r2')])).toEqual([])
  })

  it('clears a day whose Routine was trained on another day this week', () => {
    expect(missed([trained('2026-06-29'), trained('2026-07-02', 'r2')])).toEqual([])
  })

  it('still marks the second day of a Routine planned twice', () => {
    expect(missed([trained('2026-06-24', 'r2'), trained('2026-06-29')], { week: { 1: 'r1', 3: 'r1' } })).toEqual(['2026-07-01'])
  })

  it('leaves a day set to rest alone', () => {
    expect(missed([trained('2026-06-26'), trained('2026-06-29')], { dayPlan: { '2026-07-01': 'rest' } })).toEqual([])
  })
})
