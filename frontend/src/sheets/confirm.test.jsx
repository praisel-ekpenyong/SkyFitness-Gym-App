// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useUI } from '../store/useUI.ts'
import { confirmSheet } from './confirm.jsx'

let container
let root

const screen = () => within(container)

const open = async opts => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { confirmSheet(opts) })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  vi.restoreAllMocks()
})

describe('confirm sheet', () => {
  it('without a title is named Confirm, offers the default keys, and just closes', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    await open({ message: 'Gone for good.' })

    expect(screen().getByRole('alertdialog', { name: 'Confirm' })).toBeTruthy()
    expect(screen().queryByRole('heading', { level: 3 })).toBeNull()
    expect(screen().getByText('Gone for good.')).toBeTruthy()

    fireEvent.click(screen().getByRole('button', { name: 'Confirm' }))

    expect(errors.mock.calls.flat().join(' ')).not.toContain('is not a function')
    expect(useUI.getState().sheets).toEqual([])
  })

  it('shows its title and the words it was given, and Cancel closes without confirming', async () => {
    const onConfirm = vi.fn()
    await open({
      title: 'Delete workout?',
      message: 'This removes it for good.',
      confirmText: 'Delete',
      cancelText: 'Keep it',
      danger: true,
      onConfirm,
    })

    expect(screen().getByRole('heading', { level: 3, name: 'Delete workout?' })).toBeTruthy()
    fireEvent.click(screen().getByRole('button', { name: 'Keep it' }))

    expect(onConfirm).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toEqual([])
  })
})
