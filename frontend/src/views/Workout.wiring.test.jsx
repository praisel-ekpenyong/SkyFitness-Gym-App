// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { setNav } from '../platform/nav.ts'
import { entry, resetViewTestState, renderWorkout, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { topSheet, tapInSheet, pickExercise, sheetField, typeInSheet } from '../test/sheet-host.jsx'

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

  it('stops the elapsed clock when the workout is left', () => {
    view = renderWorkout([entry('0025', sets(false))])
    expect(vi.getTimerCount()).toBeGreaterThan(0)
    act(() => view.root.unmount())
    expect(vi.getTimerCount()).toBe(0)
  })

  it('discards after confirmation and goes home', () => {
    view = renderWorkoutApp([entry('0025', sets(true))])
    click(button('Discard workout'))
    expect(within(topSheet()).getByText('Discard workout?')).toBeTruthy()
    expect(within(topSheet()).getByText(/sets you logged in this session will be lost/)).toBeTruthy()
    expect(active()).toBeTruthy()
    tapInSheet('Discard')
    expect(active()).toBeFalsy()
    expect(navigated).toEqual(['/home'])
  })
})

describe('previous and next', () => {
  it('jumps to the next exercise from the big Next key', () => {
    view = renderWorkout([entry('0025', sets(false)), entry('0047', sets(false))])
    click(screen().getByRole('checkbox', { name: 'Complete set 1' }))
    const next = screen().getByRole('button', { name: /Next: barbell incline bench press/ })
    expect(next.textContent).toBe('Next: barbell incline bench press')
    click(next)
    expect(active().cur).toBe(1)
  })

  it('disables Prev on the first exercise and Next on the last', () => {
    view = renderWorkout([entry('0025', sets(false)), entry('0047', sets(false))])
    expect(button('Prev').disabled).toBe(true)
    expect(button('Next').disabled).toBe(false)
    click(button('Next'))
    expect(active().cur).toBe(1)
    expect(button('Prev').disabled).toBe(false)
    expect(button('Next').disabled).toBe(true)
    click(button('Prev'))
    expect(active().cur).toBe(0)
  })
})

describe('set ladder tools', () => {
  it('adds a set', () => {
    view = renderWorkout([entry('0025', sets(false))])
    click(button('Add set'))
    expect(active().entries[0].sets).toHaveLength(2)
  })

  it('adds a warm-up set and labels the phases', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    expect(screen().queryByText('Warm-up')).toBeNull()
    expect(screen().queryByText('Working sets')).toBeNull()
    click(button('Add warm-up set'))
    expect(screen().getAllByText('Warm-up')).toHaveLength(1)
    expect(screen().getAllByText('Working sets')).toHaveLength(1)
    expect(active().entries[0].sets.filter(s => s.phase === 'warmup')).toHaveLength(1)
  })

  it('numbers warm-up and working sets separately', () => {
    view = renderWorkout([entry('0025', [
      { weight: 20, r: 5, done: false, phase: 'warmup' },
      { weight: 30, r: 5, done: false, phase: 'warmup' },
      { weight: 60, r: 5, done: false },
    ])])
    expect(screen().getAllByText('Warm-up')).toHaveLength(1)
    expect(screen().getByRole('button', { name: 'Warm-up set 2' })).toBeTruthy()
    expect(screen().getByRole('button', { name: 'Set 1 of 1' })).toBeTruthy()
    expect(screen().getByRole('textbox', { name: 'Warm-up set 1 Weight (kg)' })).toBeTruthy()
    expect(screen().getByRole('checkbox', { name: 'Complete warm-up set 1' })).toBeTruthy()
  })

  it('opens on the first set not yet logged', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    expect(screen().getByRole('button', { name: 'Set 1 of 2' }).getAttribute('aria-expanded')).toBe('true')
    expect(screen().getByRole('button', { name: 'Set 2 of 2' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('folds every set once a picked set and the rest are logged', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    click(screen().getByRole('button', { name: 'Set 2 of 2' }))
    expect(screen().getByRole('button', { name: 'Set 2 of 2' }).getAttribute('aria-expanded')).toBe('true')
    click(screen().getByRole('checkbox', { name: 'Complete set 1' }))
    click(screen().getByRole('checkbox', { name: 'Complete set 2' }))
    expect(screen().getByRole('button', { name: 'Set 1 of 2' }).getAttribute('aria-expanded')).toBe('false')
    expect(screen().getByRole('button', { name: 'Set 2 of 2' }).getAttribute('aria-expanded')).toBe('false')
  })

  it('removes the last set, but not the only one', () => {
    view = renderWorkout([entry('0025', sets(false))])
    expect(button('Remove set').disabled).toBe(true)
    click(button('Add set'))
    expect(button('Remove set').disabled).toBe(false)
    click(button('Remove set'))
    expect(active().entries[0].sets).toHaveLength(1)
  })

  it('removes a warm-up set from its own button, keeping at least one set', () => {
    view = renderWorkout([entry('0025', [
      { weight: 20, r: 5, done: false, phase: 'warmup' },
      { weight: 60, r: 5, done: false },
    ])])
    click(screen().getAllByRole('button', { name: 'Remove set' })[0])
    expect(active().entries[0].sets).toHaveLength(1)
    expect(screen().queryByText('Warm-up')).toBeNull()
  })

  it('does not offer to remove a lone warm-up set', () => {
    view = renderWorkout([entry('0025', [{ weight: 20, r: 5, done: false, phase: 'warmup' }])])
    expect(screen().getAllByRole('button', { name: 'Remove set' })[0].disabled).toBe(true)
  })

  it('logs a set from its check', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    click(screen().getByRole('checkbox', { name: 'Complete set 1' }))
    expect(active().entries[0].sets[0].done).toBe(true)
  })

  it('opens a row from its set button', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    const second = screen().getByRole('button', { name: 'Set 2 of 2' })
    expect(second.getAttribute('aria-expanded')).toBe('false')
    click(second)
    expect(second.getAttribute('aria-expanded')).toBe('true')
  })
})

