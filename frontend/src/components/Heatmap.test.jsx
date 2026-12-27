// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Heatmap from './Heatmap.tsx'
import { DEF } from '../lib/profile/index.ts'

const DAYS = ['2026-06-24', '2026-06-26', '2026-06-29']
/** @returns {import('../lib/types.ts').Workout} */
const trainedOn = date => ({ id: date, date, name: 'Push', routineId: null, bw: null, start: 0, end: 3600000, entries: [] })
const square = day => screen.getByRole('button', { name: new RegExp('^' + day) })
const onDay = vi.fn()

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 6, 1, 12))
  onDay.mockClear()
  render(<Heatmap S={{ ...structuredClone(DEF), workouts: DAYS.map(trainedOn) }} onDay={onDay} />)
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe('Heatmap keyboard', () => {
  it('is one Tab stop, on the latest trained day', () => {
    expect(DAYS.map(day => square(day).tabIndex)).toEqual([-1, -1, 0])
  })

  it('moves between trained days with the arrows and keeps the Tab stop there', () => {
    square(DAYS[2]).focus()
    fireEvent.keyDown(square(DAYS[2]), { key: 'ArrowLeft' })
    expect(document.activeElement).toBe(square(DAYS[1]))
    expect(DAYS.map(day => square(day).tabIndex)).toEqual([-1, 0, -1])
    fireEvent.keyDown(square(DAYS[1]), { key: 'Enter' })
    expect(onDay.mock.calls).toEqual([[DAYS[1]]])
  })

  it('leaves Alt and the arrow to the browser', () => {
    square(DAYS[2]).focus()
    fireEvent.keyDown(square(DAYS[2]), { key: 'ArrowLeft', altKey: true })
    expect(document.activeElement).toBe(square(DAYS[2]))
  })
})

describe('Heatmap taps', () => {
  const place = () => DAYS.forEach((day, i) => {
    vi.spyOn(square(day), 'getBoundingClientRect').mockReturnValue(new DOMRect(100, 100 + i * 28, 11, 11))
  })

  it('opens the nearest trained day when the tap misses its square', () => {
    place()
    fireEvent.click(screen.getByText('Mon'), { clientX: 112, clientY: 130 })
    expect(onDay.mock.calls).toEqual([[DAYS[1]]])
  })

  it('opens nothing when no trained day is within reach', () => {
    place()
    fireEvent.click(screen.getByText('Mon'), { clientX: 200, clientY: 130 })
    expect(onDay).not.toHaveBeenCalled()
  })

  it('opens a tapped square once', () => {
    place()
    fireEvent.click(square(DAYS[0]), { clientX: 105, clientY: 105 })
    expect(onDay.mock.calls).toEqual([[DAYS[0]]])
  })
})
