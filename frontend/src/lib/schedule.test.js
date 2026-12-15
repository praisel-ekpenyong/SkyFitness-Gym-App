import { describe, it, expect } from 'vitest'
import { setDayOverride, assignWeekday, detachRoutine, routineReading, rangeReading, streakReading, weekReading, REST } from './schedule.js'

const mkState = (over = {}) => ({
  routines: [{ id: 'r1' }, { id: 'r2' }],
  week: {},
  dayPlan: {},
  ...over,
})

describe('setDayOverride', () => {
  it('round-trips a routine override for one date', () => {
    const s = mkState()
    setDayOverride(s, '2026-10-16', 'r1')
    expect(s.dayPlan['2026-10-16']).toBe('r1')
    setDayOverride(s, '2026-10-16', null)
    expect(s.dayPlan['2026-10-16']).toBe(undefined)
    expect('2026-10-16' in s.dayPlan).toBe(false)
  })

  it('writes a rest day as the shared sentinel, not a routine id', () => {
    const s = mkState()
    setDayOverride(s, '2026-10-16', REST)
    expect(s.dayPlan['2026-10-16']).toBe('rest')
  })

  it('treats falsy as clear, making the old implicit convention explicit', () => {
    const s = mkState({ dayPlan: { '2026-10-16': 'r1' } })
    setDayOverride(s, '2026-10-16', '')
    expect('2026-10-16' in s.dayPlan).toBe(false)
  })

  it('rejects an unknown routine id instead of writing a dangling override', () => {
    const s = mkState()
    expect(() => setDayOverride(s, '2026-10-16', 'no-such-routine')).toThrow()
    expect('2026-10-16' in s.dayPlan).toBe(false)
  })

  it('clearing is a no-op when nothing is stored for the date', () => {
    const s = mkState()
    expect(() => setDayOverride(s, '2026-10-16', null)).not.toThrow()
    expect(s.dayPlan).toEqual({})
  })
})

describe('assignWeekday', () => {
  it('assigns and clears one weekday without touching the others', () => {
    const s = mkState({ week: { 1: 'r1' } })
    assignWeekday(s, 3, 'r2')
    expect(s.week).toEqual({ 1: 'r1', 3: 'r2' })
    assignWeekday(s, 1, '')
    expect(s.week).toEqual({ 3: 'r2' })
  })

  it('rejects days outside 0-6 and unknown routine ids', () => {
    const s = mkState()
    expect(() => assignWeekday(s, 7, 'r1')).toThrow()
    expect(() => assignWeekday(s, -1, 'r1')).toThrow()
    expect(() => assignWeekday(s, 1.5, 'r1')).toThrow()
    expect(() => assignWeekday(s, 1, 'no-such-routine')).toThrow()
    expect(s.week).toEqual({})
  })

  it('rejects the rest sentinel: an unassigned weekday already reads as rest', () => {
    const s = mkState({ week: { 1: 'r1' } })
    expect(() => assignWeekday(s, 2, REST)).toThrow(/cannot assign rest.*falsy/i)
    expect(s.week).toEqual({ 1: 'r1' })
  })
})

describe('detachRoutine', () => {
  it('sweeps the routine from week and dayPlan only', () => {
    const s = mkState({
      week: { 1: 'r1', 3: 'r2' },
      dayPlan: { '2026-10-16': 'r1', '2026-10-17': 'r2', '2026-10-18': 'rest' },
      active: { routineId: 'r1' },
      workouts: [{ id: 'w1', routineId: 'r1' }],
    })
    detachRoutine(s, 'r1')
    expect(s.week).toEqual({ 3: 'r2' })
    expect(s.dayPlan).toEqual({ '2026-10-17': 'r2', '2026-10-18': 'rest' })
  })

  it('leaves the active workout and finished history alone', () => {
    const active = { routineId: 'r1' }
    const workouts = [{ id: 'w1', routineId: 'r1' }]
    const s = mkState({ week: { 1: 'r1' }, dayPlan: { '2026-10-16': 'r1' }, active, workouts })
    detachRoutine(s, 'r1')
    expect(s.active).toBe(active)
    expect(s.workouts).toBe(workouts)
    expect(s.routines.map(r => r.id)).toEqual(['r1', 'r2'])
  })

  it('pins the read-side contract that makes the eager sweep safe: a stale override falls back to the week', () => {
    const s = mkState({ routines: [{ id: 'r2' }], week: { 5: 'r2' }, dayPlan: { '2026-10-16': 'gone' } })
    const r = routineReading(s, '2026-10-16')
    expect(r.override).toEqual({ kind: 'routine', routineId: 'gone', applied: false })
    expect(r.routine).toEqual({ id: 'r2' })
  })
})

