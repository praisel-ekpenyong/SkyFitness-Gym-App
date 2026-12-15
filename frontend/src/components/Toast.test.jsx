// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Toast from './Toast.jsx'
import { useUI } from '../store/useUI.js'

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
})
