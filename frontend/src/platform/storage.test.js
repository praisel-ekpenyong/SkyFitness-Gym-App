// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { backupDue, loadLocal, createStorage, onStorageSync, persistOnFirstKeep } from './storage.js'
import { LOCAL_KEY } from '../test/fake-storage.js'

// Persisted keys are literals on purpose: renaming either would strand saved data.
const PERSIST_ASKED_KEY = 'sky_persist_asked'

// Each test builds its own storage; `denyWith` makes its localStorage write throw until lifted.
let storage
let writeImpl = null
const use = (sinks) => {
  writeImpl = null
  storage = createStorage({ sinks, localWrite: (key, value) => (writeImpl || ((k, v) => localStorage.setItem(k, v)))(key, value) })
}
const denyWith = (message, name) => { writeImpl = () => { throw new DOMException(message, name) } }
const liftDenial = () => { writeImpl = null }
const save = snapshot => storage.save(snapshot)
const flush = () => storage.flush()
const load = args => storage.load(args)
const registerSink = sink => storage.registerSink(sink)
const isStorageBlocked = () => storage.isStorageBlocked()
const isMirrorFailing = () => storage.isMirrorFailing()

// Which stored copy a cold boot adopts, seen through load(): the running Profile is empty, so whatever wins is returned.
describe('boot picks the newest stored copy', () => {
  const boot = async (local, mirror) => {
    localStorage.clear()
    if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(local))
    use([{ id: 'idb', read: async () => mirror, write: () => {} }])
    return load({ running: {}, hasData: () => false, overlay: x => x })
  }

  it('lets the newer mirror win when it is fresher than localStorage', async () => {
    const mirror = { _ts: 200, workouts: ['w2'] }
    expect(await boot({ _ts: 100, workouts: ['w1'] }, mirror)).toEqual(mirror)
  })

  it('keeps the localStorage copy when it is the fresher one', async () => {
    const local = { _ts: 300, workouts: ['w1'] }
    expect(await boot(local, { _ts: 200, workouts: ['w2'] })).toEqual(local)
  })

  it('adopts nothing when neither storage has anything', async () => {
    expect(await boot(null, null)).toBeNull()
  })

  it('takes the only copy that exists', async () => {
    const local = { _ts: 100, workouts: ['w1'] }
    const mirror = { _ts: 200, workouts: ['w2'] }
    expect(await boot(local, null)).toEqual(local)
    expect(await boot(null, mirror)).toEqual(mirror)
  })

  it('treats an unstamped side as no copy at all — an old pre-timestamp save cannot beat a stamped mirror', async () => {
    const mirror = { _ts: 1, workouts: ['w2'] }
    expect(await boot({ workouts: ['w1'] }, mirror)).toEqual(mirror)
    expect(await boot(null, { workouts: ['w2'] })).toBeNull()
  })

  it('prefers the localStorage copy on a timestamp tie rather than swapping for nothing', async () => {
    const local = { _ts: 100, workouts: ['w1'] }
    expect(await boot(local, { _ts: 100, workouts: ['w2'] })).toEqual(local)
  })
})

const WEEKS = 14 * 24 * 60 * 60 * 1000

describe('backupDue', () => {
  it('is due when there has never been an export', () => {
    expect(backupDue(null, 1_000_000)).toBe(true)
    expect(backupDue(undefined, 1_000_000)).toBe(true)
  })

  it('is due once the last export is older than the threshold', () => {
    expect(backupDue(1_000_000 - WEEKS - 1, 1_000_000)).toBe(true)
  })

  it('is quiet while the last export is still within the threshold', () => {
    expect(backupDue(1_000_000 - WEEKS + 1, 1_000_000)).toBe(false)
    expect(backupDue(1_000_000, 1_000_000)).toBe(false)
  })

  it('disappears after a fresh export — the timestamp moves up, the nag goes away', () => {
    const before = 1_000_000 - WEEKS - 1
    expect(backupDue(before, 1_000_000)).toBe(true)
    const after = 1_000_000
    expect(backupDue(after, 1_000_000)).toBe(false)
  })

  it('survives a lastExport stamp from the future without throwing or flipping out', () => {
    expect(backupDue(2_000_000, 1_000_000)).toBe(false)
  })
})


let writes
let sink

beforeEach(() => {
  localStorage.clear()
  vi.useFakeTimers()
  writes = []
  sink = { id: 'fake', read: async () => null, write: x => writes.push(x) }
  use([sink])
})

afterEach(() => { vi.useRealTimers() })

