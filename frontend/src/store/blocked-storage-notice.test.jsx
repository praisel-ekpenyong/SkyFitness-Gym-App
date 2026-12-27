// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { saveJsonFile } from '../platform/json-file.ts'
import { useStore } from './useStore.ts'
import { useUI } from './useUI.ts'
import { seedProfile } from '../test/seed-profile.js'
import { freshProfile } from '../lib/profile/index.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))
vi.mock('../platform/json-file.ts', async orig => ({ ...(await orig()), saveJsonFile: vi.fn(async () => 'downloaded') }))
vi.mock('../platform/storage.ts', async orig => {
  const actual = await orig()
  const denied = () => { throw new DOMException('denied', 'SecurityError') }
  return { ...actual, createStorage: () => actual.createStorage({ sinks: [], localWrite: denied }) }
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.setState({ S: freshProfile(), ready: false, storageHealth: 'ok', newerProfile: false })
  useUI.setState({ sheets: [], toastMsg: '' })
  vi.mocked(saveJsonFile).mockClear()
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
      expect(within(container).getByRole('alert').textContent).toContain('Sky can’t save on this phone')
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

  const open = async (hash, S = {}) => {
    const { default: App } = await import('../App.tsx')
    location.hash = hash
    useStore.setState({ S: { ...freshProfile(), _ts: 1, lastExport: 1, ...S }, storageHealth: 'at-risk', boot: async () => {}, ready: true })
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    return within(container)
  }

  it('the warning saves a backup of the log it is about', async () => {
    const view = await open('#/plan', { bodyweight: [{ date: '2026-11-01', weight: 80 }] })
    const warning = within(await view.findByRole('alert', {}, { timeout: 5000 }))
    await act(async () => { warning.getByRole('button', { name: 'Back up now' }).click() })
    expect(JSON.parse(vi.mocked(saveJsonFile).mock.calls[0][1]).bodyweight).toEqual([{ d: '2026-11-01', w: 80 }])
    expect(useUI.getState().toastMsg).toBe('Backup saved')
    expect(view.getByRole('alert'), 'the phone still cannot save').toBeTruthy()
  })

  it('while logging, a small warning opens the details and the backup keeps the running workout', async () => {
    const active = { id: 'w1', name: 'Push Day', start: Date.now(), entries: [], cur: 0 }
    const view = await open('#/workout', { active })
    const warning = within(await view.findByRole('alert', {}, { timeout: 5000 }))
    expect(view.getAllByRole('alert')).toHaveLength(1)
    expect(warning.queryByRole('button', { name: 'Back up now' })).toBeNull()
    await act(async () => { warning.getByRole('button', { name: 'Sky can’t save on this phone' }).click() })
    const dialog = within(within(document.body).getByRole('alertdialog', { name: 'Sky can’t save on this phone' }))
    expect(dialog.getByText('What you log now may be lost when you close Sky.')).toBeTruthy()
    await act(async () => { dialog.getByRole('button', { name: 'Back up now' }).click() })
    expect(JSON.parse(vi.mocked(saveJsonFile).mock.calls[0][1]).active.name).toBe('Push Day')
  })
})