describe('routineReading — one date’s Week schedule and Day override', () => {
  const day = '2026-10-16'

  it('a valid Day override wins over the weekday map, and the Week schedule underneath is kept', () => {
    const s = mkState({ week: { 5: 'r1' }, dayPlan: { [day]: 'r2' } })
    const r = routineReading(s, day)
    expect(r.routine).toEqual({ id: 'r2' })
    expect(r.weeklyRoutine).toEqual({ id: 'r1' })
    expect(r.override).toEqual({ kind: 'routine', routineId: 'r2', applied: true })
  })

  it('a Rest override reads as no routine, never the weekday’s plan', () => {
    const s = mkState({ week: { 5: 'r1' }, dayPlan: { [day]: 'rest' } })
    const r = routineReading(s, day)
    expect(r.routine).toBeNull()
    expect(r.weeklyRoutine).toEqual({ id: 'r1' })
    expect(r.override).toEqual({ kind: 'rest', routineId: null, applied: true })
  })

  it('a day with no declaration reads the Week schedule and reports no override', () => {
    const s = mkState({ week: { 5: 'r1' } })
    const r = routineReading(s, day)
    expect(r.routine).toEqual({ id: 'r1' })
    expect(r.override).toBeNull()
  })

  it('an unscheduled day reads as no routine and no override', () => {
    expect(routineReading(mkState(), day)).toEqual({ routine: null, weeklyRoutine: null, override: null })
  })

  it('a nullish Profile reads as empty', () => {
    expect(routineReading(null, day)).toEqual({ routine: null, weeklyRoutine: null, override: null })
  })

  it('a legacy rest value in the week map is never looked up as a Routine id', () => {
    const s = mkState({ routines: [{ id: 'r1' }, { id: 'rest' }], week: { 5: 'rest' } })
    const r = routineReading(s, '2026-10-16')
    expect(r.routine).toBeNull()
    expect(r.weeklyRoutine).toBeNull()
    expect(r.override).toBeNull()
  })

  it('refuses a malformed day key', () => {
    expect(() => routineReading(mkState(), '2026-1-5')).toThrow(TypeError)
    expect(() => routineReading(mkState(), '2026-1-5')).toThrow(/2026-1-5/)
    expect(() => routineReading(mkState(), '2026-02-30')).toThrow(TypeError)
  })
})

