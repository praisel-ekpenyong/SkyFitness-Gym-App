// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.js'
import { freshProfile } from '../lib/profile/index.js'
import {
  __setSinksForTests,
  __setLocalWriteForTests,
  __resetStorageBlockedForTests,
  __resetMirrorFailuresForTests,
  flush,
} from '../platform/storage.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

function resetState(sinks) {
  flush()
  localStorage.clear()
  __setSinksForTests(sinks)
  __setLocalWriteForTests()
  __resetStorageBlockedForTests()
  __resetMirrorFailuresForTests()
  useStore.setState({ S: freshProfile(), ready: false, storageBlocked: false, newerProfile: false })
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  resetState([{ id: 'fake', read: async () => null, write: () => {} }])
})

afterEach(() => {
  vi.restoreAllMocks()
  resetState()
})

function blockWrites(name) {
  __setLocalWriteForTests(() => { throw new DOMException('denied', name) })
}

describe('blocked storage stays usable in memory', () => {
  it('a SecurityError denial keeps update() working in memory with a visible blocked flag', () => {
    blockWrites('SecurityError')
    expect(() => useStore.getState().update(s => { s.displayName = 'Pb' })).not.toThrow()
    expect(useStore.getState().S.displayName).toBe('Pb')
    expect(useStore.getState().storageBlocked).toBe(true)
  })

  it('a quota denial keeps log actions working in memory across successive updates', () => {
    blockWrites('QuotaExceededError')
    expect(() => useStore.getState().update(s => { s.displayName = 'A' })).not.toThrow()
    expect(() => useStore.getState().update(s => { s.routines = [{ id: 'r1' }] })).not.toThrow()
    expect(useStore.getState().S.displayName).toBe('A')
    expect(useStore.getState().S.routines).toHaveLength(1)
    expect(useStore.getState().storageBlocked).toBe(true)
  })

  it('a real log action (begin/discard Active workout) works in memory while blocked', () => {
    blockWrites('SecurityError')
    expect(useStore.getState().act({ type: 'begin', routineId: null, bw: null }).ok).toBe(true)
    expect(useStore.getState().S.active?.id).toBeTruthy()
    expect(useStore.getState().storageBlocked).toBe(true)
    expect(useStore.getState().act({ type: 'discard' }).ok).toBe(true)
    expect(useStore.getState().S.active).toBeNull()
    expect(useStore.getState().storageBlocked).toBe(true)
  })

  it('a successful write after a denial clears the blocked flag', () => {
    blockWrites('SecurityError')
    useStore.getState().update(s => { s.displayName = 'Blocked' })
    expect(useStore.getState().storageBlocked).toBe(true)
    __setLocalWriteForTests()
    useStore.getState().update(s => { s.displayName = 'Back' })
    expect(useStore.getState().S.displayName).toBe('Back')
    expect(useStore.getState().storageBlocked).toBe(false)
  })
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
    blockWrites('SecurityError')
    useStore.getState().update(s => { s.displayName = 'Pb' })
    const { default: App } = await import('../App.jsx')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    await waitFor(() => {
      expect(document.querySelector('#tabbar')).toBeTruthy()
      expect(within(container).getByRole('alert').textContent).toMatch(/persist/i)
    }, { timeout: 5000 })
  })
})
