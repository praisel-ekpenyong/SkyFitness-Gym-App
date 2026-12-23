// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, createStore, appStorage } from './useStore.ts'
import { fakeStorage, LOCAL_KEY } from '../test/fake-storage.js'
import { useUI } from './useUI.ts'
import { DEF, SCHEMA_VERSION } from '../lib/profile/index.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))

function newerProfile(ts) {
  return {
    _ts: ts,
    schemaVersion: SCHEMA_VERSION + 1,
    unit: 'kg',
    routines: [],
    workouts: [{ id: 'w-newer', date: '2026-01-01', start: 1, end: 2, name: 'Push', entries: [] }],
  }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.setState({ newerProfile: false })
  useStore.getState().replaceState(cloneDef())
  useStore.setState({ ready: false })
  useUI.setState({ toastMsg: '' })
  appStorage.flush()
})

afterEach(() => {
  useStore.setState({ newerProfile: false })
  appStorage.flush()
})

describe('boot', () => {
  it('does not admit a newer Profile from localStorage, and leaves it on disk as it was', async () => {
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    const onDisk = JSON.stringify(newerProfile(Date.now() + 60_000))
    localStorage.setItem(LOCAL_KEY, onDisk)

    await store.getState().boot()
    storage.flush()

    expect(store.getState().newerProfile).toBe(true)
    expect(store.getState().ready).toBe(true)
    expect(store.getState().S.workouts).toEqual([])
    expect(localStorage.getItem(LOCAL_KEY)).toBe(onDisk)
    expect(writes).toEqual([])
  })

  it('does not admit a newer Profile from the mirror', async () => {
    const { storage, writes } = fakeStorage({ read: async () => newerProfile(Date.now() + 60_000) })
    const store = createStore(storage)
    const local = localStorage.getItem(LOCAL_KEY)

    await store.getState().boot()
    storage.flush()

    expect(store.getState().newerProfile).toBe(true)
    expect(store.getState().S.workouts).toEqual([])
    expect(localStorage.getItem(LOCAL_KEY)).toBe(local)
    expect(writes).toEqual([])
  })
})

describe('another tab', () => {
  it('does not admit a newer Profile, and this tab stops writing over it', () => {
    useStore.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Mine' })
    const before = useStore.getState().S
    const theirs = JSON.stringify(newerProfile(before._ts + 1))
    localStorage.setItem(LOCAL_KEY, theirs)

    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: theirs }))

    expect(useStore.getState().newerProfile).toBe(true)
    expect(useStore.getState().S).toBe(before)
    useStore.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Later' })
    expect(localStorage.getItem(LOCAL_KEY)).toBe(theirs)
  })

  it('refuses a newer Profile even when its timestamp is older', () => {
    useStore.setState({ S: { ...cloneDef(), _ts: 10 } })
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(newerProfile(1)) }))
    expect(useStore.getState().newerProfile).toBe(true)
  })

  it('ignores another tab copy stamped the same or earlier than this tab', () => {
    useStore.setState({ S: { ...cloneDef(), _ts: 10, displayName: 'Mine' } })
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify({ ...cloneDef(), _ts: 10, displayName: 'Theirs' }) }))
    expect(useStore.getState().S.displayName).toBe('Mine')
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify({ ...cloneDef(), _ts: 9, displayName: 'Theirs' }) }))
    expect(useStore.getState().S.displayName).toBe('Mine')
  })

  it('still admits a current Profile', () => {
    useStore.setState({ S: { ...cloneDef(), _ts: 1 } })
    const theirs = { ...cloneDef(), _ts: 2, displayName: 'Theirs' }
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(theirs) }))
    expect(useStore.getState().newerProfile).toBe(false)
    expect(useStore.getState().S.displayName).toBe('Theirs')
  })
})

describe('Restore', () => {
  it('refuses a newer backup with a clear message and changes nothing', async () => {
    const { restoreFromBackup } = await import('./restore.ts')
    useStore.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Mine' })
    const before = useStore.getState().S
    const onDisk = localStorage.getItem(LOCAL_KEY)

    expect(() => restoreFromBackup(newerProfile(1))).toThrow(/newer version of Sky/)

    expect(useStore.getState().S).toBe(before)
    expect(localStorage.getItem(LOCAL_KEY)).toBe(onDisk)
    expect(useStore.getState().newerProfile).toBe(false)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('upgrades a version-0 backup from 0 and stamps it', async () => {
    const { restoreFromBackup } = await import('./restore.ts')
    restoreFromBackup({
      routines: [],
      workouts: [{ id: 'w', date: '2026-01-01', start: 1, entries: [{ id: 'e', sets: [{ warmup: true, weight: 20 }] }] }],
    })
    const S = useStore.getState().S
    expect(S.schemaVersion).toBe(SCHEMA_VERSION)
    expect(S.workouts[0].entries[0].sets[0]).toEqual({ weight: 20, phase: 'warmup' })
  })
})

describe('the notice', () => {
  let root
  let container

  afterEach(async () => {
    if (root) await act(async () => { root.unmount() })
    if (container) container.remove()
    root = null
    container = null
  })

  it('replaces the app with a reload notice', async () => {
    useStore.setState({ newerProfile: true })
    const { default: App } = await import('../App.jsx')
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(container.textContent).toMatch(/newer version of Sky/)
    expect(container.textContent).toMatch(/Reload Sky/)
    expect(container.querySelector('#tabbar')).toBeNull()
  })
})

describe('store creation', () => {
  it('refuses a newer Profile already in localStorage when the store is created', async () => {
    const onDisk = JSON.stringify(newerProfile(5))
    localStorage.setItem(LOCAL_KEY, onDisk)
    vi.resetModules()
    const fresh = (await import('./useStore.ts')).useStore

    expect(fresh.getState().newerProfile).toBe(true)
    expect(fresh.getState().S.workouts).toEqual([])
    await fresh.getState().boot()
    expect(fresh.getState().ready).toBe(true)
    fresh.getState().actProfile({ type: 'switchUnit', unit: 'lb' })
    expect(localStorage.getItem(LOCAL_KEY)).toBe(onDisk)
  })
})
