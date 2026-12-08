// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import Modals from '../components/Modals.jsx'
import { useUI } from '../store/useUI.js'
import { resetViewTestState } from '../test/view-harness.jsx'
import { openSheets, pickExercise, sheetField, tapInSheet, topSheet } from '../test/sheet-host.jsx'
import { replaceFlow } from './replace-flow.js'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root
let seed
let commit

/** Starts the shared flow over the real sheet host; a screen adapter is a pair of spies. */
const startReplaceFlow = () => act(() => {
  replaceFlow({ seed, commit, actionLabel: 'Replace' })
})

const heading = () => within(topSheet()).getByRole('heading', { level: 3 }).textContent

beforeEach(async () => {
  resetViewTestState()
  seed = vi.fn(() => ({ sets: 4, reps: 7, weight: 42, mode: 'reps' }))
  commit = vi.fn()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(<Modals />) })
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  container = null
  root = null
  vi.restoreAllMocks()
})

describe('shared exercise replacement flow', () => {
  it('takes the picked exercise and opens its config with the seed the screen supplied', () => {
    startReplaceFlow()

    expect(heading()).toBe('Add exercise')
    pickExercise('band lying straight leg raise')

    expect(seed).toHaveBeenCalledTimes(1)
    expect(seed.mock.calls[0][0]).toMatchObject({ id: '1002' })
    expect(heading()).toBe('band lying straight leg raise')
    expect(sheetField('Sets').value).toBe('4')
    expect(sheetField('Reps').value).toBe('7')
    expect(sheetField('Weight (kg)').value).toBe('42')
  })

  it('closes the picker on save and hands the saved Target to the screen', () => {
    startReplaceFlow()
    pickExercise('band lying straight leg raise')
    tapInSheet('Replace')

    expect(openSheets()).toEqual([])
    expect(commit).toHaveBeenCalledTimes(1)
    const [ex, target] = commit.mock.calls[0]
    expect(ex).toMatchObject({ id: '1002' })
    expect(target).toMatchObject({ sets: 4, reps: 7, weight: 42, mode: 'reps' })
  })

  it('goes back to the picker when the config is cancelled, committing nothing', () => {
    startReplaceFlow()
    pickExercise('band lying straight leg raise')
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(heading()).toBe('Add exercise')
    expect(commit).not.toHaveBeenCalled()

    pickExercise('band squat row')

    expect(heading()).toBe('band squat row')
    expect(commit).not.toHaveBeenCalled()
  })

  it('commits nothing when the picker is closed without a pick', () => {
    startReplaceFlow()
    fireEvent.keyDown(window, { key: 'Escape' })

    expect(openSheets()).toEqual([])
    expect(seed).not.toHaveBeenCalled()
    expect(commit).not.toHaveBeenCalled()
  })

  it('passes the Routine policy and a custom action label through to the config sheet', () => {
    const routine = { id: 'r-double', name: 'Upper', prog: 'double', ex: [{ id: '1002', sets: 3 }] }
    act(() => { replaceFlow({ seed, commit, routine, actionLabel: 'Switch' }) })
    pickExercise('band lying straight leg raise')

    expect(within(topSheet()).getByText('Follow the routine (Double progression)')).toBeTruthy()
    expect(within(topSheet()).getByRole('button', { name: 'Switch' })).toBeTruthy()
  })
})