describe('save / flush', () => {
  it('lands the snapshot in localStorage synchronously, unchanged', () => {
    const snapshot = Object.freeze({ workouts: ['w1'], _ts: 1_234_567_890 })
    save(snapshot)
    expect(JSON.parse(localStorage.getItem(LOCAL_KEY))).toEqual({ workouts: ['w1'], _ts: 1_234_567_890 })
    expect(loadLocal()).toEqual(snapshot)
  })

  it('drains the mirrors once, on the trailing edge, with the newest snapshot', () => {
    save({ name: 1 })
    vi.advanceTimersByTime(300)
    save({ name: 2 })
    expect(writes).toEqual([])
    vi.advanceTimersByTime(800)
    expect(writes).toEqual([{ name: 2 }])
  })

  it('flush() drains immediately and cannot double-drain', () => {
    save({ name: 3 })
    flush()
    flush()
    expect(writes).toHaveLength(1)
    vi.advanceTimersByTime(5_000)
    expect(writes).toHaveLength(1)
  })

  it('flush() with nothing pending is a harmless no-op', () => {
    expect(() => flush()).not.toThrow()
    expect(writes).toEqual([])
  })

  it('registerSink adds a mirror alongside the default IndexedDB sink', () => {
    use()
    const extra = { id: 'extra', read: async () => null, write: x => writes.push(x) }
    registerSink(extra)
    save({ name: 4 })
    flush()
    expect(writes).toEqual([{ name: 4 }])
  })

  it('survives a storage quota exceeded exception and still drains to sinks', () => {
    denyWith('Quota exceeded', 'QuotaExceededError')
    expect(() => save({ name: 5 })).not.toThrow()
    expect(writes).toEqual([])
    vi.advanceTimersByTime(800)
    expect(writes).toEqual([{ name: 5 }])
    liftDenial()
    save({ name: 6 })
    expect(JSON.parse(localStorage.getItem(LOCAL_KEY)).name).toBe(6)
    flush()
    expect(writes).toHaveLength(2)
  })

  it('flush() still drains after a quota-blocked save', () => {
    denyWith('NS_ERROR_DOM_QUOTA_REACHED', 'QuotaExceededError')
    expect(() => save({ name: 7 })).not.toThrow()
    expect(() => flush()).not.toThrow()
    expect(writes).toEqual([{ name: 7 }])
    liftDenial()
  })

  it('a security denial degrades the same way and reports blocked until a write lands', () => {
    denyWith('denied', 'SecurityError')
    expect(save({ name: 8 })).toBe(false)
    expect(isStorageBlocked()).toBe(true)
    liftDenial()
    expect(save({ name: 9 })).toBe(true)
    expect(isStorageBlocked()).toBe(false)
    flush()
  })
})

describe('load (web boot protocol)', () => {
  const bootArgs = (running, hasDataFlag) => ({
    running,
    hasData: () => hasDataFlag,
    overlay: x => ({ ...x, overlaid: true }),
  })

  it('swaps in a strictly fresher mirror, overlaid, without seeding anything', async () => {
    const read = vi.fn(async () => ({ _ts: 200, workouts: ['mirror'] }))
    use([{ id: 'idb', read, write: x => writes.push(x) }])
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 100 }))
    const out = await load(bootArgs({ _ts: 100 }, true))
    expect(out).toEqual({ _ts: 200, workouts: ['mirror'], overlaid: true })
    expect(writes).toEqual([])
  })

  it('swaps in a fresher localStorage copy over stale running state', async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 300, workouts: ['newer'] }))
    const out = await load(bootArgs({ _ts: 100 }, true))
    expect(out).toEqual({ _ts: 300, workouts: ['newer'], overlaid: true })
  })

  it('keeps the running state on a tie and seeds the absent mirror with it, timestamp intact', async () => {
    const read = vi.fn(async () => null)
    const write = vi.fn()
    use([{ id: 'idb', read, write }])
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 100 }))
    const running = { _ts: 100, workouts: ['kept'] }
    const out = await load(bootArgs(running, true))
    expect(out).toBeNull()
    expect(write).toHaveBeenCalledTimes(1)
    expect(write.mock.calls[0][0]).toBe(running)
  })

  it('an older mirror neither swaps nor seeds — the mirror already exists', async () => {
    const read = vi.fn(async () => ({ _ts: 50 }))
    const write = vi.fn()
    use([{ id: 'idb', read, write }])
    const running = { _ts: 100, workouts: ['kept'] }
    const out = await load(bootArgs(running, true))
    expect(out).toBeNull()
    expect(write).not.toHaveBeenCalled()
  })

  it('a fresh install swaps nothing and seeds nothing', async () => {
    const read = vi.fn(async () => null)
    const write = vi.fn()
    use([{ id: 'idb', read, write }])
    const out = await load(bootArgs({ _ts: undefined }, false))
    expect(out).toBeNull()
    expect(write).not.toHaveBeenCalled()
  })

  it('an empty running profile adopts any stored copy that has data', async () => {
    const read = vi.fn(async () => ({ _ts: 5, workouts: ['recovered'] }))
    use([{ id: 'idb', read, write: x => writes.push(x) }])
    const out = await load(bootArgs({ _ts: undefined }, false))
    expect(out).toEqual({ _ts: 5, workouts: ['recovered'], overlaid: true })
  })
})

