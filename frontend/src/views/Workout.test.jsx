// @vitest-environment happy-dom
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { tapInSheet } from '../test/sheet-host.jsx'
import { closeTop, exerciseKey, openMenu, openOverview, pageButtonIfAny, tapPage } from '../test/workout-page.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

function exercise(id, sets, extra = {}) {
  return {
    id,
    target: { mode: 'reps', reps: 5, weight: 60, bodyweight: false },
    sets: sets.map(done => ({ weight: 60, r: 5, done })),
    ...extra,
  }
}

const screen = () => within(view.container)
const dialog = () => screen().getByRole('dialog')
const openSheets = () => useUI.getState().sheets
const activeEntry = () => useStore.getState().S.active.entries[0]

function typeInto(textbox, value) {
  fireEvent.change(textbox, { target: { value } })
}

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = null
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
})

describe('the list and the finish button share one progress reading', () => {
  it('an unticked warm-up neither stalls Finish nor fakes an open set', () => {
    view = renderWorkoutApp([{
      id: '0025',
      target: { mode: 'reps', reps: 5, weight: 100, bodyweight: false },
      sets: [
        { weight: 40, r: 5, done: false, phase: 'warmup' },
        { weight: 100, r: 8, done: true },
        { weight: 100, r: 8, done: true },
      ],
    }])

    expect(screen().queryByRole('button', { name: 'Log set' })).toBeNull()
    const line = openOverview().getByRole('button', { name: /^Barbell bench press/ })
    expect(within(line).getByLabelText('Done')).toBeTruthy()
    closeTop()

    tapPage('Finish workout')
    expect(useStore.getState().S.active).toBeFalsy()
    expect(useStore.getState().S.workouts).toHaveLength(1)
  })
})

describe('workout screen hierarchy', () => {
  it('carries progress in the segments, and in words in the list of exercises', () => {
    view = renderWorkoutApp([exercise('0025', [false, false]), exercise('0047', [false])])

    expect(exerciseKey().textContent).toBe('Exercise 1 of 2')
    const segments = screen().getAllByRole('button', { name: /^Go to / })
    expect(segments).toHaveLength(2)
    expect(segments[0].getAttribute('aria-current')).toBe('step')
    expect(segments[1].getAttribute('aria-current')).toBeNull()
    expect(screen().getByRole('group', { name: 'Exercises in this workout' })).toBeTruthy()
    expect(screen().getByRole('button', { name: 'Go to barbell bench press' })).toBeTruthy()
    expect(screen().getByRole('button', { name: 'Go to barbell incline bench press' })).toBeTruthy()
    const list = openOverview()
    expect(list.getByRole('button', { name: /^Barbell bench press/ }).textContent).toContain('0 of 2')
    expect(list.getByRole('button', { name: /^Barbell incline bench press/ }).textContent).toContain('1 set')
  })

  it('shows each segment\'s progress as its filled width', () => {
    view = renderWorkoutApp([
      exercise('0025', [true, false]),
      exercise('0047', [true]),
      { id: '1002', target: { mode: 'reps', reps: 5, weight: 0, bodyweight: false }, sets: [{ weight: 0, r: 5, done: false, phase: 'warmup' }] },
    ])

    const widthOf = name => screen().getByRole('button', { name }).querySelector('i').style.transform
    expect(widthOf('Go to barbell bench press'), 'sighted lifter sees half the first segment filled; the inline transform is that width in a layout-free test').toBe('scaleX(0.5)')
    expect(widthOf('Go to barbell incline bench press'), 'sighted lifter sees the second segment filled once its only set is logged').toBe('scaleX(1)')
    expect(widthOf('Go to band lying straight leg raise'), 'a segment with no work sets yet is empty, not full or NaN-scaled; the inline transform is that width in a layout-free test').toBe('scaleX(0)')
  })

  it('keeps everything that changes the exercise in one menu, each named for what it does', () => {
    view = renderWorkoutApp([exercise('0025', [false]), exercise('0047', [false])])

    expect(openMenu().getAllByRole('button').map(b => b.textContent))
      .toEqual(['Add a note', 'Replace exercise', 'Start a rest1:30', 'Superset with next exercise', 'Remove exercise'])
  })

  it('offers no Finish on the page while sets remain; the list has Finish and Discard', () => {
    view = renderWorkoutApp([exercise('0025', [true, false]), exercise('0047', [false])])

    expect(pageButtonIfAny(/finish/i)).toBeNull()
    const list = openOverview()
    expect(list.getByRole('button', { name: 'Finish workout' })).toBeTruthy()
    expect(list.getByRole('button', { name: 'Discard workout' })).toBeTruthy()
  })
})

describe('Workout exercise notes and note sheet', () => {
  it('shows the note on the page as a button that edits it', () => {
    view = renderWorkoutApp([exercise('0025', [false], { notes: 'Seat height 5, pin 8' })])

    expect(screen().getByRole('button', { name: 'Edit note' }).textContent).toContain('Seat height 5, pin 8')
  })

  it('shows no note callout when there is no note, and offers one in the menu', () => {
    view = renderWorkoutApp([exercise('0025', [false])])

    expect(screen().queryByRole('button', { name: 'Edit note' })).toBeNull()
    expect(openMenu().getByRole('button', { name: 'Add a note' })).toBeTruthy()
  })

  it('tapping the note opens the note sheet for that exercise, and it is a real button for the keyboard', () => {
    view = renderWorkoutApp([exercise('0025', [false], { notes: 'Focus on chest squeeze' })])
    const callout = screen().getByRole('button', { name: 'Edit note' })

    expect(callout.tagName).toBe('BUTTON')
    fireEvent.click(callout)
    expect(openSheets()).toHaveLength(1)
    expect(within(dialog()).getByRole('heading').textContent).toContain('Note ·')
    expect(within(dialog()).getByRole('textbox', { name: 'Exercise note' }).value).toBe('Focus on chest squeeze')
  })

  it('Add a note opens an empty note sheet', () => {
    view = renderWorkoutApp([exercise('0025', [false])])

    openMenu()
    tapInSheet('Add a note')
    expect(within(dialog()).getByRole('heading').textContent).toContain('Note ·')
    expect(within(dialog()).getByRole('textbox', { name: 'Exercise note' }).value).toBe('')
  })

  it('the note sheet edits and saves the note onto the active entry, then closes', () => {
    view = renderWorkoutApp([exercise('0025', [false], { notes: 'Old cue' })])
    fireEvent.click(screen().getByRole('button', { name: 'Edit note' }))

    const textbox = within(dialog()).getByRole('textbox', { name: 'Exercise note' })
    expect(textbox.getAttribute('placeholder')).toBe('Notes, cues, or machine setup…')
    expect(textbox.getAttribute('maxlength')).toBe('500')

    typeInto(textbox, 'Seat height 6, pin 9')
    expect(within(dialog()).getByText('20/500')).toBeTruthy()

    fireEvent.click(within(dialog()).getByRole('button', { name: /Save note/ }))
    expect(activeEntry().notes).toBe('Seat height 6, pin 9')
    expect(openSheets()).toHaveLength(0)
  })

  it('the note sheet clears the note off the active entry, then closes', () => {
    view = renderWorkoutApp([exercise('0025', [false], { notes: 'Temporary cue to clear' })])
    fireEvent.click(screen().getByRole('button', { name: 'Edit note' }))

    fireEvent.click(within(dialog()).getByRole('button', { name: /Clear note/ }))
    expect(activeEntry().notes).toBeUndefined()
    expect(openSheets()).toHaveLength(0)
  })
})