describe('exercise tools', () => {
  it('opens the exercise details', () => {
    view = renderWorkoutApp([entry('0025', sets(false))])
    click(button('Details'))
    expect(topSheet()).toBeTruthy()
  })

  it('adds a note when there is none, and edits it when there is', () => {
    view = renderWorkoutApp([{ ...entry('0025', sets(false)), notes: 'Slow tempo' }])
    expect(screen().queryByRole('button', { name: 'Add note' })).toBeNull()
    expect(screen().getByText('Slow tempo')).toBeTruthy()
    const note = button('Edit note')
    click(note)
    expect(topSheet()).toBeTruthy()
  })

  it.each(['Enter', ' '])('opens the note editor from the keyboard with %j', key => {
    view = renderWorkoutApp([{ ...entry('0025', sets(false)), notes: 'Slow tempo' }])
    fireEvent.keyDown(button('Edit note'), { key })
    expect(topSheet()).toBeTruthy()
  })

  it('ignores other keys on the note', () => {
    view = renderWorkoutApp([{ ...entry('0025', sets(false)), notes: 'Slow tempo' }])
    fireEvent.keyDown(button('Edit note'), { key: 'a' })
    expect(useUI.getState().sheets).toEqual([])
  })

  it('starts a timed hold from its Start set key and blocks a second', () => {
    view = renderWorkout([{ id: '0025', target: { mode: 'time', sec: 30, sets: 2 }, sets: [{ weight: 0, sec: 30, done: false }, { weight: 0, sec: 30, done: false }] }])
    const keys = screen().getAllByRole('button', { name: 'Start set' })
    expect(keys[0].textContent).toContain('Start set')
    click(keys[0])
    expect(useUI.getState().work).toBeTruthy()
    expect(screen().getAllByRole('button', { name: 'Start set' }).every(k => k.disabled)).toBe(true)
  })
})

