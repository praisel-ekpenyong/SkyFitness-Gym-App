// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'
import { entry, resetViewTestState, renderWorkout, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { openSheets, topSheet, tapInSheet, pickExercise, sheetField, typeInSheet } from '../test/sheet-host.jsx'
import { closeTop, exerciseKey, exerciseShown, logSet, openMenu, openOverview, openSets, pageButtonIfAny, setKey, tapPage } from '../test/workout-page.jsx'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view
let navigated

const screen = () => within(view.container)
const click = el => fireEvent.click(el)
const button = name => screen().getByRole('button', { name })
const active = () => useStore.getState().S.active
const sets = (...done) => done.map(d => ({ weight: 60, r: 5, done: d }))

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  navigated = []
  setNav(to => { navigated.push(to) })
  view = null
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
  setNav(() => {})
  vi.restoreAllMocks()
})

describe('header controls', () => {
  it('minimizes back to home', () => {
    view = renderWorkout([entry('0025', sets(false))])
    click(button('Minimize workout'))
    expect(navigated).toEqual(['/home'])
  })

  it('jumps to an exercise from its segment and marks it current', () => {
    view = renderWorkout([entry('0025', sets(false)), entry('0047', sets(false))])
    const segments = screen().getAllByRole('button', { name: /^Go to / })
    click(segments[1])
    expect(screen().getAllByRole('button', { name: /^Go to / }).map(b => b.getAttribute('aria-current'))).toEqual([null, 'step'])
    expect(active().cur).toBe(1)
    expect(screen().getAllByRole('button', { name: /^Go to / })[1].getAttribute('aria-current')).toBe('step')
  })

  it('shows no exercise segments for an empty freestyle workout', () => {
    view = renderWorkout([])
    expect(screen().queryByRole('group', { name: 'Exercises in this workout' })).toBeNull()
  })

  it('stops the elapsed clock when the overview is closed', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    openOverview()
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    act(() => view.root.unmount())
    expect(vi.getTimerCount()).toBe(0)
  })

  it('discards after confirmation and goes home', () => {
    view = renderWorkoutApp([entry('0025', sets(true))])
    openOverview()
    tapInSheet('Discard workout')
    expect(within(topSheet()).getByText('Discard workout?')).toBeTruthy()
    expect(within(topSheet()).getByText(/sets you logged in this workout will be lost/)).toBeTruthy()
    expect(active()).toBeTruthy()
    tapInSheet('Discard')
    expect(active()).toBeFalsy()
    expect(navigated).toEqual(['/home'])
  })
})

describe('next exercise', () => {
  it('waits for a tap on Next once the exercise is done, and names what is next', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false))])
    logSet()
    expect(active().cur).toBe(0)
    expect(setKey().textContent).toBe('Set done')
    expect(view.container.textContent).toContain('Up nextbarbell incline bench press1 set, 60 kg, 5 reps')
    tapPage('Next')
    expect(active().cur).toBe(1)
    expect(exerciseShown()).toBe('barbell incline bench press')
  })

  it('offers no Next while a set is still open, and skips ahead from the overview', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false))])
    expect(pageButtonIfAny(/^Next/)).toBeNull()
    const list = openOverview()
    expect(list.getByRole('button', { name: /^Barbell bench press/ }).getAttribute('aria-current')).toBe('step')
    click(list.getByRole('button', { name: /^Barbell incline bench press/ }))
    expect(active().cur).toBe(1)
    expect(openSheets()).toEqual([])
  })

  it('goes back to an earlier exercise that still has sets before it offers to finish', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false))], { cur: 1 })
    logSet()
    tapPage('Next')
    expect(active().cur).toBe(0)
    tapPage('Skip rest')
    logSet()
    expect(pageButtonIfAny(/^Next/)).toBeNull()
    tapPage('Finish workout')
    expect(active()).toBeFalsy()
    expect(useStore.getState().S.workouts).toHaveLength(1)
  })

  it('ignores a second tap that lands where Log set was a moment ago', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    logSet()
    const skip = screen().getByRole('button', { name: 'Skip rest' })
    click(skip)
    expect(useUI.getState().timer).toBeTruthy()
    tapPage('Skip rest')
    expect(useUI.getState().timer).toBeNull()
  })
})

