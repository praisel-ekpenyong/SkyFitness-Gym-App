// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { screen, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { entry, seedActiveWorkout } from '../test/view-harness.jsx'
import { supersetEntryChooser } from './superset-chooser.jsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const catalogue = { name: id => 'Exercise ' + id }

let host
let root

beforeEach(() => {
  vi.useFakeTimers()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  host = document.createElement('div')
  document.body.appendChild(host)
  root = createRoot(host)
})

afterEach(() => {
  act(() => { useUI.setState({ sheets: [] }) })
  act(() => { root.unmount() })
  host.remove()
  vi.clearAllTimers()
  vi.useRealTimers()
})

describe('shared superset Entry chooser', () => {
  it('still renders when the active workout ends while it is open', async () => {
    seedActiveWorkout([entry('1001'), entry('1002')])
    await act(async () => { root.render(<Modals />) })
    await act(async () => {
      supersetEntryChooser({ title: 'Replace exercise', prompt: 'Which exercise in this superset do you want to replace?', entryIndices: [0, 1], catalogue, onPick: vi.fn() })
    })
    await act(async () => { useStore.setState(st => ({ S: { ...st.S, active: null } })) })

    expect(within(screen.getByRole('dialog')).getAllByRole('button').length).toBeGreaterThan(0)
  })

  it('lists every Step Entry by Catalogue name and returns the chosen Entry index', async () => {
    seedActiveWorkout([entry('1001'), entry('1002')])
    const onPick = vi.fn()

    await act(async () => { root.render(<Modals />) })
    await act(async () => {
      supersetEntryChooser({
        title: 'Remove exercise',
        prompt: 'Which exercise in this superset do you want to remove?',
        entryIndices: [0, 1],
        catalogue,
        onPick,
      })
    })

    const dialog = screen.getByRole('dialog')
    expect(dialog.textContent).toContain('Which exercise in this superset do you want to remove?')
    expect(within(dialog).getByRole('button', { name: 'Exercise 1001' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Exercise 1002' })).toBeTruthy()

    await act(async () => { within(dialog).getByRole('button', { name: 'Exercise 1002' }).click() })

    expect(onPick).toHaveBeenCalledWith(1)
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('still renders when an entry leaves the workout while it is open', async () => {
    seedActiveWorkout([entry('1001'), entry('1002')])
    await act(async () => { root.render(<Modals />) })
    await act(async () => {
      supersetEntryChooser({
        title: 'Remove exercise',
        prompt: 'Which exercise in this superset do you want to remove?',
        entryIndices: [0, 1],
        catalogue,
        onPick: vi.fn(),
      })
    })

    await act(async () => {
      useStore.setState(st => ({
        S: { ...st.S, active: { ...st.S.active, entries: [entry('1001')] } },
      }))
    })

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'Remove exercise' })).toBeTruthy()
    expect(within(dialog).getByRole('button', { name: 'Exercise 1001' })).toBeTruthy()
  })
})
