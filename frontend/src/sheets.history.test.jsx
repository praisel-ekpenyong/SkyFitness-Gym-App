// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { describe, it, expect, beforeAll, beforeEach, afterEach, vi } from 'vitest'
import { WorkoutDetail, workoutDetailSheet, Calendar, RecapSheet, WorkoutRow } from './sheets/history.jsx'
import { useStore } from './store/useStore.js'
import { DEF } from './lib/profile/index.js'
import { useUI } from './store/useUI.js'

let container
let root

const screen = () => within(container)
const render = async el => { await act(async () => { root.render(el) }) }
const entryBlockOf = text => screen().getByText(text).parentElement.parentElement

beforeAll(async () => {
  await import('./lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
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

describe('WorkoutDetail', () => {
  it('opens its sheet by workout name', async () => {
    const w = {
      id: 'w-open', name: 'Push Day', date: '2026-03-01', start: 1000, end: 4000,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    useStore.getState().update(s => { s.workouts = [w] })
    workoutDetailSheet(w)
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    await render(sheet.render(vi.fn()))
    expect(screen().getByRole('heading', { level: 3 }).textContent).toBe('Push Day')
  })

  it('shows the long date, duration, volume and session body weight in its subheading', async () => {
    const w = {
      id: 'w-sub', name: 'Push Day', date: '2026-03-01', start: 0, end: 90 * 60000, bw: 80,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    useStore.getState().update(s => { s.workouts = [w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)
    expect(container.textContent).toContain(`Sun 1 Mar · 1h 30m · 500\u00a0kg · 80\u00a0kg`)
  })

  it('marks only the exercise that set a Record, and draws a thumb only for a catalogued exercise', async () => {
    const earlier = {
      id: 'w-old', name: 'Push Day', date: '2026-02-01', start: 500, end: 900,
      entries: [
        { id: '0025', sets: [{ weight: 100, r: 5, done: true }] },
        { id: '0047', sets: [{ weight: 60, r: 8, done: true }] },
      ],
    }
    const w = {
      id: 'w-new', name: 'Push Day', date: '2026-03-01', start: 1000, end: 4000,
      entries: [
        { id: '0025', sets: [{ weight: 100, r: 5, done: true }] },
        { id: '0047', sets: [{ weight: 65, r: 8, done: true }] },
        { id: 'gone-exercise', sets: [{ weight: 10, r: 10, done: true }] },
      ],
    }
    useStore.getState().update(s => { s.workouts = [earlier, w] })
    await render(<WorkoutDetail w={w} close={vi.fn()} />)

    const bench = entryBlockOf('barbell bench press')
    expect(bench.textContent).not.toContain('Record')
    expect(bench.querySelector('img, svg')).toBeTruthy()

    const incline = entryBlockOf(/incline bench press/)
    expect(incline.textContent).toContain('Record')

    const gone = entryBlockOf(/gone-exercise/)
    expect(gone.textContent).toContain('10×10')
    expect(gone.querySelector('img, svg')).toBeNull()
  })

  it('deletes the workout only after the danger confirm, then closes and toasts', async () => {
    const w = {
      id: 'w-del', name: 'Push Day', date: '2026-03-01', start: 1000, end: 91000,
      entries: [{ id: '0025', sets: [{ weight: 100, r: 5, done: true }] }],
    }
    useStore.getState().update(s => { s.workouts = [w] })
    const close = vi.fn()
    await render(<WorkoutDetail w={w} close={close} />)

    fireEvent.click(screen().getByRole('button', { name: 'Delete' }))
    expect(useStore.getState().S.workouts).toHaveLength(1)
    expect(close).not.toHaveBeenCalled()

    const confirm = useUI.getState().sheets.at(-1)
    expect(confirm).toBeTruthy()
    await render(confirm.render(vi.fn()))
    expect(screen().getByText('Delete workout?')).toBeTruthy()
    expect(container.textContent).toContain('This removes it from your history for good.')

    fireEvent.click(screen().getByRole('button', { name: 'Delete' }))
    expect(useStore.getState().S.workouts).toHaveLength(0)
    expect(close).toHaveBeenCalledTimes(1)
    expect(useUI.getState().toastMsg).toBe('Workout deleted')
  })
})
