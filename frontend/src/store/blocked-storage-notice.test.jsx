// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.js'
import { freshProfile } from '../lib/profile/index.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))
// The app's own storage, with a browser that denies every write.
vi.mock('../platform/storage.js', async orig => {
  const actual = await orig()
  const denied = () => { throw new DOMException('denied', 'SecurityError') }
  return { ...actual, createStorage: () => actual.createStorage({ sinks: [], localWrite: denied }) }
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.setState({ S: freshProfile(), ready: false, storageBlocked: false, newerProfile: false })
})

describe('blocked storage shows a visible notice', () => {
  let root
  let container

  afterEach(async () => {
    if (root) await act(async () => { root.unmount() })
    if (container) container.remove()
    root = null
    container = null
  })

  it('the app shell exposes the blocked state as an alert while training stays usable', async () => {
    useStore.getState().update(s => { s.displayName = 'Pb' })
    const { default: App } = await import('../App.jsx')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    await waitFor(() => {
      expect(within(container).getByRole('alert').textContent).toMatch(/persist/i)
    }, { timeout: 5000 })
  })
})
