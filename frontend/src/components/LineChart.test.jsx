// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, screen } from '@testing-library/dom'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import LineChart from './LineChart.tsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root

beforeEach(async () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  const points = [
    { t: Date.UTC(2026, 0, 5, 12), date: '2026-01-05', y: 80, note: 'first' },
    { t: Date.UTC(2026, 0, 25, 12), date: '2026-01-25', y: 90, note: 'last' },
  ]
  await act(async () => { root.render(<LineChart points={points} unit="kg" />) })
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

describe('LineChart reading', () => {
  const chart = () => screen.getByRole('slider')

  it('shows the reading nearest a finger', async () => {
    await act(async () => { fireEvent.touchStart(chart(), { touches: [{ clientX: 330 }] }) })
    expect(screen.getByText(/last/).textContent).toContain('90')
    await act(async () => { fireEvent.touchMove(chart(), { touches: [{ clientX: 40 }] }) })
    expect(screen.getByText(/first/).textContent).toContain('80')
  })

  it.each(['touchEnd', 'touchCancel'])('takes the reading away on %s, so scrolling past leaves nothing behind', async event => {
    await act(async () => { fireEvent.touchStart(chart(), { touches: [{ clientX: 330 }] }) })
    await act(async () => { fireEvent[event](chart()) })
    expect(screen.queryByText(/last/)).toBeNull()
  })

  it('shows the reading nearest the mouse and hides it when the mouse leaves', async () => {
    await act(async () => { fireEvent.mouseMove(chart(), { clientX: 330 }) })
    expect(screen.getByText(/last/).textContent).toContain('90')
    await act(async () => { fireEvent.mouseOut(chart(), { relatedTarget: document.body }) })
    expect(screen.queryByText(/last/)).toBeNull()
  })
})

describe('LineChart keyboard reading', () => {
  const chart = () => screen.getByRole('slider', { name: /^Chart of 2 readings/ })

  it('says the latest reading, and shows it when focus arrives', async () => {
    expect(chart()).toHaveProperty('value', '2')
    expect(chart().getAttribute('aria-valuetext')).toContain('last')
    expect(screen.queryByText(/last/)).toBeNull()
    await act(async () => { chart().focus() })
    expect(screen.getByText(/last/).textContent).toContain('90')
  })

  it('moves to another reading and takes it away when focus leaves', async () => {
    await act(async () => { chart().focus() })
    await act(async () => { fireEvent.input(chart(), { target: { value: '1' } }) })
    expect(chart().getAttribute('aria-valuetext')).toContain('first')
    expect(screen.getByText(/first/).textContent).toContain('80')
    await act(async () => { chart().blur() })
    expect(screen.queryByText(/first/)).toBeNull()
  })
})

describe('LineChart goal label', () => {
  const goalAnchor = async goal => {
    const points = [
      { t: Date.UTC(2026, 0, 5, 12), date: '2026-01-05', y: 80 },
      { t: Date.UTC(2026, 0, 25, 12), date: '2026-01-25', y: 90 },
    ]
    await act(async () => { root.render(<LineChart points={points} unit="kg" goal={goal} />) })
    return screen.getByText(`Goal ${goal}`).getAttribute('text-anchor')
  }

  it('sits at the end of the line that is further from the goal', async () => {
    expect(await goalAnchor(89)).toBe('start')
    expect(await goalAnchor(81)).toBe('end')
  })
})
