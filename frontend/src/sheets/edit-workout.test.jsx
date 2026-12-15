// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { DEF } from '../lib/profile/index.js'
import { catalogueOf } from '../lib/catalogue.js'
import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import { EditWorkoutSheet, ReorderExercisesSheet } from './edit-workout.jsx'

let container
let root

const screen = () => within(container)

const renderEdit = async (props = {}) => {
  const callbacks = {
    onReorder: vi.fn(),
    onReplace: vi.fn(),
    onRemove: vi.fn(),
    close: vi.fn(),
    ...props,
  }
  await act(async () => {
    root.render(<EditWorkoutSheet name="Push Day" count={3} {...callbacks} />)
  })
  return callbacks
}

beforeEach(() => {
  vi.useFakeTimers()
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useUI.getState().stopWork()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => {
    useUI.getState().stopWork()
    useUI.setState({ sheets: [] })
  })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  vi.useRealTimers()
  vi.restoreAllMocks()
})

describe('EditWorkoutSheet', () => {
  it('disables Reorder, Replace and Remove while a timed hold is running', async () => {
    await renderEdit()

    const reorder = screen().getByRole('button', { name: /Reorder exercises/ })
    const replace = screen().getByRole('button', { name: /Replace exercise/ })
    const remove = screen().getByRole('button', { name: /Remove exercise/ })
    expect(reorder.disabled).toBe(false)
    expect(replace.disabled).toBe(false)
    expect(remove.disabled).toBe(false)

    await act(async () => { useUI.getState().startWork(30, 'Plank', vi.fn(), () => true) })

    expect(reorder.disabled).toBe(true)
    expect(replace.disabled).toBe(true)
    expect(remove.disabled).toBe(true)
  })

  it('tapping Replace closes the sheet and calls the replacement', async () => {
    const { onReplace, close } = await renderEdit()

    fireEvent.click(screen().getByRole('button', { name: /Replace exercise/ }))

    expect(close).toHaveBeenCalledTimes(1)
    expect(onReplace).toHaveBeenCalledTimes(1)
  })

  it('the Close key closes the sheet', async () => {
    const { close } = await renderEdit()

    fireEvent.click(screen().getByRole('button', { name: 'Close' }))

    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe('ReorderExercisesSheet', () => {
  it('lists the same exercise twice and a row with no sets shows no set count', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    useStore.setState({
      S: {
        ...useStore.getState().S,
        active: {
          id: 'a1', date: '2026-03-01', start: 1000, cur: 0,
          entries: [
            { id: '0025', sets: [{ weight: 60, r: 8, done: false }] },
            { id: '0025', sets: [] },
          ],
        },
      },
    })

    await act(async () => {
      root.render(<ReorderExercisesSheet close={vi.fn()} send={vi.fn()} />)
    })

    const rows = screen().getAllByRole('button', { name: 'barbell bench press' })
    expect(rows).toHaveLength(2)
    expect(rows[0].textContent).toContain('0/1 sets')
    expect(rows[1].textContent).not.toContain('sets')
    expect(errors.mock.calls.flat().join(' ')).not.toContain('same key')
  })

  it('move keys ask to move their own entry in that direction', async () => {
    const send = vi.fn()
    useStore.setState({
      S: {
        ...useStore.getState().S,
        active: {
          id: 'a1', date: '2026-03-01', start: 1000, cur: 0,
          entries: [
            { id: '0025', sets: [{ weight: 60, r: 8, done: false }] },
            { id: '0043', sets: [{ weight: 40, r: 8, done: false }] },
          ],
        },
      },
    })
    await act(async () => {
      root.render(<ReorderExercisesSheet close={vi.fn()} send={send} />)
    })

    fireEvent.click(screen().getByRole('button', { name: `Move ${catalogueOf([]).get('0043').name} up` }))
    expect(send).toHaveBeenCalledWith({ type: 'moveExercise', entry: 1, dir: -1 })

    fireEvent.click(screen().getByRole('button', { name: `Move ${catalogueOf([]).get('0025').name} down` }))
    expect(send).toHaveBeenCalledWith({ type: 'moveExercise', entry: 0, dir: 1 })
    expect(send).toHaveBeenCalledTimes(2)
  })
})
