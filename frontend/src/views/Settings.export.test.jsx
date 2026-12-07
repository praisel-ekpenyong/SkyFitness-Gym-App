// @vitest-environment happy-dom
import { act } from 'react'
import { within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const saveJsonFile = vi.fn(async () => 'downloaded')
vi.mock('../platform/json-file.js', () => ({ saveJsonFile, readTextFile: vi.fn() }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../platform/wakelock.js', () => ({ wakeLockSupported: () => true }))

const { default: Settings } = await import('./Settings.jsx')
const { useStore } = await import('../store/useStore.js')
const { DEF, normalizeState } = await import('../lib/profile/index.js')

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

describe('Backup export', () => {
  it('writes the stored key names, so an older Sky and Restore read the file', async () => {
    useStore.getState().replaceState({
      ...structuredClone(DEF),
      workouts: [{ id: 'w1', date: '2026-11-01', start: 1, end: 2, name: 'Push', entries: [{ id: 'a', sets: [{ weight: 50, r: 5, done: true }] }] }],
      bodyweight: [{ date: '2026-11-01', weight: 80 }],
    })
    await act(async () => { root.render(<Settings />) })
    const button = within(container).getByRole('button', { name: 'Export backup (JSON)' })
    await act(async () => { button.click() })
    expect(saveJsonFile).toHaveBeenCalledOnce()
    const file = JSON.parse(saveJsonFile.mock.calls[0][1])
    expect(file.workouts[0].d).toBe('2026-11-01')
    expect(file.workouts[0].entries[0].sets[0].w).toBe(50)
    expect(file.bodyweight[0]).toMatchObject({ d: '2026-11-01', w: 80 })
    expect(file.workouts[0]).not.toHaveProperty('date')
    expect(file.workouts[0].entries[0].sets[0]).not.toHaveProperty('weight')
    expect(file.bodyweight[0]).not.toHaveProperty('date')
    expect(file.bodyweight[0]).not.toHaveProperty('weight')
    expect(normalizeState(file, Date.now()).workouts[0].date).toBe('2026-11-01')
  })
})
