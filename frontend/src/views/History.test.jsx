// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { MemoryRouter, useLocation } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import History from './History.tsx'
import { useStore } from '../store/useStore.ts'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'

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
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(new Date(2026, 6, 1, 12))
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
  vi.useRealTimers()
})

describe('History view', () => {
  it('says where workouts will show up when no workout has been logged', async () => {
    await renderHistory([])
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('History')
    expect(screen().getByText('Finish a workout and it shows up here.')).toBeTruthy()
    expect(screen().queryByRole('button', { name: /Push Day/ })).toBeNull()
  })

  it('counts a single workout in the singular', async () => {
    await renderHistory([workout('w1', 'Push Day', '2026-03-01')])
    expect(screen().getByText('1 workout')).toBeTruthy()
    expect(screen().queryByText('Finish a workout and it shows up here.')).toBeNull()
  })

  it('lists workouts newest first, under the month they belong to', async () => {
    await renderHistory([
      workout('w-old', 'Old Day', '2026-02-01'),
      workout('w-new', 'New Day', '2026-03-01'),
    ])
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('March')
    expect(screen().getByText('1 workout')).toBeTruthy()
    expect(screen().getByRole('button', { name: 'February, 1 workout' })).toBeTruthy()
    const rows = screen().getAllByRole('button', { name: /Day/ })
    expect(rows.map(r => r.textContent)).toEqual(['Sun 1New Day60 min', 'Sun 1Old Day60 min'])
  })

  it('shows hours for a workout left running overnight', async () => {
    const start = Date.parse('2026-03-01T10:00:00')
    await renderHistory([{ ...workout('w1', 'Push Day', '2026-03-01'), start, end: start + 1871 * 60000 }])
    expect(screen().getByRole('button', { name: /Push Day/ }).textContent).toContain('31h 11m')
  })

  it('counts whole minutes, like the workout page', async () => {
    await renderHistory([{ ...workout('w1', 'Push Day', '2026-03-01'), end: 49 * 60000 + 50000 }])
    expect(screen().getByRole('button', { name: /Push Day/ }).textContent).toContain('49 min')
  })

  it('goes back to the week from its tab', async () => {
    await renderHistory([workout('w1', 'Push Day', '2026-03-01')])
    fireEvent.click(screen().getByRole('button', { name: 'Week' }))
    expect(screen().getByText('/plan')).toBeTruthy()
  })

  it('updates the list when workouts arrive while the screen is open', async () => {
    await renderHistory([])
    expect(screen().getByText('Finish a workout and it shows up here.')).toBeTruthy()

    await act(async () => {
      useStore.getState().replaceState({ ...JSON.parse(JSON.stringify(DEF)), workouts: [workout('w-late', 'Late Day', '2026-03-02')] })
    })
    expect(screen().getByText('1 workout')).toBeTruthy()
    expect(screen().getByRole('button', { name: /Late Day/ })).toBeTruthy()
    expect(screen().queryByText('Finish a workout and it shows up here.')).toBeNull()
  })

  it('names the year only for a month outside this one, and counts a whole month past the page', async () => {
    const many = Array.from({ length: 70 }, (_, i) => workout('w' + i, 'Day ' + i, '2025-11-01'))
    await renderHistory([...many, workout('w-new', 'New Day', '2026-03-01')])
    expect(screen().getByRole('button', { name: 'November 2025, 70 workouts' })).toBeTruthy()
    expect(screen().getAllByRole('button', { name: /Day/ })).toHaveLength(60)
    fireEvent.click(screen().getByRole('button', { name: 'Show more' }))
    expect(screen().getAllByRole('button', { name: /Day/ })).toHaveLength(71)
    expect(screen().queryByRole('button', { name: 'Show more' })).toBeNull()
  })

  it('opens the recap from the count and the calendar from its key', async () => {
    await renderHistory([workout('w1', 'Push Day', '2026-03-01')])
    fireEvent.click(screen().getByRole('button', { name: '1 workout' }))
    fireEvent.click(screen().getByRole('button', { name: 'Calendar' }))
    expect(useUI.getState().sheets).toHaveLength(2)
  })

  it('opens the tapped workout\'s detail sheet', async () => {
    await renderHistory([
      workout('w-old', 'Old Day', '2026-02-01'),
      workout('w-new', 'New Day', '2026-03-01'),
    ])
    fireEvent.click(screen().getByRole('button', { name: /New Day/ }))
    expect(useUI.getState().sheets).toHaveLength(1)
    const sheet = useUI.getState().sheets.at(-1)
    await act(async () => { root.render(sheet.render(vi.fn())) })
    expect(screen().getByRole('heading', { level: 1 }).textContent).toBe('New Day')
  })
})
