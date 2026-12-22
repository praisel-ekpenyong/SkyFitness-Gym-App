// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.js'
import { syncReminder } from '../platform/mobile.js'
import { fakeStorage } from '../test/fake-storage.js'
import { freshProfile, toStoredProfile } from '../lib/profile/index.ts'
import { localTZ } from '../lib/dates.ts'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const withWorkout = ts => ({
  ...freshProfile(),
  _ts: ts,
  workouts: [{
    id: 'w1', date: '2026-11-01', start: 1, end: 2, name: 'Push',
    entries: [{ id: 'e1', sets: [{ weight: 50, r: 8 }] }],
  }],
})

beforeEach(() => {
  localStorage.clear()
})

describe('boot seeds the sinks that held no copy', () => {
  it('starts not ready, unblocked, and synced', () => {
    const { storage } = fakeStorage()
    const store = createStore(storage)
    expect(store.getState().ready).toBe(false)
    expect(store.getState().storageBlocked).toBe(false)
    expect(store.getState().newerProfile).toBe(false)
  })

  it('does not sync reminders on the web build', async () => {
    syncReminder.mockClear()
    const { storage } = fakeStorage()
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })
    await store.getState().boot()
    expect(syncReminder).not.toHaveBeenCalled()
  })

  it("writes the admitted Profile in its stored form through the sink's write", async () => {
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(writes).toHaveLength(1)
    expect(writes[0]._ts).toBe(1_000)
    expect(writes[0].workouts[0]).toMatchObject({ d: '2026-11-01' })
    expect(writes[0].workouts[0].date).toBeUndefined()
    expect(writes[0].workouts[0].entries[0].sets[0]).toMatchObject({ w: 50, r: 8 })
  })

  it('seeds a sink whose read threw, and still boots', async () => {
    const { storage, writes } = fakeStorage({ read: async () => { throw new Error('unreadable') } })
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(store.getState().ready).toBe(true)
    expect(writes[0].workouts[0]).toMatchObject({ d: '2026-11-01' })
  })

  it('stamps a seeded legacy Profile that carried no timestamp', async () => {
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    store.setState({ S: withWorkout(undefined) })

    await store.getState().boot()
    storage.flush()

    expect(writes[0]._ts).toBeGreaterThan(0)
    expect(writes[0].workouts[0]).toMatchObject({ d: '2026-11-01' })
  })

  it('adopts a newer mirror copy at boot and writes the admitted Profile back stamped', async () => {
    const { storage, writes } = fakeStorage({ read: async () => toStoredProfile(withWorkout(2_000)) })
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(store.getState().ready).toBe(true)
    expect(store.getState().S.workouts[0].id).toBe('w1')
    expect(writes).toHaveLength(1)
    expect(writes[0]._ts).toBeGreaterThan(2_000)
    expect(store.getState().S._ts).toBe(writes[0]._ts)
  })

  it('stamps the reminder timezone to this device when reminders are on', async () => {
    const { storage, writes } = fakeStorage({ read: async () => toStoredProfile(withWorkout(500)) })
    const store = createStore(storage)
    store.setState({ S: { ...withWorkout(1_000), reminder: { on: true, time: '07:00', tz: 'Mars/Olympic' } } })

    await store.getState().boot()
    storage.flush()

    expect(store.getState().S.reminder.tz).toBe(localTZ())
    expect(writes).toHaveLength(1)
    expect(writes[0].reminder.tz).toBe(localTZ())
  })

  it('leaves the reminder timezone and the Profile alone when reminders are off or the timezone already matches', async () => {
    const { storage, writes } = fakeStorage({ read: async () => toStoredProfile(withWorkout(500)) })
    const store = createStore(storage)
    const off = { ...withWorkout(1_000), reminder: { on: false, time: '07:00', tz: 'Mars/Olympic' } }
    store.setState({ S: off })

    await store.getState().boot()
    storage.flush()

    expect(store.getState().S).toBe(off)
    expect(store.getState().S.reminder.tz).toBe('Mars/Olympic')
    expect(writes).toEqual([])

    const on = { ...withWorkout(1_000), reminder: { on: true, time: '07:00', tz: localTZ() } }
    store.setState({ S: on })
    await store.getState().boot()
    storage.flush()
    expect(store.getState().S).toBe(on)
    expect(writes).toEqual([])
  })

  it('leaves a sink alone when it already held a copy that lost the boot pick', async () => {
    const { storage, writes } = fakeStorage({ read: async () => toStoredProfile(withWorkout(500)) })
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(writes).toEqual([])
  })
})
