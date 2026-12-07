// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.js'
import { fakeStorage } from '../test/fake-storage.js'
import { freshProfile, toStoredProfile } from '../lib/profile/index.js'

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

  it('leaves a sink alone when it already held a copy that lost the boot pick', async () => {
    const { storage, writes } = fakeStorage({ read: async () => toStoredProfile(withWorkout(500)) })
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(writes).toEqual([])
  })
})
