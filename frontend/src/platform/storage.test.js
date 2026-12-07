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

// A sink as the protocol declares it: a read half and a write half, plus the rank that breaks a
// timestamp tie. Rank 0 is the evictable default; callers pass a higher rank with a reason.
const sinkOf = (id, rank, read, write = () => {}) => ({ id, rank, read, write })

// Which stored copy a cold boot adopts, seen through load(): the running Profile is empty, so a
// non-null state means some stored copy won.
describe('boot picks the newest stored copy by _ts, then rank', () => {
  const boot = async (local, sinks = []) => {
    localStorage.clear()
    if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(local))
    use(sinks)
    return load({ running: {}, overlay: x => x })
  }

  it('reads localStorage and every sink, and adopts the newest timestamp', async () => {
    const out = await boot(
      { _ts: 100, workouts: ['local'] },
      [sinkOf('idb', 0, async () => ({ _ts: 300, workouts: ['idb'] })), sinkOf('native', 1, async () => ({ _ts: 200, workouts: ['native'] }))],
    )
    expect(out.state).toEqual({ _ts: 300, workouts: ['idb'] })
  })

  it('lets a newer timestamp beat a higher rank', async () => {
    const out = await boot(
      { _ts: 300, workouts: ['local'] },
      [sinkOf('native', 1, async () => ({ _ts: 200, workouts: ['native'] }))],
    )
    expect(out.state).toEqual({ _ts: 300, workouts: ['local'] })
  })

  it('breaks a timestamp tie by rank', async () => {
    const out = await boot(
      { _ts: 100, workouts: ['local'] },
      [sinkOf('idb', 0, async () => ({ _ts: 100, workouts: ['idb'] })), sinkOf('native', 1, async () => ({ _ts: 100, workouts: ['native'] }))],
    )
    expect(out.state).toEqual({ _ts: 100, workouts: ['native'] })
  })

  it('keeps the running Profile when a candidate only ties it', async () => {
    use([sinkOf('idb', 0, async () => ({ _ts: 100, workouts: ['idb'] }))])
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 100, workouts: ['local'] }))
    const out = await load({ running: { _ts: 100, workouts: ['running'] }, overlay: x => x })
    expect(out.state).toBeNull()
  })

  it('adopts a candidate that outranks the running Profile on a tie', async () => {
    use([sinkOf('native', 1, async () => ({ _ts: 100, workouts: ['native'] }))])
    const out = await load({ running: { _ts: 100, workouts: ['running'] }, overlay: x => x })
    expect(out.state).toEqual({ _ts: 100, workouts: ['native'] })
  })

  it('treats a throwing read as no copy and carries on with the copies that did read', async () => {
    const out = await boot(null, [
      sinkOf('broken', 1, async () => { throw new Error('unreadable') }),
      sinkOf('idb', 0, async () => ({ _ts: 50, workouts: ['idb'] })),
    ])
    expect(out.state).toEqual({ _ts: 50, workouts: ['idb'] })
  })

  it('reports every sink that held no copy, and none that did', async () => {
    const out = await boot(null, [
      sinkOf('empty', 0, async () => null),
      sinkOf('broken', 1, () => { throw new Error('unreadable') }),
      sinkOf('idb', 0, async () => ({ _ts: 50, workouts: ['idb'] })),
    ])
    expect(out.missing.map(s => s.id)).toEqual(['empty', 'broken'])
  })

  it('adopts nothing and reports its sink missing on a fresh install', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => null)])
    expect(out.state).toBeNull()
    expect(out.missing.map(s => s.id)).toEqual(['idb'])
  })

  it('treats an unstamped copy as no copy at all — it cannot beat a stamped one', async () => {
    const out = await boot(
      { workouts: ['local'] },
      [sinkOf('idb', 0, async () => ({ _ts: 1, workouts: ['idb'] }))],
    )
    expect(out.state).toEqual({ _ts: 1, workouts: ['idb'] })
  })

  it('does not adopt an unstamped copy over the empty running Profile', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => ({ workouts: ['idb'] }))])
    expect(out.state).toBeNull()
  })

  it('overlays the adopted copy', async () => {
    use([sinkOf('idb', 0, async () => ({ _ts: 2, workouts: ['idb'] }))])
    const out = await load({ running: {}, overlay: x => ({ ...x, overlaid: true }) })
    expect(out.state).toEqual({ _ts: 2, workouts: ['idb'], overlaid: true })
  })

  it('takes the only copy that exists', async () => {
    const local = { _ts: 100, workouts: ['local'] }
    expect((await boot(local, [sinkOf('idb', 0, async () => null)])).state).toEqual(local)
    expect((await boot(null, [sinkOf('idb', 0, async () => local)])).state).toEqual(local)
  })

  it('adopts nothing when no copy exists anywhere', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => null)])
    expect(out.state).toBeNull()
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
  sink = sinkOf('fake', 0, async () => null, x => writes.push(x))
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
    const extra = sinkOf('extra', 0, async () => null, x => writes.push(x))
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

  it('a security denial reports blocked through save() until a write lands', () => {
    denyWith('denied', 'SecurityError')
    expect(save({ name: 8 })).toBe(false)
    liftDenial()
    expect(save({ name: 9 })).toBe(true)
    flush()
  })
})

describe('sink write failures', () => {
  beforeEach(() => { vi.useRealTimers() })

  it('a rejected sink write never surfaces as an unhandled rejection or a thrown save', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    use([sinkOf('idb', 0, async () => null, async () => { throw new Error('boom') })])
    save({ name: 1 })
    flush()
    await new Promise(r => setTimeout(r, 10))
    process.off('unhandledRejection', unhandled)
    expect(unhandled).not.toHaveBeenCalled()
    expect(loadLocal()).toEqual({ name: 1 })
  })

  it('a synchronously throwing sink does not break the drain', () => {
    use([sinkOf('idb', 0, async () => null, () => { throw new Error('boom') })])
    expect(() => { save({ name: 3 }); flush() }).not.toThrow()
    expect(loadLocal()).toEqual({ name: 3 })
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