describe('the sets of an exercise', () => {
  it('adds a set', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    openSets()
    tapInSheet('Add set')
    expect(active().entries[0].sets).toHaveLength(2)
  })

  it('adds a warm-up set, marks it W1 and makes it the set to do', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    const list = openSets()
    expect(list.queryByRole('button', { name: 'Warm-up set 1' })).toBeNull()
    tapInSheet('Add warm-up set')
    expect(list.getByRole('button', { name: 'Warm-up set 1' }).textContent).toBe('W1')
    expect(active().entries[0].sets.filter(s => s.phase === 'warmup')).toHaveLength(1)
    closeTop()
    expect(setKey().textContent).toBe('Warm-up set 1')
    expect(view.container.textContent).toContain('Warm-up')
  })

  it('numbers warm-up and working sets separately', () => {
    view = renderWorkoutApp([entry('0025', [
      { weight: 20, r: 5, done: false, phase: 'warmup' },
      { weight: 30, r: 5, done: false, phase: 'warmup' },
      { weight: 60, r: 5, done: false },
    ])])
    expect(screen().getByRole('textbox', { name: 'Warm-up set 1 Weight (kg)' })).toBeTruthy()
    const list = openSets()
    expect(list.getByRole('button', { name: 'Warm-up set 2' })).toBeTruthy()
    expect(list.getByRole('button', { name: 'Set 1 of 1' })).toBeTruthy()
    expect(list.getByRole('checkbox', { name: 'Log warm-up set 1' })).toBeTruthy()
  })

  it('opens on the first set not yet logged', () => {
    view = renderWorkoutApp([entry('0025', sets(true, false, false))])
    expect(setKey().textContent).toBe('Set 2 of 3')
  })

  it('opens the set picked from the list, and comes back to the workout', () => {
    view = renderWorkoutApp([entry('0025', sets(true, false, false))])
    openSets()
    tapInSheet('Set 1 of 3')
    expect(openSheets()).toEqual([])
    expect(setKey().textContent).toBe('Set 1 of 3')
    click(button('Increase Set 1 Reps'))
    expect(active().entries[0].sets.map(s => s.r)).toEqual([6, 5, 5])
    tapPage('Back to the workout')
    expect(setKey().textContent).toBe('Set 2 of 3')
  })

  it('logs a later set out of order without losing the open one', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    openSets()
    tapInSheet('Set 2 of 2')
    logSet()
    expect(active().entries[0].sets.map(s => s.done)).toEqual([false, true])
    expect(setKey().textContent).toBe('Set 1 of 2')
  })

  it('removes the last set, but not the only one', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    const list = openSets()
    expect(list.getByRole('button', { name: 'Remove set' }).disabled).toBe(true)
    tapInSheet('Add set')
    expect(list.getByRole('button', { name: 'Remove set' }).disabled).toBe(false)
    tapInSheet('Remove set')
    expect(active().entries[0].sets).toHaveLength(1)
  })

  it('takes away a set still to do before a logged one, and asks before it removes a logged one', () => {
    view = renderWorkoutApp([entry('0025', sets(true, false, true))])
    openSets()
    tapInSheet('Remove set')
    expect(active().entries[0].sets.map(s => s.done)).toEqual([true, true])

    tapInSheet('Remove set')
    expect(active().entries[0].sets).toHaveLength(2)
    expect(view.container.textContent).toContain('Remove set 2?')
    tapInSheet('Keep it')
    expect(active().entries[0].sets).toHaveLength(2)

    tapInSheet('Remove set')
    tapInSheet('Remove')
    expect(active().entries[0].sets).toHaveLength(1)
  })

  it('removes a warm-up set from its own button, keeping at least one set', () => {
    view = renderWorkoutApp([entry('0025', [
      { weight: 20, r: 5, done: false, phase: 'warmup' },
      { weight: 60, r: 5, done: false },
    ])])
    const list = openSets()
    click(list.getAllByRole('button', { name: 'Remove set' })[0])
    expect(active().entries[0].sets).toEqual([expect.objectContaining({ weight: 60 })])
    expect(list.queryByRole('button', { name: /^Warm-up set/ })).toBeNull()
  })

  it('does not offer to remove a lone warm-up set', () => {
    view = renderWorkoutApp([entry('0025', [{ weight: 20, r: 5, done: false, phase: 'warmup' }])])
    expect(openSets().getAllByRole('button', { name: 'Remove set' })[0].disabled).toBe(true)
  })

  it('logs and unlogs a set from its check in the list', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    const check = openSets().getByRole('checkbox', { name: 'Log set 1' })
    click(check)
    expect(active().entries[0].sets[0].done).toBe(true)
    click(check)
    expect(active().entries[0].sets[0].done).toBe(false)
  })

  it('takes the set just logged back with Undo, and stops its rest', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    logSet()
    expect(useUI.getState().timer).toBeTruthy()
    click(button('Undo set 1'))
    expect(active().entries[0].sets.map(s => s.done)).toEqual([false, false])
    expect(useUI.getState().timer).toBeNull()
    expect(setKey().textContent).toBe('Set 1 of 2')
  })

  it('keeps the note on last time in place through the rest, next to Undo on its own line', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    const note = () => within(view.container).queryByText(/^First time/)
    expect(note()).toBeTruthy()
    logSet()
    expect(note()).toBeTruthy()
    expect(button('Undo set 1')).toBeTruthy()
    act(() => { useUI.getState().stopRest() })
    expect(note()).toBeTruthy()
    expect(button('Undo set 1')).toBeTruthy()
  })

  it('still offers Undo once the rest is over, until the next set is logged', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    expect(pageButtonIfAny(/^Undo/)).toBeNull()
    logSet()
    act(() => { useUI.getState().stopRest() })
    expect(setKey().textContent).toBe('Set 2 of 2')
    click(button('Undo set 1'))
    expect(active().entries[0].sets.map(s => s.done)).toEqual([false, false])
  })

  it('starts the rest again when a set taken back is logged again', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    logSet()
    click(button('Undo set 1'))
    logSet()
    expect(useUI.getState().timer).toBeTruthy()
  })
})

