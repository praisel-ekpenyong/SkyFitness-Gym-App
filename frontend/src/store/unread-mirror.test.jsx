// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeIndexedDB } from '../test/fake-indexeddb.js'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { freshProfile, prepareBackup, toStoredProfile } from '../lib/profile/index.ts'

const BOOT_READS = 3
const NEWER = 'Loaded your newer log. Check your last change.'

const workout = i => ({
  id: 'w' + i, routineId: null, bw: null, date: '2026-11-0' + i, start: 1, end: 2, name: 'Push',
  entries: [{ id: 'e' + i, sets: [{ weight: 50, r: 8 }] }],
})
const profile = (count, ts) => toStoredProfile({
  ...freshProfile(), _ts: ts, workouts: Array.from({ length: count }, (_, i) => workout(i + 1)),
})

async function boot({ openFailures = BOOT_READS, mirror = profile(3, 5000), local = profile(1, 1000) } = {}) {
  const idb = fakeIndexedDB({ openFailures })
  if (mirror) idb.records.set('state', mirror)
  if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(local))
  const { createStore } = await import('./useStore.ts')
  const { createStorage } = await import('../platform/storage.ts')
  const { useUI } = await import('./useUI.ts')
  const storage = createStorage()
  const store = createStore(storage)
  const booting = store.getState().boot()
  await vi.advanceTimersByTimeAsync(700)
  await booting
  const drain = async () => {
    storage.flush()
    await vi.advanceTimersByTimeAsync(10)
  }
  const change = () => store.getState().actProfile({ type: 'setField', field: 'restSec', value: 75 })
  return {
    idb, store, drain, change,
    mirrored: () => idb.records.get('state'),
    shown: () => store.getState().S.workouts.length,
    message: () => useUI.getState().toastMsg,
  }
}

const settle = async drain => {
  await drain()
  await drain()
}

beforeEach(() => {
  vi.useFakeTimers()
  vi.resetModules()
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a mirror that could not be read at startup', () => {
  it('keeps its newer log, which Sky then shows without a message', async () => {
    const sky = await boot()
    expect(sky.shown()).toBe(1)

    await settle(sky.drain)

    expect(sky.mirrored().workouts).toHaveLength(3)
    expect(sky.shown()).toBe(3)
    expect(JSON.parse(localStorage.getItem(LOCAL_KEY)).workouts).toHaveLength(3)
    expect(sky.message()).toBe('')
    expect(sky.store.getState().storageHealth).toBe('ok')
  })

  it('is not written to by boot or by later saves while it stays unreadable', async () => {
    const sky = await boot({ openFailures: Infinity })

    await sky.drain()
    sky.change()
    await sky.drain()

    expect(sky.mirrored()).toEqual(profile(3, 5000))
    expect(sky.shown()).toBe(1)
    expect(sky.store.getState().storageHealth).toBe('degraded')
  })

  it('counts as a failing copy before any save reaches it', async () => {
    const sky = await boot({ openFailures: Infinity })

    expect(sky.store.getState().storageHealth).toBe('degraded')
  })

  it('is written to again once it reads as older', async () => {
    const sky = await boot({ mirror: profile(3, 500) })

    await sky.drain()

    expect(sky.mirrored()._ts).toBe(1000)
    expect(sky.mirrored().workouts).toHaveLength(1)
    expect(sky.store.getState().storageHealth).toBe('ok')
  })

  it('is written to once it reads as the same age', async () => {
    const sky = await boot({ mirror: profile(3, 1000) })

    await sky.drain()

    expect(sky.mirrored().workouts).toHaveLength(1)
  })

  it('replaces a change made since opening, and says so', async () => {
    const sky = await boot({ openFailures: BOOT_READS + 1 })
    await sky.drain()
    sky.change()

    await settle(sky.drain)

    expect(sky.shown()).toBe(3)
    expect(sky.mirrored().workouts).toHaveLength(3)
    expect(sky.store.getState().S.restSec).not.toBe(75)
    expect(sky.message()).toBe(NEWER)
  })

  it('takes a reset made while it was unread', async () => {
    const sky = await boot({ openFailures: BOOT_READS + 1 })
    await sky.drain()
    sky.store.getState().replaceState(freshProfile())

    await settle(sky.drain)

    expect(sky.shown()).toBe(0)
    expect(sky.mirrored().workouts).toHaveLength(0)
    expect(sky.message()).toBe('')
  })

  it('takes a restore made while a read of it was still running', async () => {
    const sky = await boot()
    sky.store.getState().act({ type: 'discard' })
    const reading = sky.drain()
    sky.store.getState().replaceState(prepareBackup(profile(2, 0), Date.now()).profile)
    await reading

    await settle(sky.drain)

    expect(sky.shown()).toBe(2)
    expect(sky.mirrored().workouts).toHaveLength(2)
  })

  it('takes a fresh log the lifter chose to start when no copy could be read', async () => {
    const sky = await boot({ local: null })
    expect(sky.store.getState().unreadableLog).toBe(true)

    sky.store.getState().startEmpty()
    sky.change()
    await settle(sky.drain)

    expect(sky.mirrored().workouts).toHaveLength(0)
  })

  it('keeps a change made on top of a copy that another tab sent', async () => {
    const sky = await boot({ openFailures: BOOT_READS + 1 })
    await sky.drain()
    const fromOtherTab = profile(3, 5000)
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(fromOtherTab) }))
    sky.change()

    await settle(sky.drain)

    expect(sky.mirrored().restSec).toBe(75)
    expect(sky.message()).toBe('')
  })

  it('is left alone when it turns out to come from a newer Sky', async () => {
    const newer = { ...profile(3, 500), schemaVersion: 999 }
    const sky = await boot({ mirror: newer })

    await settle(sky.drain)

    expect(sky.mirrored()).toEqual(newer)
    expect(sky.store.getState().newerProfile).toBe(true)
  })

  it('is still seeded at boot when it holds no copy', async () => {
    const sky = await boot({ openFailures: 0, mirror: null })

    await sky.drain()

    expect(sky.mirrored().workouts).toHaveLength(1)
  })
})
