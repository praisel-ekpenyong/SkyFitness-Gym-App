// @vitest-environment happy-dom
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { catalogueOf } from '../lib/catalogue.ts'
import { useUI } from '../store/useUI.ts'
import { entry, resetViewTestState, renderWorkoutApp, cleanupViewTest } from '../test/view-harness.jsx'
import { openSheets } from '../test/sheet-host.jsx'
import { clockText, exerciseKey, logSet, pageButton, pageButtonIfAny, tapPage } from '../test/workout-page.jsx'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = null
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
})

describe('the rest after the last set of an exercise', () => {
  it('opens no sheet, keeps counting while it names the next exercise, and goes on after Next', () => {
    view = renderWorkoutApp([
      entry('1001', [{ weight: 60, r: 5, done: true }, { weight: 60, r: 5, done: false }]),
      entry('1002', [{ weight: 50, r: 5, done: false }]),
    ])
    logSet()

    expect(openSheets()).toEqual([])
    expect(clockText()).toBe('1:30')
    act(() => vi.advanceTimersByTime(3000))
    expect(clockText()).toBe('1:27')
    expect(view.container.textContent).toContain('Up next' + catalogueOf([]).get('1002').name)
    expect(exerciseKey().textContent).toBe('Exercise 1 of 2')

    tapPage('Next')

    expect(exerciseKey().textContent).toBe('Exercise 2 of 2')
    expect(clockText()).toBe('1:26')
    expect(pageButtonIfAny(/^Undo/)).toBeNull()
    tapPage('Skip rest')
    expect(clockText()).toBeNull()
    expect(pageButton('Log set')).toBeTruthy()
  })

  it('lets the rest run out and waits for the lifter to go on', () => {
    view = renderWorkoutApp([
      entry('1001', [{ weight: 60, r: 5, done: false }]),
      entry('1002', [{ weight: 50, r: 5, done: false }]),
    ])
    logSet()
    act(() => vi.advanceTimersByTime(120_000))
    expect(clockText()).toBeNull()
    expect(exerciseKey().textContent).toBe('Exercise 1 of 2')
    tapPage('Next exercise')
    expect(exerciseKey().textContent).toBe('Exercise 2 of 2')
  })

  it('goes back to a skipped exercise after the last one, and finishes only once it is done', () => {
    view = renderWorkoutApp([
      entry('1001', [{ weight: 60, r: 5, done: false }]),
      entry('1002', [{ weight: 50, r: 5, done: false }]),
    ], { cur: 1 })
    logSet()
    expect(clockText()).toBe('1:30')
    expect(view.container.textContent).not.toContain("That's the whole workout!")
    expect(view.container.textContent).toContain('Up next' + catalogueOf([]).get('1001').name)

    tapPage('Next')
    expect(exerciseKey().textContent).toBe('Exercise 1 of 2')
    tapPage('Skip rest')
    logSet()
    expect(clockText()).toBeNull()
    expect(view.container.textContent).toContain("That's the whole workout!")
  })

  it('performing the final set of the session last exercise starts no rest and opens the workout complete sheet', () => {
    view = renderWorkoutApp([
      entry('1001', [{ weight: 60, r: 5, done: true }]),
      {
        ...entry('cardio-last', [{ min: 10, speed: 5, done: false }]),
        target: { mode: 'cardio', min: 10, speed: 5 },
      },
    ], { cur: 1 })
    act(() => useUI.getState().startRest(90, () => false))
    tapPage('Skip rest')
    logSet()

    expect(clockText()).toBeNull()
    expect(view.container.textContent).toContain("That's the whole workout!")
  })
})
