// @vitest-environment happy-dom
import { act } from 'react'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { entry, renderWorkoutApp, resetViewTestState, cleanupViewTest } from '../test/view-harness.jsx'
import { topSheet } from '../test/sheet-host.jsx'
import { openOverview } from '../test/workout-page.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let view

const clock = () => within(topSheet()).getByText(/^\d+:\d{2}$/).textContent

beforeEach(() => {
  vi.useFakeTimers()
  resetViewTestState()
  view = null
})

afterEach(() => {
  cleanupViewTest(view)
  view = null
})

describe('elapsed clock', () => {
  it('floors the elapsed time instead of rounding it', () => {
    view = renderWorkoutApp([entry('1001')], { start: Date.now() - 500 })
    openOverview()

    expect(clock()).toBe('0:00')

    act(() => vi.advanceTimersByTime(1000))

    expect(clock()).toBe('0:01')
  })
})