describe('exercise tools', () => {
  it('opens how to do the exercise', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    click(button('How to do it'))
    expect(within(topSheet()).getByRole('heading', { name: 'How to' })).toBeTruthy()
    expect(within(topSheet()).getByText(/^Lie flat on a bench/)).toBeTruthy()
  })

  it('edits a note from the page and from the menu', () => {
    view = renderWorkoutApp([{ ...entry('0025', sets(false)), notes: 'Slow tempo' }])
    expect(screen().getByText('Slow tempo')).toBeTruthy()
    click(button('Edit note'))
    expect(sheetField('Exercise note').value).toBe('Slow tempo')
    closeTop()
    openMenu()
    tapInSheet('Edit note')
    expect(sheetField('Exercise note').value).toBe('Slow tempo')
  })

  it('starts a timed hold from its Start set key and leaves no second key to press', () => {
    view = renderWorkoutApp([{ id: '0025', target: { mode: 'time', sec: 30, sets: 2 }, sets: [{ weight: 0, sec: 30, done: false }, { weight: 0, sec: 30, done: false }] }])
    tapPage('Start set')
    expect(useUI.getState().work).toBeTruthy()
    expect(pageButtonIfAny('Start set')).toBeNull()
    expect(screen().getByRole('timer').textContent).toContain('0:30')
  })
})

