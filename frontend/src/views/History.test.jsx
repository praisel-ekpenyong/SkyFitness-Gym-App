// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import History from './History.jsx'
import { useStore } from '../store/useStore.js'
import { DEF } from '../lib/profile/index.js'
import { useUI } from '../store/useUI.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root

const screen = () => within(container)
const workout = (id, name, date) => ({
  id, name, date, start: 0, end: 3600000,
  entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
})

function Where() {
  const loc = useLocation()
  return <div>{loc.pathname}</div>
}

async function renderHistory(workouts) {
  await act(async () => {
    useStore.getState().replaceState({ ...JSON.parse(JSON.stringify(DEF)), workouts })
    root.render(<MemoryRouter initialEntries={['/history']}><History /><Where /></MemoryRouter>)
  })
}

beforeEach(() => {
  localStorage.clear()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

describe('History view', () => {
  it('shows the empty state and a zero count when no workout has been logged', async () => {
    await renderHistory([])
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('History')
    expect(screen().getByText('0 workouts')).toBeTruthy()
    expect(screen().getByText('No workouts yet.')).toBeTruthy()
    expect(screen().queryByRole('button', { name: /Push Day/ })).toBeNull()
  })

  it('counts a single workout in the singular', async () => {
    await renderHistory([workout('w1', 'Push Day', '2026-03-01')])
    expect(screen().getByText('1 workout')).toBeTruthy()
    expect(screen().queryByText('No workouts yet.')).toBeNull()
  })

  it('lists workouts newest first with a plural count', async () => {
    await renderHistory([
      workout('w-old', 'Old Day', '2026-02-01'),
      workout('w-new', 'New Day', '2026-03-01'),
    ])
    expect(screen().getByText('2 workouts')).toBeTruthy()
    const rows = screen().getAllByRole('button', { name: /Day,/ })
    expect(rows.map(r => r.getAttribute('aria-label'))).toEqual([
      'New Day, Sun 1 Mar, 1 sets',
      'Old Day, Sun 1 Feb, 1 sets',
    ])
  })

  it('goes back to Stats from the header key', async () => {
    await renderHistory([workout('w1', 'Push Day', '2026-03-01')])
    fireEvent.click(screen().getByRole('button', { name: 'Stats' }))
    expect(screen().getByText('/stats')).toBeTruthy()
  })

  it('updates the list when workouts arrive while the screen is open', async () => {
    await renderHistory([])
    expect(screen().getByText('No workouts yet.')).toBeTruthy()

    await act(async () => {
      useStore.getState().replaceState({ ...JSON.parse(JSON.stringify(DEF)), workouts: [workout('w-late', 'Late Day', '2026-03-02')] })
    })
    expect(screen().getByText('1 workout')).toBeTruthy()
    expect(screen().getByRole('button', { name: /Late Day,/ })).toBeTruthy()
    expect(screen().queryByText('No workouts yet.')).toBeNull()
  })

  it('opens the tapped workout\'s detail sheet', async () => {
    await renderHistory([
      workout('w-old', 'Old Day', '2026-02-01'),
      workout('w-new', 'New Day', '2026-03-01'),
    ])
    fireEvent.click(screen().getByRole('button', { name: /New Day,/ }))
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = useUI.getState().sheets.at(-1)
    await act(async () => { root.render(sheet.render(vi.fn())) })
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('New Day')
  })
})