describe('supersets', () => {
  const pair = () => [
    { ...entry('0025', sets(false)), ss: undefined },
    entry('0047', sets(false)),
  ]

  it('pairs with the next exercise from the Edit workout sheet, then unpairs', () => {
    view = renderWorkoutApp(pair())
    click(button('Edit workout'))
    expect(within(topSheet()).queryByText('Make superset with previous')).toBeNull()
    click(within(topSheet()).getByText('Make superset with next'))
    expect(screen().getByRole('button', { name: 'Unpair' })).toBeTruthy()
    expect(button('Unpair').textContent.trim()).toBe('Unpair')
    click(button('Edit workout'))
    expect(within(topSheet()).getByText(/barbell bench press \+ barbell incline bench press/)).toBeTruthy()
    click(button('Unpair'))
    expect(screen().queryByRole('button', { name: 'Unpair' })).toBeNull()
  })

  it('pairs with the previous exercise when on the second', () => {
    view = renderWorkoutApp(pair(), { cur: 1 })
    click(button('Edit workout'))
    expect(within(topSheet()).queryByText('Make superset with next')).toBeNull()
    click(within(topSheet()).getByText('Make superset with previous'))
    expect(screen().getByRole('button', { name: 'Unpair' })).toBeTruthy()
  })

  it('offers no pairing from inside a superset', () => {
    view = renderWorkoutApp(pair())
    click(button('Edit workout'))
    click(within(topSheet()).getByText('Make superset with next'))
    click(button('Edit workout'))
    expect(within(topSheet()).queryByText(/Make superset/)).toBeNull()
  })

  it('names a superset segment for both exercises joined by plus', () => {
    view = renderWorkout([
      { ...entry('0025', sets(false)), group: 'a' },
      { ...entry('0047', sets(false)), group: 'a' },
    ])
    expect(screen().getByRole('button', { name: 'Go to barbell bench press + barbell incline bench press' })).toBeTruthy()
    expect(screen().getAllByRole('button', { name: /^Go to / })).toHaveLength(1)
  })

  it('keeps the superset partner folded until its turn', () => {
    view = renderWorkout([
      { ...entry('0025', sets(false, false)), group: 'a' },
      { ...entry('0047', sets(false, false)), group: 'a' },
    ])
    expect(screen().getAllByRole('button', { name: 'Set 1 of 2' }).map(b => b.getAttribute('aria-expanded'))).toEqual(['true', 'false'])
    expect(screen().getAllByRole('button', { name: 'Set 2 of 2' }).map(b => b.getAttribute('aria-expanded'))).toEqual(['false', 'false'])
  })

  it('offers pairing with a third exercise from the middle', () => {
    view = renderWorkoutApp([entry('0025', sets(false)), entry('0047', sets(false)), entry('0025', sets(false))], { cur: 1 })
    click(button('Edit workout'))
    expect(within(topSheet()).getByText('Make superset with previous')).toBeTruthy()
    expect(within(topSheet()).getByText('Make superset with next')).toBeTruthy()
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
    click(button('Add exercise'))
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
    click(button('Add exercise'))
    pickExercise('band lying straight leg raise')
    expect(topSheet().textContent).toContain('Follow the routine (No automatic progression)')
  })
})

describe('exercise heading tags', () => {
  const heading = () => screen().getByRole('heading', { level: 2 }).parentElement
  const tagText = () => heading().textContent.replace(/\s/g, ' ')
  const withHistory = workouts => act(() => useStore.setState(st => ({ S: { ...st.S, workouts } })))

  it('adds nothing under the name of a plain lift with no history', () => {
    view = renderWorkout([entry('0025', sets(false))])
    expect(tagText()).toBe('barbell bench press')
  })

  it('tags a cardio exercise as Cardio', () => {
    view = renderWorkout([{ id: '0025', target: { mode: 'cardio', min: 10, speed: 5 }, sets: [{ min: 10, speed: 5, done: false }] }])
    expect(tagText()).toBe('barbell bench pressCardio')
  })

  it('says how many reps a side when the target is per side, from the first set still to do', () => {
    view = renderWorkout([{ id: '0025', target: { mode: 'reps', reps: 10, weight: 60, side: true }, sets: [{ weight: 60, r: 10, done: true }, { weight: 60, r: 8, done: false }] }])
    expect(tagText()).toMatch(/4 per side/)
  })

  it('falls back to the first set when every set is done', () => {
    view = renderWorkout([{ id: '0025', target: { mode: 'reps', reps: 10, weight: 60, side: true }, sets: [{ weight: 60, r: 10, done: true }, { weight: 60, r: 8, done: true }] }])
    expect(tagText()).toMatch(/5 per side/)
  })

  it('shows no per-side note on a timed hold flagged per side', () => {
    view = renderWorkout([{ id: '0025', target: { mode: 'time', sec: 30, side: true }, sets: [{ weight: 0, sec: 30, done: false }] }])
    expect(tagText()).not.toMatch(/per side/)
  })

  it('shows the best volume and the last time only once there is history', () => {
    view = renderWorkout([entry('0025', sets(false))])
    expect(screen().queryByText(/^Best/)).toBeNull()
    expect(screen().queryByText(/^Last time/)).toBeNull()
    withHistory([{ id: 'w1', date: '2026-08-01', name: 'Old', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 50, r: 3, done: true }] }] }])
    expect(screen().getByText(/^Best/).textContent.replace(/\s/g, ' ')).toBe('Best 60 kg')
    expect(screen().getByText(/^Last time/).textContent).toMatch(/60×5, 50×3/)
  })

  it('labels the Last time line with the Routine it came from when it is not the current one', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        routines: [{ id: 'pull', name: 'Pull Day', ex: [] }],
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', name: 'Pull Day', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(screen().getByText(/^Last time in Pull Day/).textContent).toMatch(/60×5, 60×5/)
  })

  it('keeps a labelled Last time line after the Routine it came from is deleted', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        routines: [],
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', name: 'Pull Day', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(screen().getByText(/^Last time in Pull Day/).textContent).toMatch(/60×5, 60×5/)

    act(() => useStore.setState(st => ({
      S: {
        ...st.S,
        workouts: [{ id: 'w1', date: '2026-08-01', routineId: 'pull', entries: [{ id: '0025', target: { mode: 'reps', reps: 5, weight: 60 }, sets: [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: true }] }] }],
      },
    })))
    expect(screen().getByText(/^Last time in another routine/).textContent).toMatch(/60×5, 60×5/)
  })
})

