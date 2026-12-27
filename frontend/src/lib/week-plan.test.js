import { describe, expect, it } from 'vitest'
import { parseDay } from './dates.ts'
import { weekReading } from './schedule.ts'
import { weekPlan } from './week-plan.ts'

const push = { id: 'r1', name: 'Push', icon: 'barbell', ex: [] }
const pull = { ...push, id: 'r2', name: 'Pull' }
const legs = { ...push, id: 'r3', name: 'Legs' }
const profile = over => ({ routines: [], week: {}, dayPlan: {}, workouts: [], ...over })
const lift = { id: '0025', target: { sets: 1, reps: 5 }, sets: [{ weight: 60, r: 5, done: true }] }
const workout = over => ({ name: 'W', start: 0, end: 0, bw: null, entries: [lift], ...over })

describe('weekPlan', () => {
  const did = (day, routineId) => workout({ id: day + routineId, date: day, routineId })
  /** @param {any[]} workouts @param {{ today?: string, dayPlan?: Record<string, string>, week?: Record<number, string> }} [options] */
  const read = (workouts, { today = '2026-07-03', ...extra } = {}) => {
    const p = profile({ routines: [push, pull, legs], week: { 1: 'r1', 3: 'r2', 5: 'r3' }, workouts: [did('2026-06-26', 'r3'), ...workouts], ...extra })
    const { lines, rest, done, target, extra: more, missed } = weekPlan(p, weekReading(p, parseDay(today).getTime()).days, today)
    return {
      lines: lines.map(l => l.day.iso.slice(8) + ' ' + (l.workout ? 'did ' + l.workout.routineId : l.day.routine.id) + (l.insteadOf ? ' for ' + l.insteadOf : '')),
      rest: rest.map(iso => iso.slice(8)).join(' '), count: [done, target, more], missed: [...missed].map(iso => iso.slice(8)),
    }
  }

  it('leaves the day open when its workout was saved with no sets', () => {
    expect(read([{ ...did('2026-07-03', 'r3'), entries: [] }])).toMatchObject({ lines: ['29 r1', '01 r2', '03 r3'], count: [0, 3, 0] })
  })

  it('shows a late workout on the day it was done, and frees the day it was planned', () => {
    expect(read([did('2026-06-29', 'r1'), did('2026-07-02', 'r2')])).toEqual({
      lines: ['29 did r1', '02 did r2', '03 r3'], rest: '30 01 04 05', count: [2, 3, 0], missed: [],
    })
  })

  it('counts a workout outside the plan as extra', () => {
    expect(read([did('2026-06-29', 'r1'), did('2026-06-30', null), did('2026-06-30', 'r1')]).count).toEqual([1, 3, 2])
  })

  it('takes a different workout on a planned day as that day done', () => {
    expect(read([did('2026-06-29', null)])).toMatchObject({ lines: ['29 did null', '01 r2', '03 r3'], count: [1, 3, 0] })
  })

  it('keeps counting the plan of a day used only to catch up, without a Missed mark', () => {
    expect(read([did('2026-06-29', 'r1'), did('2026-07-03', 'r2')])).toMatchObject({ lines: ['29 did r1', '03 did r2'], count: [2, 3, 0], missed: [] })
    expect(read([did('2026-06-29', 'r2')])).toMatchObject({ lines: ['29 did r2', '03 r3'], count: [1, 3, 0], missed: [] })
  })

  it('moves a Routine pushed off its day once a later day is changed to it', () => {
    const dayPlan = { '2026-07-02': 'r1' }
    expect(read([did('2026-06-29', 'r2')], { dayPlan })).toMatchObject({ lines: ['29 did r2', '02 r1', '03 r3'], count: [1, 3, 0] })
    expect(read([did('2026-06-29', 'r2'), did('2026-07-02', 'r1')], { dayPlan })).toMatchObject({ count: [2, 3, 0], missed: [] })
  })

  it('frees the later day once its Routine is done on an earlier day changed to it', () => {
    const done = [did('2026-06-29', 'r1'), did('2026-06-30', 'r3')]
    const dayPlan = { '2026-06-30': 'r3' }
    const today = '2026-07-04'
    expect(read(done, { dayPlan, today })).toMatchObject({ lines: ['29 did r1', '30 did r3', '01 r2'], count: [2, 3, 0], missed: ['01'] })
    expect(read([...done, did('2026-07-03', 'r3')], { dayPlan, today }).count).toEqual([2, 3, 1])
    expect(read(done, { dayPlan: { ...dayPlan, '2026-07-03': 'r3' }, today })).toMatchObject({ count: [2, 4, 0], missed: ['01', '03'] })
  })

  it('frees no later day when the changed day made up for an earlier one', () => {
    const week = { 1: 'r1', 5: 'r1' }
    expect(read([did('2026-07-01', 'r1')], { week, dayPlan: { '2026-07-01': 'r1' } })).toMatchObject({ lines: ['01 did r1', '03 r1'], count: [1, 2, 0] })
  })

  it('frees no later day when the earlier day was set to its own weekly Routine', () => {
    const week = { 3: 'r1', 5: 'r1' }
    expect(read([did('2026-07-01', 'r1')], { week, dayPlan: { '2026-07-01': 'r1' } })).toMatchObject({ lines: ['01 did r1', '03 r1'], count: [1, 2, 0] })
  })

  it('shows both workouts of a day that caught up after its own', () => {
    expect(read([did('2026-06-29', 'r1'), did('2026-07-03', 'r3'), did('2026-07-03', 'r2')])).toMatchObject({ lines: ['29 did r1', '03 did r3', '03 did r2'], count: [3, 3, 0] })
  })

  it('moves a missed day at once when a later day is changed to its Routine', () => {
    const dayPlan = { '2026-07-03': 'r2' }
    expect(read([did('2026-06-29', 'r1')], { dayPlan })).toEqual({
      lines: ['29 did r1', '03 r2 for Legs'], rest: '30 01 02 04 05', count: [1, 2, 0], missed: [],
    })
    expect(read([did('2026-06-29', 'r1'), did('2026-07-03', 'r2')], { dayPlan })).toMatchObject({ lines: ['29 did r1', '03 did r2 for Legs'], count: [2, 2, 0], missed: [] })
  })

  it('keeps a coming day when an earlier one is changed to the same Routine', () => {
    expect(read([did('2026-06-29', 'r1')], { today: '2026-06-30', dayPlan: { '2026-06-30': 'r2' } })).toMatchObject({ lines: ['29 did r1', '30 r2', '01 r2', '03 r3'], count: [1, 4, 0] })
  })

  it('frees a day trained ahead, unless that day was set by hand', () => {
    const early = [did('2026-06-29', 'r1'), did('2026-06-30', 'r3')]
    expect(read(early, { today: '2026-07-01' })).toMatchObject({ lines: ['29 did r1', '30 did r3', '01 r2'], count: [2, 3, 0] })
    expect(read(early, { today: '2026-07-01', dayPlan: { '2026-07-03': 'r3' } })).toMatchObject({ lines: ['29 did r1', '30 did r3', '01 r2', '03 r3'], count: [1, 3, 1] })
  })

  it('takes a skipped day out of the target', () => {
    expect(read([did('2026-06-29', 'r1')], { dayPlan: { '2026-07-01': 'rest' } })).toMatchObject({ count: [1, 2, 0], missed: [] })
  })

  it('counts a Routine taken off its day once it is trained that week', () => {
    const dayPlan = { '2026-07-01': 'rest' }
    const pushDone = did('2026-06-29', 'r1')
    expect(read([pushDone, did('2026-06-30', 'r2')], { dayPlan })).toMatchObject({ count: [2, 3, 0], missed: [] })
    expect(read([pushDone, did('2026-07-02', 'r2')], { dayPlan })).toMatchObject({ count: [2, 3, 0], missed: [] })
    expect(read([pushDone, did('2026-07-01', 'r2')], { dayPlan })).toMatchObject({ count: [2, 3, 0], missed: [] })
  })

  it('counts a day trained ahead after that day takes a missed Routine', () => {
    const week = { 2: 'r3', 3: 'r1' }
    const early = did('2026-06-29', 'r1')
    const dayPlan = { '2026-07-01': 'r3' }
    expect(read([early], { week, dayPlan, today: '2026-07-01' })).toMatchObject({ lines: ['29 did r1', '01 r3 for Push'], count: [1, 2, 0] })
    expect(read([early, did('2026-07-01', 'r3')], { week, dayPlan })).toMatchObject({ count: [2, 2, 0], missed: [] })
  })

  it('counts two days that swapped Routines, whether one or both were changed', () => {
    const week = { 3: 'r1', 5: 'r3' }
    const swapped = [did('2026-07-01', 'r3'), did('2026-07-03', 'r1')]
    expect(read(swapped, { week, dayPlan: { '2026-07-01': 'r3' } }).count).toEqual([2, 2, 0])
    expect(read(swapped, { week, dayPlan: { '2026-07-01': 'r3', '2026-07-03': 'r1' } }).count).toEqual([2, 2, 0])
  })

  it('counts a swap where only the later day was changed', () => {
    const week = { 3: 'r1', 5: 'r3' }
    const dayPlan = { '2026-07-03': 'r1' }
    const today = '2026-07-04'
    expect(read([did('2026-07-01', 'r3')], { week, dayPlan }).count).toEqual([1, 2, 0])
    expect(read([did('2026-07-01', 'r3'), did('2026-07-03', 'r1')], { week, dayPlan, today }).count).toEqual([2, 2, 0])
  })

  it('counts a changed day once when its own Routine was done on it after all', () => {
    const week = { 3: 'r1', 5: 'r3' }
    const dayPlan = { '2026-07-01': 'r3' }
    const today = '2026-07-04'
    expect(read([did('2026-07-01', 'r1')], { week: { 3: 'r1' }, dayPlan, today }).count).toEqual([1, 1, 0])
    expect(read([did('2026-07-01', 'r1'), did('2026-07-03', 'r3')], { week, dayPlan, today }).count).toEqual([2, 2, 0])
  })

  it('counts a Routine moved to another day once, and a second go as extra', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-03': 'r1' }
    const twice = [did('2026-06-29', 'r1'), did('2026-07-03', 'r1')]
    expect(read(twice, { week, dayPlan }).count).toEqual([1, 1, 1])
    expect(read([twice[0], did('2026-06-30', 'r1')], { week, dayPlan: { '2026-07-01': 'rest' } }).count).toEqual([1, 1, 1])
  })

  it('still counts a skipped day when the change elsewhere made up for a missed one', () => {
    const week = { 1: 'r1', 3: 'r1' }
    const dayPlan = { '2026-06-30': 'r1', '2026-07-01': 'rest' }
    expect(read([did('2026-06-30', 'r1'), did('2026-07-02', 'r1')], { week, dayPlan }).count).toEqual([2, 2, 0])
  })
})

describe('missed days', () => {
  const trained = (date, routineId = 'r1') => workout({ id: 'w' + date, date, routineId })
  const missed = (workouts, extra) => {
    const p = profile({ routines: [push, pull], week: { 1: 'r1', 3: 'r2', 5: 'r1' }, workouts, ...extra })
    const today = '2026-07-03'
    return [...weekPlan(p, weekReading(p, parseDay(today).getTime()).days, today).missed]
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