describe('supersets', () => {
  const pair = () => [
    { ...entry('0025', sets(false)), ss: undefined },
    entry('0047', sets(false)),
  ]

  it('pairs with the next exercise from the menu, then splits', () => {
    view = renderWorkoutApp(pair())
    const menu = openMenu()
    expect(menu.queryByText('Superset with previous exercise')).toBeNull()
    tapInSheet('Superset with next exercise')
    expect(active().entries.map(e => !!e.group)).toEqual([true, true])
    expect(openMenu().getByRole('heading').textContent).toBe('barbell bench press + barbell incline bench press')
    tapInSheet('Split superset')
    expect(active().entries.map(e => !!e.group)).toEqual([false, false])
    expect(openMenu().queryByText('Split superset')).toBeNull()
  })

  it('pairs with the previous exercise when on the second', () => {
    view = renderWorkoutApp(pair(), { cur: 1 })
    expect(openMenu().queryByText('Superset with next exercise')).toBeNull()
    tapInSheet('Superset with previous exercise')
    expect(active().entries.map(e => !!e.group)).toEqual([true, true])
  })

  it('offers no pairing from inside a superset', () => {
    view = renderWorkoutApp(pair())
    openMenu()
    tapInSheet('Superset with next exercise')
    expect(openMenu().queryByText(/^Superset with/)).toBeNull()
  })

  it('names a superset segment for both exercises joined by plus', () => {
    view = renderWorkout([
      { ...entry('0025', sets(false)), group: 'a' },
      { ...entry('0047', sets(false)), group: 'a' },
    ])
    expect(screen().getByRole('button', { name: 'Go to barbell bench press + barbell incline bench press' })).toBeTruthy()
    expect(screen().getAllByRole('button', { name: /^Go to / })).toHaveLength(1)
  })

  it('shows one exercise of the superset at a time, and moves to the partner with no rest', () => {
    view = renderWorkoutApp([
      { ...entry('0025', sets(false, false)), group: 'a' },
      { ...entry('0047', sets(false, false)), group: 'a' },
    ])
    expect(exerciseShown()).toBe('barbell bench press')
    expect(view.container.textContent).toContain('Then, with no restbarbell incline bench press')
    logSet()
    expect(exerciseShown()).toBe('barbell incline bench press')
    expect(useUI.getState().timer).toBeNull()
    logSet()
    expect(exerciseShown()).toBe('barbell bench press')
    expect(useUI.getState().timer).toBeTruthy()
  })

  it('takes back the set of the first exercise after the superset moved on', () => {
    view = renderWorkoutApp([
      { ...entry('0025', sets(false, false)), group: 'a' },
      { ...entry('0047', sets(false, false)), group: 'a' },
    ])
    logSet()
    openSets()
    closeTop()
    logSet()
    click(button('Undo set 1'))
    expect(active().entries.map(e => e.sets[0].done)).toEqual([true, false])
    expect(exerciseShown()).toBe('barbell incline bench press')
  })

  it('offers pairing with a third exercise from the middle', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false)), entry('0025', sets(false))], { cur: 1 })
    const menu = openMenu()
    expect(menu.getByText('Superset with previous exercise')).toBeTruthy()
    expect(menu.getByText('Superset with next exercise')).toBeTruthy()
  })
})

describe('adding an exercise', () => {
  it('puts the picked exercise and its saved config into a freestyle workout', () => {
    view = renderWorkoutApp([])
    click(button('Add exercise'))
    pickExercise('band lying straight leg raise')
    typeInSheet('Sets', 2)
    typeInSheet('Reps', 6)
    tapInSheet('Add to routine')
    expect(active().entries).toHaveLength(1)
    expect(active().entries[0].id).toBe('1002')
    expect(active().entries[0].sets).toHaveLength(2)
    expect(active().entries[0].sets[0].r).toBe(6)
  })

  it('seeds a freestyle config from the exercise\'s own history', () => {
    view = renderWorkoutApp([])
    act(() => useStore.setState(st => ({ S: { ...st.S, workouts: [{ id: 'w1', date: '2026-08-01', name: 'Old', entries: [{ id: '1002', target: { sets: 4, reps: 7, weight: 0, mode: 'reps' }, sets: Array.from({ length: 4 }, () => ({ weight: 0, r: 7, done: true })) }] }] } })))
    click(button('Add exercise'))
    pickExercise('band lying straight leg raise')
    expect(sheetField('Sets').value).toBe('4')
    expect(sheetField('Reps').value).toBe('7')
  })

  it('adds to a routine workout without the freestyle history seed, and offers the routine rule', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    const routine = { id: 'r1', name: 'Push', icon: 'pushup', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }
    act(() => useStore.setState(st => ({ S: {
      ...st.S,
      routines: [routine],
      active: { ...st.S.active, routineId: 'r1' },
      workouts: [{ id: 'w1', date: '2026-08-01', name: 'Old', entries: [{ id: '1002', target: { sets: 4, reps: 7, weight: 0, mode: 'reps' }, sets: Array.from({ length: 4 }, () => ({ weight: 0, r: 7, done: true })) }] }],
    } })))
    openOverview()
    tapInSheet('Add exercise')
    pickExercise('band lying straight leg raise')
    expect(sheetField('Sets').value).not.toBe('4')
    expect(within(topSheet()).getByText('Add to routine')).toBeTruthy()
    tapInSheet('Add to routine')
    expect(active().entries.map(e => e.id)).toEqual(['0025', '1002'])
  })

  it('inherits the progression of the workout\'s own routine, not another one', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    const other = { id: 'r-other', name: 'Other', icon: 'pushup', prog: 'linear', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }
    const mine = { id: 'r-mine', name: 'Mine', icon: 'pushup', prog: 'off', ex: [{ id: '0025', sets: 3, reps: 8, weight: 50 }] }
    act(() => useStore.setState(st => ({ S: {
      ...st.S,
      routines: [other, mine],
      active: { ...st.S.active, routineId: 'r-mine' },
    } })))
    openOverview()
    tapInSheet('Add exercise')
    pickExercise('band lying straight leg raise')
    expect(topSheet().textContent).toContain('Follow the routine (No automatic progression)')
  })
})