describe('onStorageSync', () => {
  it('subscribes to window storage events and invokes callback for valid updates', () => {
    const callback = vi.fn()
    const unsubscribe = onStorageSync(callback)

    window.dispatchEvent(new StorageEvent('storage', { key: 'other_key', newValue: JSON.stringify({ a: 1 }) }))
    expect(callback).not.toHaveBeenCalled()

    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify({ _ts: 200, workouts: [] }) }))
    expect(callback).toHaveBeenCalledWith({ _ts: 200, workouts: [] })

    unsubscribe()
    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify({ _ts: 300 }) }))
    expect(callback).toHaveBeenCalledTimes(1)
  })
})


describe('mirror write failures', () => {

  it('a rejected mirror write is reported, a later success clears it, and localStorage state is untouched', async () => {
    let fail = true
    use([{ id: 'idb', read: async () => null, write: async () => { if (fail) throw new Error('boom') } }])
    save({ name: 1 }); flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(isMirrorFailing()).toBe(true)
    expect(isStorageBlocked()).toBe(false)
    fail = false
    save({ name: 2 }); flush()
    await vi.advanceTimersByTimeAsync(0)
    expect(isMirrorFailing()).toBe(false)
  })

  it('a synchronously throwing mirror is reported too', () => {
    use([{ id: 'idb', read: async () => null, write: () => { throw new Error('boom') } }])
    save({ name: 3 }); flush()
    expect(isMirrorFailing()).toBe(true)
    use([])
    save({ name: 4 }); flush()
  })
})

describe('persistOnFirstKeep', () => {
  beforeEach(() => { vi.useRealTimers(); localStorage.clear() })

  function fakeStore(S) {
    let listeners = []
    let state = { S }
    return {
      subscribe: fn => { listeners.push(fn); return () => { listeners = listeners.filter(l => l !== fn) } },
      change: next => { const prev = state; state = { S: next }; listeners.forEach(l => l(state, prev)) },
      listeners: () => listeners.length,
    }
  }
  const manager = (persisted = false) => ({ persist: vi.fn(async () => true), persisted: vi.fn(async () => persisted) })
  const settle = () => new Promise(r => setTimeout(r, 0))

  it('does not ask when hasKeptMore returns false', async () => {
    const m = manager()
    const store = fakeStore({ workouts: [{ id: 'w1' }], bodyweight: [] })
    const hasKeptMore = vi.fn(() => false)
    persistOnFirstKeep(store.subscribe, m, hasKeptMore)
    store.change({ workouts: [{ id: 'w1' }], bodyweight: [], restSec: 120 })
    await settle()
    expect(hasKeptMore).toHaveBeenCalledWith({ S: { workouts: [{ id: 'w1' }], bodyweight: [] } }, { S: { workouts: [{ id: 'w1' }], bodyweight: [], restSec: 120 } })
    expect(m.persist).not.toHaveBeenCalled()
  })

  it('asks when hasKeptMore returns true, then unsubscribes and never asks again on this device', async () => {
    const m = manager()
    const store = fakeStore({ workouts: [] })
    let kept = false
    const hasKeptMore = vi.fn(() => kept)
    persistOnFirstKeep(store.subscribe, m, hasKeptMore)
    kept = true
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    expect(m.persist).toHaveBeenCalledTimes(1)
    expect(localStorage.getItem(PERSIST_ASKED_KEY)).toBeTruthy()
    expect(store.listeners()).toBe(0)

    const reload = fakeStore({ workouts: [{ id: 'w1' }] })
    persistOnFirstKeep(reload.subscribe, m, () => true)
    reload.change({ workouts: [{ id: 'w1' }, { id: 'w2' }] })
    await settle()
    expect(m.persist).toHaveBeenCalledTimes(1)
  })

  it('does not ask when storage is already persistent', async () => {
    const m = manager(true)
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, m, () => true)
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    expect(m.persist).not.toHaveBeenCalled()
  })

  it('does nothing without the manager API or without predicate', async () => {
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, undefined, () => true)
    persistOnFirstKeep(store.subscribe, manager(), undefined)
    expect(() => store.change({ workouts: [{ id: 'w1' }] })).not.toThrow()
    await settle()
  })
})

describe('mirror failure edge cases', () => {
  beforeEach(() => { vi.useRealTimers(); use() })

  it('a failed boot seed is recorded, not an unhandled rejection', async () => {
    localStorage.clear()
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    use([{ id: 'idb', read: async () => null, write: async () => { throw new Error('seed') } }])
    await load({ running: { _ts: 5, workouts: ['w'] }, hasData: () => true, overlay: x => x })
    await new Promise(r => setTimeout(r, 10))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(isMirrorFailing()).toBe(true)
    use()
  })

  it('the default IndexedDB mirror counts as failed when IndexedDB is unavailable', async () => {
    vi.stubGlobal('indexedDB', undefined)
    delete globalThis.indexedDB
    use()
    save({ n: 1 }); flush()
    await vi.waitFor(() => expect(isMirrorFailing()).toBe(true), { timeout: 200 })
  })
})
