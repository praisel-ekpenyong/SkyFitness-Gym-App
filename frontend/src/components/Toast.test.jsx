// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Toast from './Toast.tsx'
import { useUI } from '../store/useUI.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ toastMsg: '' })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container.remove()
  root = null
  container = null
  useUI.setState({ toastMsg: '' })
})

describe('Toast', () => {
  it('shows the message the store was given, and nothing before one arrives', async () => {
    await act(async () => { root.render(<Toast />) })
    expect(container.textContent).toBe('')

    await act(async () => { useUI.getState().toast('Set saved') })
    expect(container.textContent).toBe('Set saved')
  })

  it('is announced, from a region that is there before the message is', async () => {
    await act(async () => { root.render(<Toast />) })
    const region = within(container).getByRole('status')
    await act(async () => { useUI.getState().toast('Set saved') })
    expect(region.textContent).toBe('Set saved')
  })

  it('keeps its words while it fades out, and drops them once it is gone', async () => {
    await act(async () => { root.render(<Toast />) })
    const region = within(container).getByRole('status')
    await act(async () => { useUI.getState().toast('Set saved') })
    await act(async () => { fireEvent.transitionEnd(region) })
    expect(region.textContent, 'the fade in ends with the message up').toBe('Set saved')

    await act(async () => { useUI.setState({ toastMsg: '' }) })
    expect(region.textContent).toBe('Set saved')
    await act(async () => { fireEvent.transitionEnd(region) })
    expect(region.textContent).toBe('')
  })
})
