// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { closeTop, clockText, logSet, openMenu, openOverview, pageButtonIfAny, tapPage } from '../test/workout-page.jsx'
import { tapInSheet, topSheet } from '../test/sheet-host.jsx'
import { playTimerWarning } from '../platform/sound.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

const restKey = () => openMenu().getByRole('button', { name: /^Start a rest/ })

function startRest() {
  openMenu()
  tapInSheet(/^Start a rest/)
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

describe('manual rest control', () => {
  it('shows the Rest duration beside Start a rest in the menu', () => {
    view = renderWorkoutApp([entry('1001')])
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(false)
    expect(restKey().textContent).toBe('Start a rest1:30')
  })

  it('updates the label and the countdown length when the Rest duration changes', () => {
    view = renderWorkoutApp([entry('1001')])

    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 }) })

    expect(restKey().textContent).toBe('Start a rest2:00')
    closeTop()
    startRest()
    expect(clockText()).toBe('2:00')
    act(() => vi.advanceTimersByTime(5000))
    expect(clockText()).toBe('1:55')
  })

  it('starts the Rest timer at the shown duration and counts down', () => {
    view = renderWorkoutApp([entry('1001')])

    startRest()

    expect(clockText()).toBe('1:30')
    act(() => vi.advanceTimersByTime(3000))
    expect(clockText()).toBe('1:27')
  })

  it('warns at the end of a manual rest only when sound is on', () => {
    view = renderWorkoutApp([entry('1001')])
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 5 }); useStore.getState().actProfile({ type: 'setField', field: 'sound', value: true }) })
    vi.mocked(playTimerWarning).mockClear()
    startRest()
    act(() => vi.advanceTimersByTime(2000))
    expect(playTimerWarning).toHaveBeenCalledWith(true)
  })

  it('stays silent at the end of a manual rest when sound is off', () => {
    view = renderWorkoutApp([entry('1001')])
    act(() => { useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 5 }); useStore.getState().actProfile({ type: 'setField', field: 'sound', value: false }) })
    vi.mocked(playTimerWarning).mockClear()
    startRest()
    act(() => vi.advanceTimersByTime(2000))
    expect(playTimerWarning).toHaveBeenCalledWith(false)
  })

  it('is offered once in a superset too', () => {
    view = renderWorkoutApp([
      { ...entry('1001'), group: 'g1' },
      { ...entry('1002'), group: 'g1' },
    ])
    expect(openMenu().getAllByRole('button', { name: /^Start a rest/ })).toHaveLength(1)
  })

  it('does not offer a rest in an empty freestyle workout', () => {
    view = renderWorkoutApp([])

    expect(view.container.textContent).toContain('Add your first exercise')
    expect(pageButtonIfAny('Edit exercise')).toBeNull()
  })

  it('does not offer a rest when no Active workout exists', () => {
    view = renderWorkoutApp(null)

    expect(view.container.textContent).toContain('Start workout')
    expect(view.container.querySelector('.pg.log')).toBeNull()
  })

  it('is disabled while a rest runs and is available again after Skip', () => {
    view = renderWorkoutApp([entry('1001')])

    startRest()
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(true)
    closeTop()

    tapPage('Skip rest')
    expect(clockText()).toBeNull()
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(false)
  })

  it('is disabled while a Hold timer runs and is available again when the hold ends', () => {
    view = renderWorkoutApp([entry('1001')])

    act(() => { useUI.getState().startWork(3, 'Hold', vi.fn(), () => true) })
    expect(clockText()).toBe('0:03')
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(true)
    closeTop()

    act(() => vi.advanceTimersByTime(3000))
    expect(clockText()).toBeNull()
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(false)
  })

  it('still starts a rest automatically after a performed set', () => {
    view = renderWorkoutApp([entry('1001', [{ weight: 0, r: 1, done: false }, { weight: 0, r: 1, done: false }])])

    logSet()

    expect(clockText()).toBe('1:30')
    expect(/** @type {HTMLButtonElement} */ (restKey()).disabled).toBe(true)
  })

  it('offers the same −15, +15 and Skip on a manual rest', () => {
    view = renderWorkoutApp([entry('1001')])
    startRest()

    tapPage('−15 seconds')
    expect(clockText()).toBe('1:14')
    tapPage('+15 seconds')
    expect(clockText()).toBe('1:28')

    tapPage('Skip rest')
    expect(clockText()).toBeNull()
  })

  it('removes the clock when the workout is finished while resting', () => {
    view = renderWorkoutApp([entry('1001', [{ weight: 0, r: 1, done: true }])])
    startRest()
    expect(clockText()).toBe('1:30')

    tapPage('Finish')

    expect(useStore.getState().S.active).toBeFalsy()
    expect(clockText()).toBeNull()
    expect(useUI.getState().timer).toBeNull()
  })

  it('removes the clock when the workout is discarded while resting', () => {
    view = renderWorkoutApp([entry('1001')])
    startRest()
    expect(clockText()).toBe('1:30')

    openOverview()
    tapInSheet('Discard workout')
    expect(topSheet().getAttribute('role')).toBe('alertdialog')
    tapInSheet('Discard')

    expect(clockText()).toBeNull()
    expect(useUI.getState().timer).toBeNull()
  })
})