describe('rangeReading — a clock-free span of days', () => {
  const w = (date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id: `w-${date}-${sets.length}`, date, entries: [{ id: 'lift', sets }] })
  const warmupOnly = date => w(date, [{ done: true, phase: 'warmup', weight: 20, r: 10 }])

  it('reads one day per date, ascending, with no clock', () => {
    const r = rangeReading(mkState(), '2026-10-15', '2026-10-17')
    expect(r.days.map(d => d.iso)).toEqual(['2026-10-15', '2026-10-16', '2026-10-17'])
    expect(r).toMatchObject({ from: '2026-10-15', to: '2026-10-17', planned: 0, trained: 0 })
  })

  it('counts a day whose effective Routine exists, a Reschedule included and a declared Rest left out', () => {
    const s = mkState({ week: { 5: 'r1' }, dayPlan: { '2026-10-15': 'r2', '2026-10-16': 'rest' } })
    const r = rangeReading(s, '2026-10-15', '2026-10-16')
    expect(r.planned).toBe(1)
    expect(r.days[0]).toMatchObject({ status: 'rescheduled', routine: { id: 'r2' }, overridden: true })
    expect(r.days[1]).toMatchObject({ status: 'none', routine: null, overridden: true })
  })

  it('counts a day trained once, however many Workouts it holds', () => {
    const s = mkState({ workouts: [w('2026-10-16'), w('2026-10-16', [{ done: true, weight: 60, r: 5 }, { done: true, weight: 62, r: 5 }])] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16')
    expect(r.trained).toBe(1)
    expect(r.days[0].workouts).toHaveLength(2)
    expect(r.days[0].status).toBe('trained')
  })

  it('a warm-up-only Workout makes no trained day but stays in the day’s Workouts', () => {
    const s = mkState({ week: { 5: 'r1' }, workouts: [warmupOnly('2026-10-16')] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16')
    expect(r.trained).toBe(0)
    expect(r.days[0]).toMatchObject({ status: 'planned', workouts: [{ id: 'w-2026-10-16-1' }] })
  })

  it('a trained day on a declared Rest still reads trained, and is not planned', () => {
    const s = mkState({ dayPlan: { '2026-10-16': 'rest' }, workouts: [w('2026-10-16')] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16')
    expect(r.days[0]).toMatchObject({ status: 'trained', routine: null, overridden: true })
    expect(r.planned).toBe(0)
    expect(r.trained).toBe(1)
  })

  it('ignores a Workout whose date is not a canonical day key', () => {
    const s = mkState({ workouts: [w('2026-10-16'), { ...w('x'), date: 'garbage' }, { ...w('y'), date: '2026-1-5' }] })
    const r = rangeReading(s, '2026-10-16', '2026-10-16')
    expect(r.days[0].workouts.map(x => x.id)).toEqual(['w-2026-10-16-1'])
  })

  it('refuses a reversed span and malformed endpoints', () => {
    expect(() => rangeReading(mkState(), '2026-10-17', '2026-10-15')).toThrow(RangeError)
    expect(() => rangeReading(mkState(), '2026-10-17', '2026-10-15')).toThrow(/2026-10-17 > 2026-10-15/)
    expect(() => rangeReading(mkState(), '2026-1-5', '2026-10-15')).toThrow(TypeError)
    expect(() => rangeReading(mkState(), '2026-10-15', 'nope')).toThrow(TypeError)
  })

  it('a nullish Profile reads as empty days', () => {
    const r = rangeReading(null, '2026-10-16', '2026-10-17')
    expect(r.days.map(d => d.workouts)).toEqual([[], []])
    expect(r.days.map(d => d.status)).toEqual(['none', 'none'])
    expect(r.planned).toBe(0)
    expect(r.trained).toBe(0)
  })
})

describe('streakReading — the Week streak', () => {
  const w = (date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id: `w-${date}`, date, entries: [{ id: 'lift', sets }] })
  const warmupOnly = date => w(date, [{ done: true, phase: 'warmup', weight: 20, r: 10 }])
  const uncheckedOnly = date => w(date, [{ done: false, weight: 60, r: 5 }])
  const on = (...dates) => dates.map(d => w(d))
  const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime()
  const mark = (r, monday) => r.weeks.find(x => x.monday === monday)

  it('an empty profile has no streak and no weeks', () => {
    expect(streakReading({ workouts: [] }, at(2026, 7, 1))).toEqual({ current: 0, best: 0, thisWeekCounted: false, weeks: [] })
  })

  it('a single counted week in the current week is a streak of one', () => {
    const r = streakReading({ workouts: on('2026-06-30') }, at(2026, 7, 1))
    expect(r.current).toBe(1)
    expect(r.best).toBe(1)
    expect(r.thisWeekCounted).toBe(true)
    expect(mark(r, '2026-06-29')).toEqual({ key: '2026-27', monday: '2026-06-29', state: 'counted', run: 1 })
  })

  it('counts weeks trained in a row, however many Workouts each week holds', () => {
    const S = { workouts: on('2026-06-08', '2026-06-10', '2026-06-12', '2026-06-15', '2026-06-22', '2026-06-29') }
    const r = streakReading(S, at(2026, 7, 1))
    expect(r.current).toBe(4)
    expect(r.best).toBe(4)
    expect(mark(r, '2026-06-08')).toMatchObject({ state: 'counted', run: 1 })
    expect(mark(r, '2026-06-22')).toMatchObject({ state: 'counted', run: 3 })
  })

  it('one missed week breaks the streak: nothing is banked to cover it', () => {
    const S = { workouts: on('2026-05-25', '2026-06-01', '2026-06-08', '2026-06-15', '2026-06-29') }
    const r = streakReading(S, at(2026, 7, 1))
    expect(r.current).toBe(1)
    expect(r.best).toBe(4)
    expect(mark(r, '2026-06-15')).toMatchObject({ state: 'counted', run: 4 })
    expect(mark(r, '2026-06-22')).toMatchObject({ state: 'broke', run: 0 })
    expect(mark(r, '2026-06-29')).toMatchObject({ state: 'counted', run: 1 })
  })

  it('the weeks after a break with no Workout are missed, not broken again', () => {
    const r = streakReading({ workouts: on('2026-06-01') }, at(2026, 7, 1))
    expect(r.current).toBe(0)
    expect(r.best).toBe(1)
    expect(mark(r, '2026-06-08').state).toBe('broke')
    expect(mark(r, '2026-06-15').state).toBe('missed')
    expect(mark(r, '2026-06-22').state).toBe('missed')
  })

  it('a current week with no counted Workout is open: it neither counts nor breaks', () => {
    const S = { workouts: on('2026-06-01', '2026-06-08', '2026-06-15') }
    const r = streakReading(S, at(2026, 6, 24))
    expect(r.current).toBe(3)
    expect(r.thisWeekCounted).toBe(false)
    expect(mark(r, '2026-06-22')).toEqual({ key: '2026-26', monday: '2026-06-22', state: 'open', run: 3 })
  })

  it('a warm-up-only Workout does not count and breaks the week it sits in', () => {
    const r = streakReading({ workouts: [w('2026-06-08'), warmupOnly('2026-06-15')] }, at(2026, 6, 24))
    expect(r.current).toBe(0)
    expect(mark(r, '2026-06-15').state).toBe('broke')
  })

  it('a Workout whose sets are all unchecked does not count', () => {
    const r = streakReading({ workouts: [w('2026-06-08'), uncheckedOnly('2026-06-15')] }, at(2026, 6, 24))
    expect(r.current).toBe(0)
    expect(mark(r, '2026-06-15').state).toBe('broke')
  })

  it('best stays above current after a break', () => {
    const S = { workouts: on('2026-05-04', '2026-05-11', '2026-05-18', '2026-06-01', '2026-06-08') }
    const r = streakReading(S, at(2026, 6, 10))
    expect(r.current).toBe(2)
    expect(r.best).toBe(3)
  })

  it('ignores a stored streakRule from an old Profile', () => {
    const workouts = on('2026-05-25', '2026-06-01', '2026-06-08', '2026-06-15', '2026-06-29')
    const plain = streakReading({ workouts }, at(2026, 7, 1))
    for (const streakRule of ['strict', 'gentle', 'generous', 'bogus']) {
      expect(streakReading({ workouts, streakRule }, at(2026, 7, 1))).toEqual(plain)
    }
  })

  it('a Workout with a malformed day key never counts and never stretches the walk', () => {
    const S = { workouts: [...on('2026-06-22', '2026-06-29'), { ...w('x'), date: 'garbage' }, { ...w('y'), date: undefined }] }
    const r = streakReading(S, at(2026, 7, 1))
    expect(r.current).toBe(2)
    expect(r.weeks.map(x => x.monday)).toEqual(['2026-06-22', '2026-06-29'])
    expect(streakReading({ workouts: [{ ...w('z'), date: '2026-1-5' }] }, at(2026, 7, 1))).toEqual({ current: 0, best: 0, thisWeekCounted: false, weeks: [] })
  })

  it('marks are ascending and start at the first counted week', () => {
    const r = streakReading({ workouts: on('2026-06-01', '2026-06-15') }, at(2026, 7, 1))
    expect(r.weeks.map(x => x.monday)).toEqual(['2026-06-01', '2026-06-08', '2026-06-15', '2026-06-22', '2026-06-29'])
    expect(r.weeks.map(x => x.state)).toEqual(['counted', 'broke', 'counted', 'broke', 'open'])
  })
})

describe('weekReading — the current week composed', () => {
  const w = (date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id: `w-${date}`, date, entries: [{ id: 'lift', sets }] })
  const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime()

  it('reads Monday to Sunday around now, with today the same object as its day', () => {
    const s = mkState({ week: { 3: 'r1' }, workouts: [w('2026-10-14')] })
    const r = weekReading(s, at(2026, 10, 14))
    expect(r.from).toBe('2026-10-12')
    expect(r.to).toBe('2026-10-18')
    expect(r.days).toHaveLength(7)
    expect(r.today).toEqual(r.days[2])
    expect(r.today.iso).toBe('2026-10-14')
    expect(r.today.status).toBe('trained')
    expect(r.planned).toBe(1)
    expect(r.trained).toBe(1)
    expect(r.streak.current).toBe(1)
    expect(r.streak.thisWeekCounted).toBe(true)
  })

  it('a warm-up-only today leaves the week uncounted', () => {
    const s = mkState({ workouts: [w('2026-10-14', [{ done: true, phase: 'warmup', weight: 20, r: 10 }])] })
    const r = weekReading(s, at(2026, 10, 14))
    expect(r.today.status).toBe('none')
    expect(r.trained).toBe(0)
    expect(r.streak.thisWeekCounted).toBe(false)
  })

  it('a nullish Profile reads as an empty week', () => {
    const r = weekReading(null, at(2026, 10, 14))
    expect(r.days.map(d => d.status)).toEqual(Array(7).fill('none'))
    expect(r.planned).toBe(0)
    expect(r.trained).toBe(0)
    expect(r.streak.current).toBe(0)
  })
})

describe('schedule readings of a sparse or damaged Profile', () => {
  const day = '2026-10-16'
  const at = (y, m, d) => new Date(y, m - 1, d, 12).getTime()
  const lift = (id, date, sets = [{ done: true, weight: 60, r: 5 }]) => ({ id, date, entries: [{ id: 'lift', sets }] })

  it('reads the first Routine when two share an id, and skips junk rows in the list', () => {
    const s = mkState({ routines: [null, { id: 'r1', name: 'first' }, { id: 'r1', name: 'dup' }], week: { 5: 'r1' } })
    expect(routineReading(s, day).routine).toEqual({ id: 'r1', name: 'first' })
  })

  it('reads a Profile with no week map', () => {
    expect(routineReading({ routines: [{ id: 'r1' }] }, day).routine).toBeNull()
  })

  it('reads a null Day override map as no override', () => {
    expect(routineReading(mkState({ week: { 5: 'r1' }, dayPlan: null }), day)).toMatchObject({ routine: { id: 'r1' }, override: null })
  })

  it('reports a Day override that is not a Routine id as stale, with no Routine id', () => {
    for (const declared of [7, null]) {
      const r = routineReading(mkState({ week: { 5: 'r1' }, dayPlan: { [day]: declared } }), day)
      expect(r.override).toEqual({ kind: 'routine', routineId: null, applied: false })
      expect(r.routine).toEqual({ id: 'r1' })
    }
  })

  it('a day trained in one Workout and idle in another is trained; a Workout with no entries is not', () => {
    const s = mkState({ workouts: [{ id: 'bare', date: day }, { id: 'nulls', date: day, entries: null }] })
    expect(rangeReading(s, day, day).days[0].status).toBe('none')
    const mixed = { id: 'm', date: day, entries: [{ id: 'a', sets: [{ done: true, weight: 60, r: 5 }] }, { id: 'b', sets: [] }] }
    expect(rangeReading(mkState({ workouts: [mixed] }), day, day).days[0].status).toBe('trained')
  })

  it('skips a missing Workout row in the Training log', () => {
    const s = mkState({ workouts: [null, lift('w1', day)] })
    expect(rangeReading(s, day, day).trained).toBe(1)
    expect(streakReading(s, at(2026, 10, 16)).current).toBe(1)
  })

  it('refuses a clock that is not a finite timestamp', () => {
    expect(() => streakReading({ workouts: [] }, NaN)).toThrow(TypeError)
    expect(() => weekReading({ workouts: [] }, NaN)).toThrow(TypeError)
  })
})

describe('schedule write refusals name what was refused', () => {
  it('names the unknown routine, the weekday and the day in its refusals', () => {
    const s = mkState()
    expect(() => setDayOverride(s, '2026-10-16', 'ghost')).toThrow(/Unknown routine for day override: ghost/)
    expect(() => assignWeekday(s, 9, 'r1')).toThrow(/Weekday out of range: 9/)
    expect(() => assignWeekday(s, 2, 'ghost')).toThrow(/Unknown routine for weekday 2: ghost/)
    expect(() => setDayOverride(null, '2026-10-16', 'r1')).toThrow(/Unknown routine for day override: r1/)
  })

  it('detaching a falsy routine id sweeps nothing', () => {
    const s = mkState({ week: { 1: '' }, dayPlan: { '2026-10-16': '' } })
    detachRoutine(s, '')
    detachRoutine(s, null)
    expect(s.week).toEqual({ 1: '' })
    expect(s.dayPlan).toEqual({ '2026-10-16': '' })
  })
})

describe('schedule writes on a sparse Profile', () => {
  it('creates the Day override map when the Profile has none', () => {
    const s = { routines: [{ id: 'r1' }] }
    setDayOverride(s, '2026-10-16', 'r1')
    expect(s.dayPlan).toEqual({ '2026-10-16': 'r1' })
  })

  it('clearing a Day override on a Profile with no map, or no Profile, is a no-op', () => {
    expect(() => setDayOverride({ routines: [] }, '2026-10-16', null)).not.toThrow()
    expect(() => setDayOverride(null, '2026-10-16', null)).not.toThrow()
  })

  it('assigns Sunday, weekday 0', () => {
    const s = mkState()
    assignWeekday(s, 0, 'r1')
    expect(s.week).toEqual({ 0: 'r1' })
  })

  it('detaching a Routine from a Profile with no week or Day override map does nothing', () => {
    expect(() => detachRoutine({ routines: [] }, 'r1')).not.toThrow()
    expect(() => detachRoutine(null, 'r1')).not.toThrow()
  })
})
