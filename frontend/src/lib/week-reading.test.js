import { describe, expect, it } from 'vitest'
import { dayReading, rangeReading, weekReading } from './week-reading.ts'

const push = { id: 'r1', name: 'Push', icon: 'barbell', ex: [] }
const pull = { ...push, id: 'r2', name: 'Pull' }
const legs = { ...push, id: 'r3', name: 'Legs' }
const profile = over => ({ routines: [], week: {}, dayPlan: {}, workouts: [], ...over })
const lift = { id: '0025', target: { sets: 1, reps: 5 }, sets: [{ weight: 60, r: 5, done: true }] }
const workout = over => ({ name: 'W', start: 0, end: 0, bw: null, entries: [lift], ...over })

describe('weekReading — matching Workouts to planned days', () => {
  const did = (day, routineId) => workout({ id: day + routineId, date: day, routineId })
  /** @param {any[]} workouts @param {{ today?: string, dayPlan?: Record<string, string>, week?: Record<number, string> }} [options] */
  const read = (workouts, { today = '2026-07-03', ...extra } = {}) => {
    const p = profile({ routines: [push, pull, legs], week: { 1: 'r1', 3: 'r2', 5: 'r3' }, workouts: [did('2026-06-26', 'r3'), ...workouts], ...extra })
    const { days, lines, rest, done, target, extra: more } = weekReading(p, today)
    return {
      lines: lines.map(l => l.day.iso.slice(8) + ' ' + (l.workout ? 'did ' + l.workout.routineId : l.day.routine.id) + (l.insteadOf ? ' for ' + l.insteadOf : '')),
      rest: rest.map(iso => iso.slice(8)).join(' '), count: [done, target, more], missed: days.filter(d => d.missed).map(d => d.iso.slice(8)),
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
    expect(read(early, { today: '2026-07-01', dayPlan: { '2026-07-03': 'r3' } })).toMatchObject({ lines: ['29 did r1', '30 did r3', '01 r2', '03 r3'], count: [2, 4, 0] })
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

  it('counts a moved Routine trained before the day it moved to', () => {
    const week = { 3: 'r1', 5: 'r3' }
    const dayPlan = { '2026-07-01': 'r3', '2026-07-03': 'r1' }
    const originalOrder = [did('2026-07-01', 'r1'), did('2026-07-03', 'r3')]
    expect(read(originalOrder, { week, dayPlan })).toMatchObject({ count: [2, 2, 0], missed: [] })
    expect(read([did('2026-07-01', 'r1'), did('2026-07-02', 'r3')], { week, dayPlan, today: '2026-07-04' })).toMatchObject({ count: [2, 2, 0], missed: [] })
  })

  it('counts three rotated days trained in the original order', () => {
    const done = [did('2026-06-29', 'r1'), did('2026-07-01', 'r2'), did('2026-07-03', 'r3')]
    const dayPlan = { '2026-06-29': 'r3', '2026-07-01': 'r1', '2026-07-03': 'r2' }
    expect(read(done, { dayPlan, today: '2026-07-04' })).toMatchObject({ count: [3, 3, 0], missed: [] })
  })

  it('frees the day a Routine moved to once it was trained before it', () => {
    const week = { 2: 'r3', 3: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-03': 'r1' }
    const today = '2026-07-04'
    for (const pushDone of [did('2026-06-29', 'r1'), did('2026-07-02', 'r1')]) {
      expect(read([did('2026-06-30', 'r3'), pushDone], { week, dayPlan, today })).toMatchObject({ count: [2, 2, 0], missed: [] })
    }
  })

  it('moves a Routine once when two days took it off and one added it', () => {
    const week = { 3: 'r1', 4: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-02': 'rest', '2026-07-03': 'r1' }
    const done = [did('2026-06-29', 'r1'), did('2026-06-30', 'r1')]
    expect(read(done.slice(0, 1), { week, dayPlan }).count).toEqual([1, 1, 0])
    expect(read(done, { week, dayPlan }).count).toEqual([2, 2, 0])
  })

  it('needs a second Workout for a Routine added beyond the day it moved from', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-02': 'r1', '2026-07-03': 'r1' }
    expect(read([did('2026-06-29', 'r1')], { week, dayPlan, today: '2026-07-01' }).count).toEqual([1, 2, 0])
  })

  it('counts a changed day once when its own Routine was done on it after all', () => {
    const week = { 3: 'r1', 5: 'r3' }
    const dayPlan = { '2026-07-01': 'r3' }
    const today = '2026-07-04'
    expect(read([did('2026-07-01', 'r1')], { week: { 3: 'r1' }, dayPlan, today }).count).toEqual([1, 1, 0])
    expect(read([did('2026-07-01', 'r1'), did('2026-07-03', 'r3')], { week, dayPlan, today }).count).toEqual([2, 2, 0])
  })

  it('plans a Routine twice when it is picked again after standing in for another day', () => {
    const dayPlan = { '2026-07-01': 'r2' }
    const early = did('2026-06-29', 'r2')
    expect(read([early], { dayPlan, today: '2026-07-01' }).count).toEqual([1, 4, 0])
    expect(read([early, did('2026-07-01', 'r2'), did('2026-07-03', 'r3')], { dayPlan }).count).toEqual([3, 4, 0])
  })

  it('plans a Routine twice when it is added again after it was done late', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-04': 'r1' }
    const late = did('2026-07-02', 'r1')
    expect(read([late], { week, dayPlan })).toMatchObject({ count: [1, 2, 0], missed: [] })
    expect(read([late, did('2026-07-04', 'r1')], { week, dayPlan, today: '2026-07-04' }).count).toEqual([2, 2, 0])
  })

  it('plans a Routine twice when it is added again before the day it was planned', () => {
    const week = { 4: 'r1' }
    const dayPlan = { '2026-07-01': 'r1' }
    const early = did('2026-06-29', 'r1')
    expect(read([early], { week, dayPlan, today: '2026-07-01' }).count).toEqual([1, 2, 0])
    expect(read([early, did('2026-07-01', 'r1')], { week, dayPlan, today: '2026-07-01' }).count).toEqual([2, 2, 0])
  })

  it('still counts a moved Routine once when it was done after the day it moved to', () => {
    expect(read([did('2026-07-04', 'r1')], { week: { 3: 'r1' }, dayPlan: { '2026-07-03': 'r1' }, today: '2026-07-05' }).count).toEqual([1, 1, 0])
  })

  it('keeps a later planned day when an earlier one of the same Routine is already done', () => {
    const week = { 3: 'r1', 5: 'r1' }
    const dayPlan = { '2026-06-30': 'r1' }
    const done = [did('2026-06-29', 'r1'), did('2026-07-02', 'r1')]
    expect(read(done, { week, dayPlan, today: '2026-07-02' })).toMatchObject({ lines: ['29 did r1', '02 did r1', '03 r1'], count: [2, 3, 0] })
    expect(read([...done, did('2026-07-03', 'r1')], { week, dayPlan }).count).toEqual([3, 3, 0])
  })

  it('plans a Routine twice when it is added again after its moved day was done late', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-02': 'r1', '2026-07-04': 'r1' }
    const late = did('2026-07-03', 'r1')
    expect(read([late], { week, dayPlan, today: '2026-07-04' }).count).toEqual([1, 2, 0])
    expect(read([late, did('2026-07-04', 'r1')], { week, dayPlan, today: '2026-07-04' }).count).toEqual([2, 2, 0])
  })

  it('takes one planned day away for each Routine moved, not all of them', () => {
    const twice = { week: { 1: 'r1', 2: 'r1' }, dayPlan: { '2026-06-29': 'rest', '2026-06-30': 'rest', '2026-07-03': 'r1' } }
    expect(read([did('2026-07-01', 'r1'), did('2026-07-03', 'r1')], twice).count).toEqual([2, 2, 0])
    const week = { 1: 'r1', 2: 'r2' }
    const dayPlan = { '2026-06-29': 'rest', '2026-06-30': 'rest', '2026-07-03': 'r2' }
    expect(read([did('2026-07-01', 'r1'), did('2026-07-03', 'r2')], { week, dayPlan }).count).toEqual([2, 2, 0])
  })

  it('counts the second planned day of a Routine when the change elsewhere only took over the first', () => {
    const week = { 4: 'r1', 6: 'r1' }
    const dayPlan = { '2026-06-30': 'r1', '2026-07-03': 'r2', '2026-07-04': 'r3' }
    expect(read([did('2026-06-29', 'r1'), did('2026-07-01', 'r1')], { week, dayPlan }).count).toEqual([2, 4, 0])
  })

  it('counts a Routine moved to another day once, and a second go as extra', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-03': 'r1' }
    const twice = [did('2026-06-29', 'r1'), did('2026-07-03', 'r1')]
    expect(read(twice, { week, dayPlan }).count).toEqual([1, 1, 1])
    expect(read([twice[0], did('2026-06-30', 'r1')], { week, dayPlan: { '2026-07-01': 'rest' } }).count).toEqual([1, 1, 1])
  })

  it('fills the later day when the day the Routine left was given another Routine', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-01': 'r2', '2026-07-03': 'r1' }
    const done = [did('2026-07-01', 'r2'), did('2026-07-02', 'r1')]
    expect(read(done, { week, dayPlan, today: '2026-07-04' })).toMatchObject({ count: [2, 2, 0], missed: [] })
  })

  it('counts a second go at a moved Routine as extra, on the day it moved to', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-01': 'rest', '2026-07-03': 'r1' }
    expect(read([did('2026-07-02', 'r1'), did('2026-07-03', 'r1')], { week, dayPlan }).count).toEqual([1, 1, 1])
  })

  it('leaves both days planned when the weekly day keeps its Routine and a later one gets a second', () => {
    const week = { 3: 'r1' }
    const dayPlan = { '2026-07-03': 'r1' }
    expect(read([did('2026-07-02', 'r1')], { week, dayPlan, today: '2026-07-04' })).toMatchObject({ count: [1, 2, 0], missed: ['03'] })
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
    return weekReading(p, today).days.filter(d => d.missed).map(d => d.iso)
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

describe('freed days', () => {
  const did = (date, routineId) => workout({ id: date + routineId, date, routineId })
  const state = over => profile({ routines: [push, legs], week: { 2: 'r3', 3: 'r1' }, ...over })
  const WED = '2026-07-01'
  const early = did('2026-06-29', 'r1')

  it('frees a day whose Routine was trained earlier that week, and says when', () => {
    expect(dayReading(state({ workouts: [early] }), WED, WED)).toMatchObject({
      status: 'none', routine: null, missed: false, freed: { routine: { id: 'r1' }, by: 'trained', on: '2026-06-29' },
    })
  })

  it('says where a moved Routine went, then when it was trained there', () => {
    const dayPlan = { '2026-07-03': 'r1' }
    const today = '2026-07-02'
    expect(dayReading(state({ dayPlan }), WED, today).freed).toMatchObject({ by: 'moved', on: '2026-07-03' })
    expect(dayReading(state({ dayPlan, workouts: [did('2026-07-03', 'r1')] }), WED, '2026-07-04').freed).toMatchObject({ by: 'trained', on: '2026-07-03' })
  })

  it('follows a Routine that moved twice to where it ended up', () => {
    const dayPlan = { '2026-07-02': 'r1', '2026-07-04': 'r1' }
    expect(dayReading(state({ dayPlan }), WED, '2026-07-03').freed).toMatchObject({ by: 'moved', on: '2026-07-04' })
  })

  it('says when a later day was freed by training its Routine earlier', () => {
    const p = state({ dayPlan: { '2026-06-30': 'r1' }, workouts: [did('2026-06-30', 'r1')] })
    expect(dayReading(p, WED, '2026-06-30').freed).toMatchObject({ by: 'trained', on: '2026-06-30' })
  })

  it('frees the later day a Routine was moved to once it is done before it', () => {
    const p = state({ dayPlan: { [WED]: 'rest', '2026-07-03': 'r1' }, workouts: [did('2026-07-02', 'r1')] })
    for (const today of ['2026-07-02', '2026-07-04']) {
      expect(dayReading(p, '2026-07-03', today)).toMatchObject({
        status: 'none', routine: null, missed: false, freed: { routine: { id: 'r1' }, by: 'trained', on: '2026-07-02' },
      })
    }
  })

  it('plans the day again when its own Routine is picked by hand', () => {
    const p = state({ dayPlan: { [WED]: 'r1' }, workouts: [early] })
    expect(dayReading(p, WED, WED)).toMatchObject({ status: 'rescheduled', routine: { id: 'r1' }, freed: null })
  })

  it('counts a Routine picked again on its Freed day as planned twice', () => {
    const count = (workouts, today) => {
      const { done, target, extra } = weekReading(state({ dayPlan: { [WED]: 'r1' }, workouts }), today)
      return [done, target, extra]
    }
    const tuesday = did('2026-06-30', 'r3')
    expect(count([early], WED)).toEqual([1, 3, 0])
    expect(count([early, tuesday, did(WED, 'r1')], '2026-07-02')).toEqual([3, 3, 0])
    expect(count([did(WED, 'r1'), tuesday, did('2026-07-02', 'r1')], '2026-07-03')).toEqual([2, 2, 1])
  })

  it('keeps saying a Routine is done when it is added again on a later day', () => {
    const p = state({ dayPlan: { '2026-07-03': 'r1' }, workouts: [early] })
    for (const today of [WED, '2026-07-03']) {
      expect(dayReading(p, WED, today).freed).toMatchObject({ by: 'trained', on: '2026-06-29' })
      expect(weekReading(p, today)).toMatchObject({ done: 1, target: 3, extra: 0 })
    }
  })

  it('frees a day that holds a different Workout once its own Routine was done elsewhere', () => {
    const p = state({ workouts: [early, did(WED, 'r2')] })
    expect(dayReading(p, WED, WED)).toMatchObject({ status: 'trained', routine: null, freed: { by: 'trained', on: '2026-06-29' } })
    expect(dayReading(state({ workouts: [did(WED, 'r2')] }), WED, WED)).toMatchObject({ status: 'trained', routine: { id: 'r1' }, freed: null })
  })

  it('frees a day used to catch up once its own Routine moved', () => {
    const p = state({ dayPlan: { '2026-07-03': 'r1' }, workouts: [did(WED, 'r3')] })
    expect(dayReading(p, WED, '2026-07-02')).toMatchObject({ status: 'trained', routine: null, freed: { by: 'moved', on: '2026-07-03' } })
  })

  it('leaves a plain rest day and an open day with nothing to explain', () => {
    expect(dayReading(state(), '2026-07-04', WED).freed).toBeNull()
    expect(dayReading(state(), WED, WED)).toMatchObject({ status: 'planned', freed: null })
  })

  it('settles every week of a range on its own, also one cut by the range', () => {
    const p = state({ workouts: [did('2026-06-22', 'r1'), early] })
    const statuses = rangeReading(p, '2026-07-01', '2026-07-08', '2026-07-20').map(d => d.iso.slice(8) + ' ' + d.status)
    expect(statuses).toEqual(['01 none', '02 none', '03 none', '04 none', '05 none', '06 none', '07 planned', '08 planned'])
    expect(dayReading(p, '2026-06-24', '2026-07-20').freed).toMatchObject({ on: '2026-06-22' })
  })

  it('marks a Missed day only in the week that holds today', () => {
    const p = state({ workouts: [did('2026-06-15', 'r1')] })
    expect(dayReading(p, '2026-06-30', WED).missed).toBe(true)
    expect(dayReading(p, '2026-06-30', '2026-07-08').missed).toBe(false)
  })
})

const TODAY = '2026-10-14'
/** @returns {any} */
const mkState = (over = {}) => ({ routines: [{ id: 'r1' }, { id: 'r2' }], week: {}, dayPlan: {}, ...over })

describe('rangeReading — settled days over any dates', () => {
  const w = (date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id: `w-${date}-${sets.length}`, date, entries: [{ id: 'lift', sets }] })
  const warmupOnly = date => w(date, [{ done: true, phase: 'warmup', weight: 20, r: 10 }])

  it('reads one day per date, ascending', () => {
    const r = rangeReading(mkState(), '2026-10-15', '2026-10-17', TODAY)
    expect(r.map(d => d.iso)).toEqual(['2026-10-15', '2026-10-16', '2026-10-17'])
  })

  it('reads a Reschedule and a declared Rest', () => {
    const s = mkState({ week: { 5: 'r1' }, dayPlan: { '2026-10-15': 'r2', '2026-10-16': 'rest' } })
    const r = rangeReading(s, '2026-10-15', '2026-10-16', TODAY)
    expect(r[0]).toMatchObject({ status: 'rescheduled', routine: { id: 'r2' }, overridden: true })
    expect(r[1]).toMatchObject({ status: 'none', routine: null, overridden: true })
  })

  it('keeps every Workout of a trained day', () => {
    const s = mkState({ workouts: [w('2026-10-16'), w('2026-10-16', [{ done: true, weight: 60, r: 5 }, { done: true, weight: 62, r: 5 }])] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16', TODAY)
    expect(r[0].logged).toHaveLength(2)
    expect(r[0].status).toBe('trained')
  })

  it('a warm-up-only Workout makes no trained day but stays in the day’s Workouts', () => {
    const s = mkState({ week: { 5: 'r1' }, workouts: [warmupOnly('2026-10-16')] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16', TODAY)
    expect(r[0]).toMatchObject({ status: 'planned', workouts: [], logged: [{ id: 'w-2026-10-16-1' }] })
  })

  it('a trained day on a declared Rest still reads trained', () => {
    const s = mkState({ dayPlan: { '2026-10-16': 'rest' }, workouts: [w('2026-10-16')] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16', TODAY)
    expect(r[0]).toMatchObject({ status: 'trained', routine: null, overridden: true })
  })

  it('ignores a Workout whose date is not a canonical day key', () => {
    const s = mkState({ workouts: [w('2026-10-16'), { ...w('x'), date: 'garbage' }, { ...w('y'), date: '2026-1-5' }] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16', TODAY)
    expect(r[0].logged.map(x => x.id)).toEqual(['w-2026-10-16-1'])
  })

  it('refuses a reversed span and malformed days', () => {
    expect(() => rangeReading(mkState(), '2026-10-17', '2026-10-15', TODAY)).toThrow(RangeError)
    expect(() => rangeReading(mkState(), '2026-10-17', '2026-10-15', TODAY)).toThrow(/2026-10-17 > 2026-10-15/)
    expect(() => rangeReading(mkState(), '2026-1-5', '2026-10-15', TODAY)).toThrow(TypeError)
    expect(() => rangeReading(mkState(), '2026-10-15', 'nope', TODAY)).toThrow(TypeError)
    expect(() => rangeReading(mkState(), '2026-10-15', '2026-10-15', 'nope')).toThrow(TypeError)
  })

  it('a nullish Profile reads as empty days', () => {
    const r = rangeReading(null, '2026-10-16', '2026-10-17', TODAY)
    expect(r.map(d => d.logged)).toEqual([[], []])
    expect(r.map(d => d.status)).toEqual(['none', 'none'])
  })

  it('a day is trained by one Workout with sets, not by a missing or empty Workout', () => {
    const day = '2026-10-16'
    const s = mkState({ workouts: [null, { id: 'bare', date: day }, { id: 'nulls', date: day, entries: null }] })
    expect(dayReading(s, day, TODAY).status).toBe('none')
    const mixed = { id: 'm', date: day, entries: [{ id: 'a', sets: [{ done: true, weight: 60, r: 5 }] }, { id: 'b', sets: [] }] }
    expect(dayReading(mkState({ workouts: [mixed] }), day, TODAY).status).toBe('trained')
  })
})

describe('weekReading — the current week composed', () => {
  const w = (date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id: `w-${date}`, date, entries: [{ id: 'lift', sets }] })

  it('reads Monday to Sunday around a day, with today as one of its days', () => {
    const s = mkState({ week: { 3: 'r1' }, workouts: [w('2026-10-14')] })
    const r = weekReading(s, TODAY)
    expect(r.days.map(d => d.iso.slice(5))).toEqual(['10-12', '10-13', '10-14', '10-15', '10-16', '10-17', '10-18'])
    expect(r.today).toBe(r.days[2])
    expect(r.today.iso).toBe('2026-10-14')
    expect(r.today.status).toBe('trained')
  })

  it('a warm-up-only today is not trained and counts nowhere', () => {
    const s = mkState({ workouts: [w('2026-10-14', [{ done: true, phase: 'warmup', weight: 20, r: 10 }])] })
    const r = weekReading(s, TODAY)
    expect(r.today.status).toBe('none')
    expect(r).toMatchObject({ lines: [], done: 0, target: 0, extra: 0 })
  })

  it('refuses a day that is not a day key', () => {
    for (const bad of /** @type {any[]} */ ([undefined, null, NaN, 0, '2026-1-5'])) expect(() => weekReading(mkState(), bad)).toThrow(TypeError)
  })

  it('a nullish Profile reads as an empty week', () => {
    const r = weekReading(null, TODAY)
    expect(r.days.map(d => d.status)).toEqual(Array(7).fill('none'))
    expect(r).toMatchObject({ lines: [], done: 0, target: 0, extra: 0 })
    expect(r.rest).toHaveLength(7)
  })
})
