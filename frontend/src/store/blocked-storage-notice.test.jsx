// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { freshProfile } from '../lib/profile/index.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))
vi.mock('../platform/storage.ts', async orig => {
  const actual = await orig()
  const denied = () => { throw new DOMException('denied', 'SecurityError') }
  return { ...actual, createStorage: () => actual.createStorage({ sinks: [], localWrite: denied }) }
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.setState({ S: freshProfile(), ready: false, storageHealth: 'ok', newerProfile: false })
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
    seedProfile(s => { s.displayName = 'Pb' })
    const { default: App } = await import('../App.tsx')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    await waitFor(() => {
      expect(within(container).getByRole('alert').textContent).toMatch(/may not be able to save/i)
    }, { timeout: 5000 })
  })

  it.each(/** @type {[import('../platform/storage.ts').StorageHealth, boolean, boolean][]} */ ([
    ['ok', false, false],
    ['degraded', false, true],
    ['at-risk', true, false],
  ]))('with storage %s, banner is %s and the Settings line is %s', async (storageHealth, banner, line) => {
    const { default: App } = await import('../App.tsx')
    location.hash = '#/settings'
    useStore.setState({ S: { ...freshProfile(), _ts: 1, lastExport: Date.now() }, storageHealth, boot: async () => {}, ready: true })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    const view = within(container)
    await view.findByRole('heading', { name: 'Settings' }, { timeout: 5000 })
    expect(!!view.queryByRole('alert')).toBe(banner)
    expect(!!view.queryByRole('button', { name: /A saved copy is failing/ })).toBe(line)
  })
})