describe('keeping the open set in view', () => {
  let scrollIntoView
  let scrollTo
  const frame = () => act(() => { vi.advanceTimersByTime(50) })

  const originalMatchMedia = window.matchMedia
  const originalFrame = window.requestAnimationFrame

  beforeEach(() => {
    scrollIntoView = vi.fn()
    Element.prototype.scrollIntoView = scrollIntoView
    scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })
  afterEach(() => { delete Element.prototype.scrollIntoView; window.matchMedia = originalMatchMedia; window.requestAnimationFrame = originalFrame })

  const log = (entryIdx, set) => act(() => { useStore.getState().act({ type: 'toggle', entry: entryIdx, set }) })
  const reduceMotion = matches => { window.matchMedia = vi.fn(query => ({ matches: matches && query === '(prefers-reduced-motion: reduce)' })) }

  it('does not scroll on first show', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    frame()
    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('smoothly scrolls the next set into view after one is logged, without jumping to the page top', () => {
    reduceMotion(false)
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    frame()
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'smooth' })
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('scrolls without animation when the lifter prefers reduced motion', () => {
    reduceMotion(true)
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    frame()
    expect(window.matchMedia).toHaveBeenCalledWith('(prefers-reduced-motion: reduce)')
    expect(scrollIntoView).toHaveBeenCalledWith({ block: 'nearest', behavior: 'auto' })
  })

  it('scrolls anyway when the browser cannot report a motion preference', () => {
    window.matchMedia = undefined
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    frame()
    expect(scrollIntoView).toHaveBeenCalled()
  })

  it('goes to the top of the page when a different exercise becomes current', () => {
    view = renderWorkout([entry('0025', sets(false)), entry('0047', sets(false))])
    act(() => { useStore.getState().act({ type: 'goTo', entry: 1 }) })
    frame()
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
  })

  it('does not scroll when the browser cannot schedule a frame', () => {
    window.requestAnimationFrame = undefined
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    frame()
    expect(scrollIntoView).not.toHaveBeenCalled()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('does not scroll when the browser cannot scroll an element into view', () => {
    Element.prototype.scrollIntoView = undefined
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    frame()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('drops a pending jump to the top when the workout is left before the next frame', () => {
    view = renderWorkout([entry('0025', sets(false)), entry('0047', sets(false))])
    act(() => { useStore.getState().act({ type: 'goTo', entry: 1 }) })
    act(() => view.root.unmount())
    frame()
    expect(scrollTo).not.toHaveBeenCalled()
  })

  it('drops a pending scroll when the workout is left before the next frame', () => {
    view = renderWorkout([entry('0025', sets(false, false))])
    log(0, 0)
    act(() => view.root.unmount())
    frame()
    expect(scrollIntoView).not.toHaveBeenCalled()
  })

  it('keeps a superset still on arrival, then follows the partner whose turn it is', () => {
    view = renderWorkout([
      { ...entry('0025', sets(false, false)), group: 'a' },
      { ...entry('0047', sets(false, false)), group: 'a' },
    ])
    expect(scrollTo).toHaveBeenCalledWith(0, 0)
    scrollTo.mockClear()
    act(() => { useStore.getState().act({ type: 'goTo', entry: 1 }) })
    expect(scrollTo).not.toHaveBeenCalled()
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'nearest' })
  })
})

describe('jumping between exercises', () => {
  it('lists every exercise with its progress and goes to the one tapped', () => {
    view = renderWorkoutApp([entry('0025', sets(true, true)), entry('0047', sets(false, false))])
    act(() => { screen().getByRole('button', { name: 'Exercise 1 of 2' }).click() })
    const dialog = within(within(document.body).getByRole('dialog'))
    const done = dialog.getByRole('button', { name: /barbell bench press.*2 of 2/i })
    const waiting = dialog.getByRole('button', { name: /barbell incline bench press.*2 sets/i })
    expect(done.getAttribute('aria-current')).toBe('step')
    act(() => { waiting.click() })
    expect(within(document.body).queryByRole('dialog')).toBeNull()
    expect(useStore.getState().S.active.cur).toBe(1)
  })
})