describe('what the sets list says about the exercise', () => {
  const about = () => { const text = openSets() && topSheet().textContent.replace(/\s/g, ' '); closeTop(); return text }
  const withHistory = workouts => act(() => useStore.setState(st => ({ S: { ...st.S, workouts } })))

  it('names the muscle and equipment on a plain lift, with no cardio or best note', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    expect(about()).toMatch(/Chest, Barbell/)
    expect(about()).not.toMatch(/Cardio|Best/)
    expect(view.container.textContent).not.toMatch(/per side/)
  })

  it('tags a cardio exercise as Cardio and gives it no muscle', () => {
    view = renderWorkoutApp([{ id: '0025', target: { mode: 'cardio', min: 10, speed: 5 }, sets: [{ min: 10, speed: 5, done: false }] }])
    expect(about()).toContain('Cardio, Barbell')
    expect(about()).not.toContain('Chest')
  })

  it('says how many reps a side when the target is per side, for the set on screen', () => {
    view = renderWorkoutApp([{ id: '0025', target: { mode: 'reps', reps: 10, weight: 60, side: true }, sets: [{ weight: 60, r: 10, done: true }, { weight: 60, r: 8, done: false }] }])
    expect(view.container.textContent).toMatch(/4 per side/)
    openSets()
    tapInSheet('Set 1 of 2')
    expect(view.container.textContent).toMatch(/5 per side/)
  })

  it('shows no per-side note on a timed hold flagged per side', () => {
    view = renderWorkoutApp([{ id: '0025', target: { mode: 'time', sec: 30, side: true }, sets: [{ weight: 0, sec: 30, done: false }] }])
    expect(view.container.textContent).not.toMatch(/per side/)
  })

  it('shows the best and the last time only once there is history', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    expect(view.container.textContent).toContain('First time')
    expect(about()).not.toMatch(/Best|Last time/)
    withHistory([{ id: 'w1', date: '2026-08-01', name: 'Old', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 50, r: 3, done: true }] }] }])
    expect(view.container.textContent).toContain('Same as last time')
    expect(about()).toContain('Best 60 kg')
    expect(about()).toMatch(/Last time [^:]*: 60×5, 50×3/)
  })

  it('says how far this set is from the same set last time', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    withHistory([{ id: 'w1', date: '2026-08-01', name: 'Old', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 57.5, r: 5, done: true }, { weight: 50, r: 3, done: true }] }] }])
    expect(view.container.textContent.replace(/\s/g, ' ')).toContain('+2.5 kg since last time')
  })

  it('labels the Last time line with the Routine it came from when it is not the current one', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        routines: [{ id: 'pull', name: 'Pull Day', ex: [] }],
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', name: 'Pull Day', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(about()).toMatch(/Last time in Pull Day [^:]*: 60 kg, 2 × 5/)
  })

  it('keeps a labelled Last time line after the Routine it came from is deleted', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        routines: [],
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', name: 'Pull Day', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(about()).toMatch(/Last time in Pull Day [^:]*: 60 kg, 2 × 5/)

    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(about()).toMatch(/Last time in another routine [^:]*: 60 kg, 2 × 5/)
  })
})

describe('where the page stands', () => {
  let scrollTo
  beforeEach(() => { scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {}) })

  it('goes to the top when a different exercise becomes current', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false))])
    scrollTo.mockClear()
    act(() => { useStore.getState().act({ type: 'goTo', entry: 1 }) })
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('stays put when a set is logged', () => {
    view = renderWorkoutApp([entry('0025', sets(false, false))])
    scrollTo.mockClear()
    logSet()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('says which exercise of how many this is', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false))], { cur: 1 })
    expect(exerciseKey().textContent).toBe('Exercise 2 of 2')
  })
})
