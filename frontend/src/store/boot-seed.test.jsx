// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.ts'
import { syncReminder } from '../platform/mobile.ts'
import { fakeStorage, LOCAL_KEY } from '../test/fake-storage.js'
import { fakeIndexedDB } from '../test/fake-indexeddb.js'
import { freshProfile, toStoredProfile } from '../lib/profile/index.ts'
import { localTZ } from '../lib/dates.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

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
    expect(store.getState().storageHealth).toBe('ok')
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

  it('seeds a sink once a read of it succeeds, and boots without waiting for that', async () => {
    let reads = 0
    const { storage, writes } = fakeStorage({ read: async () => { if (++reads <= 3) throw new Error('unreadable'); return null } })
    const store = createStore(storage)
    store.setState({ S: withWorkout(1_000) })

    await store.getState().boot()
    storage.flush()

    expect(store.getState().ready).toBe(true)
    await vi.waitFor(() => expect(writes).toHaveLength(1))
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

describe('boot when the only copy of the log has no timestamp', () => {
  const unstamped = () => toStoredProfile(withWorkout(undefined))
  const ids = profile => profile.workouts.map(workout => workout.id)

  it('shows its Workout and keeps it through the next save', async () => {
    const { storage, writes } = fakeStorage({ read: async () => unstamped() })
    const store = createStore(storage)

    await store.getState().boot()
    expect(ids(store.getState().S)).toEqual(['w1'])
    store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Sam' })
    storage.flush()

    expect(ids(writes.at(-1))).toEqual(['w1'])
  })

  it('leaves both copies holding the Workout and a timestamp', async () => {
    const { storage, writes } = fakeStorage({ read: async () => unstamped() })
    const store = createStore(storage)

    await store.getState().boot()
    storage.flush()

    const local = JSON.parse(localStorage.getItem(LOCAL_KEY))
    for (const copy of [local, writes.at(-1)]) {
      expect(ids(copy)).toEqual(['w1'])
      expect(copy._ts).toBeGreaterThan(0)
    }
  })
})

describe('boot when the only saved copy cannot be read', () => {
  const unreadable = () => fakeStorage({ read: async () => { throw new Error('unreadable') } })
  const rename = store => store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Sam' })

  it('writes nothing over it, at boot or afterwards', async () => {
    const { storage, writes } = unreadable()
    const store = createStore(storage)

    await store.getState().boot()
    rename(store)
    storage.flush()

    expect(store.getState()).toMatchObject({ ready: true, unreadableLog: true })
    expect(writes).toEqual([])
    expect(localStorage.getItem(LOCAL_KEY)).toBeNull()
  })

  it('leaves saved text it cannot parse where it is', async () => {
    localStorage.setItem(LOCAL_KEY, '{"workouts":[{"id":"w1"')
    const { storage, writes } = fakeStorage()
    const store = createStore(storage)
    await store.getState().boot()
    expect(store.getState().unreadableLog).toBe(true)
    expect(writes).toEqual([])
    expect(localStorage.getItem(LOCAL_KEY)).toBe('{"workouts":[{"id":"w1"')
  })

  it('saves again once the lifter starts with an empty log', async () => {
    const { storage, writes } = unreadable()
    const store = createStore(storage)
    await store.getState().boot()

    store.getState().startEmpty()
    rename(store)
    storage.flush()

    expect(store.getState().unreadableLog).toBe(false)
    expect(writes).toHaveLength(1)
    expect(writes[0].displayName).toBe('Sam')
  })

  it('opens as usual when another copy holds the log', async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(toStoredProfile(withWorkout(1_000))))
    const { storage } = unreadable()
    const store = createStore(storage)
    await store.getState().boot()
    expect(store.getState().unreadableLog).toBe(false)
    expect(store.getState().S.workouts.map(w => w.id)).toEqual(['w1'])
  })

  it('opens as usual on a new device, where there is no copy to read', async () => {
    const { storage } = fakeStorage()
    const store = createStore(storage)
    await store.getState().boot()
    expect(store.getState()).toMatchObject({ ready: true, unreadableLog: false })
  })
})

describe('a save from another tab while this one boots', () => {
  const second = { id: 'w2', date: '2026-11-02', start: 3, end: 4, name: 'Pull', entries: [{ id: 'e1', sets: [{ weight: 60, r: 5 }] }] }
  const other = { ...withWorkout(300), workouts: [...withWorkout(300).workouts, second] }
  const ids = profile => profile.workouts.map(workout => workout.id)

  it.each([
    ['the storage event arrives', true],
    ['only localStorage has changed so far', false],
  ])('survives when %s', async (_, announced) => {
    const mine = JSON.stringify(toStoredProfile(withWorkout(100)))
    const theirs = JSON.stringify(toStoredProfile(other))
    localStorage.setItem(LOCAL_KEY, mine)
    let answer
    const { storage } = fakeStorage({ read: () => new Promise(resolve => { answer = () => resolve(JSON.parse(mine)) }) })
    const store = createStore(storage)

    const booting = store.getState().boot()
    localStorage.setItem(LOCAL_KEY, theirs)
    if (announced) window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: theirs }))
    answer()
    await booting

    expect(ids(store.getState().S)).toEqual(['w1', 'w2'])
    expect(ids(JSON.parse(localStorage.getItem(LOCAL_KEY)))).toEqual(['w1', 'w2'])
  })
})

describe('boot when the database holding the log will not open', () => {
  afterEach(() => { vi.unstubAllGlobals() })

  const stored = () => toStoredProfile(withWorkout(1_000))

  async function bootOver(options, saved) {
    const { records } = fakeIndexedDB(options)
    if (saved) records.set('state', saved)
    vi.resetModules()
    const { createStorage } = await import('../platform/storage.ts')
    const { createStore } = await import('./useStore.ts')
    const storage = createStorage()
    const store = createStore(storage)
    await store.getState().boot()
    storage.flush()
    await new Promise(resolve => setTimeout(resolve, 20))
    return { store, records }
  }

  it('keeps the log when one failed open is followed by one that works', async () => {
    const { store, records } = await bootOver({ openFailures: 1 }, stored())

    expect(store.getState().unreadableLog).toBe(false)
    expect(store.getState().S.workouts.map(w => w.id)).toEqual(['w1'])
    expect(records.get('state').workouts.map(w => w.id)).toEqual(['w1'])
  })

  it('writes nothing to either copy when the open keeps failing and localStorage is empty', async () => {
    const { store, records } = await bootOver({ openFailures: 3 }, stored())

    expect(store.getState()).toMatchObject({ ready: true, unreadableLog: true })
    expect(records.get('state')).toEqual(stored())
    expect(localStorage.getItem(LOCAL_KEY)).toBeNull()
  })

  it('opens as usual when the open keeps failing and localStorage holds the log', async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(stored()))
    const { store } = await bootOver({ openFailures: Infinity })

    expect(store.getState().unreadableLog).toBe(false)
    expect(store.getState().S.workouts.map(w => w.id)).toEqual(['w1'])
  })

  it('opens and warns when the browser forbids all storage', async () => {
    const forbidden = () => { throw new DOMException('The operation is insecure', 'SecurityError') }
    vi.stubGlobal('localStorage', { getItem: forbidden, setItem: forbidden, removeItem: forbidden })
    const { store } = await bootOver({ openFailures: Infinity, openErrorName: 'UnknownError' })

    expect(store.getState()).toMatchObject({ ready: true, unreadableLog: false, storageHealth: 'at-risk' })
  })
})
