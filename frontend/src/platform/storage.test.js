// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'
import { backupDue, loadLocal, createStorage, onStorageSync, persistOnFirstKeep } from './storage.ts'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { fakeIndexedDB } from '../test/fake-indexeddb.js'
import { freshProfile } from '../lib/profile/index.ts'

const PERSIST_ASKED_KEY = 'sky_persist_asked'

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

const sinkOf = (id, rank, read, write = () => {}) => ({ id, rank, read, write })

describe('boot picks the newest stored copy by _ts, then rank', () => {
  const boot = async (local, sinks = []) => {
    localStorage.clear()
    if (local) localStorage.setItem(LOCAL_KEY, JSON.stringify(local))
    use(sinks)
    const loading = load({ running: () => ({}), overlay: x => x })
    await vi.runAllTimersAsync()
    return loading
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
    const out = await load({ running: () => ({ _ts: 100, workouts: ['running'] }), overlay: x => x })
    expect(out.state).toBeNull()
  })

  it('keeps a change made to the running Profile while a sink is still answering', async () => {
    let answer
    use([sinkOf('idb', 0, () => new Promise(resolve => { answer = () => resolve({ _ts: 200, workouts: ['idb'] }) }))])
    let running = { _ts: 100, workouts: ['before'] }
    const loading = load({ running: () => running, overlay: x => x })
    running = { _ts: 300, workouts: ['during'] }
    answer()
    expect((await loading).state).toBeNull()
  })

  it('adopts a candidate that outranks the running Profile on a tie', async () => {
    use([sinkOf('native', 1, async () => ({ _ts: 100, workouts: ['native'] }))])
    const out = await load({ running: () => ({ _ts: 100, workouts: ['running'] }), overlay: x => x })
    expect(out.state).toEqual({ _ts: 100, workouts: ['native'] })
  })

  it('carries on with the copies that did read when one cannot be read, and says so', async () => {
    const out = await boot(null, [
      sinkOf('broken', 1, async () => { throw new Error('unreadable') }),
      sinkOf('idb', 0, async () => ({ _ts: 50, workouts: ['idb'] })),
    ])
    expect(out.state).toEqual({ _ts: 50, workouts: ['idb'] })
    expect(out.unreadable).toBe(true)
  })

  it('tries a failed read again, and adopts the copy once it can be read', async () => {
    const failures = [new Error('first'), new Error('second')]
    const out = await boot(null, [sinkOf('idb', 0, async () => {
      const failure = failures.shift()
      if (failure) throw failure
      return { _ts: 50, workouts: ['idb'] }
    })])
    expect(out).toMatchObject({ state: { _ts: 50, workouts: ['idb'] }, unreadable: false, missing: [] })
  })

  it('does not call an empty sink unreadable', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => null)])
    expect(out.unreadable).toBe(false)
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

  it('adopts an unstamped copy over the unstamped running Profile', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => ({ workouts: ['idb'] }))])
    expect(out.state).toEqual({ workouts: ['idb'] })
  })

  it('overlays the adopted copy', async () => {
    use([sinkOf('idb', 0, async () => ({ _ts: 2, workouts: ['idb'] }))])
    const out = await load({ running: () => ({}), overlay: x => ({ ...x, overlaid: true }) })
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

  it('reports a sink missing when its read comes back undefined', async () => {
    const out = await boot(null, [sinkOf('idb', 0, async () => undefined)])
    expect(out.state).toBeNull()
    expect(out.missing.map(s => s.id)).toEqual(['idb'])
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

  it('is quiet on the exact day the threshold is reached', () => {
    expect(backupDue(1_000_000 - WEEKS, 1_000_000)).toBe(false)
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

  it('reads an export date saved as text', () => {
    const now = new Date(2026, 9, 25, 12).getTime()
    expect(backupDue('2026-10-09', now)).toBe(true)
    expect(backupDue('2026-10-09T08:30:00.000Z', now)).toBe(true)
    expect(backupDue('2026-10-20', now)).toBe(false)
  })

  it('counts a day with no time from noon on that day where the lifter is', () => {
    const noon = new Date(2026, 9, 23, 12).getTime()
    expect(backupDue('2026-10-09', noon)).toBe(false)
    expect(backupDue('2026-10-09', noon + 1)).toBe(true)
  })

  it.each([
    ['a time tomorrow', new Date(2026, 11, 31, 0, 1).getTime()],
    ['a time a year ahead', new Date(2027, 11, 29, 12).getTime()],
    ['tomorrow as a day', '2026-12-31'],
    ['a day a year ahead', '2027-12-29'],
  ])('is due when the last backup is dated %s', (_, lastExport) => {
    expect(backupDue(lastExport, new Date(2026, 11, 30, 23, 59).getTime())).toBe(true)
  })

  it.each([9, 15])('is quiet about a backup dated today, at %s:00', hour => {
    const now = new Date(2026, 11, 30, hour).getTime()
    expect(backupDue('2026-12-30', now)).toBe(false)
    expect(backupDue(new Date(2026, 11, 30, 23, 59).getTime(), now)).toBe(false)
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

  it('drains the snapshot as it was at save time, not as the caller later mutates it', () => {
    const snapshot = { name: 1 }
    save(snapshot)
    snapshot.name = 2
    flush()
    expect(writes).toEqual([{ name: 1 }])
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

  it('a throwing health handler does not break the drain', () => {
    let written = null
    use([
      sinkOf('idb', 0, async () => null, () => { throw new Error('boom') }),
      sinkOf('native', 1, async () => null, snapshot => { written = snapshot }),
    ])
    storage.onHealthChange(() => { throw new Error('handler boom') })
    expect(() => { save({ name: 6 }); flush() }).not.toThrow()
    expect(written).toMatchObject({ name: 6 })
    expect(loadLocal()).toEqual({ name: 6 })
  })
})

describe('storage health follows each copy on its own', () => {
  const tick = () => new Promise(r => setTimeout(r, 0))
  const denied = () => { throw new DOMException('denied', 'QuotaExceededError') }
  let failing
  let health
  let own

  const copy = (id, rank) => sinkOf(id, rank, async () => null, async () => { if (failing.has(id)) throw new Error(id + ' down') })
  const watch = sinks => {
    failing = new Set()
    health = ['ok']
    own = createStorage({ sinks, localWrite: () => { if (failing.has('local')) denied() } })
    own.onHealthChange(h => health.push(h))
  }
  const saveWith = async (...ids) => {
    failing = new Set(ids)
    own.save({ name: 1 })
    own.flush()
    await tick()
    return health.at(-1)
  }

  beforeEach(() => { vi.useRealTimers() })

  it.each([
    [[], 'ok'],
    [['local'], 'degraded'],
    [['idb'], 'degraded'],
    [['local', 'idb'], 'at-risk'],
  ])('web: with %j failing it is %s, and it recovers', async (ids, expected) => {
    watch([copy('idb', 0)])
    expect(await saveWith(...ids)).toBe(expected)
    expect(await saveWith()).toBe('ok')
  })

  it.each([
    [['local'], 'degraded'],
    [['idb'], 'degraded'],
    [['local', 'idb'], 'degraded'],
    [['native'], 'at-risk'],
    [['local', 'native'], 'at-risk'],
    [['idb', 'native'], 'at-risk'],
    [['local', 'idb', 'native'], 'at-risk'],
  ])('native: with %j failing it is %s, and it recovers', async (ids, expected) => {
    watch([copy('idb', 0)])
    own.registerSink(copy('native', 1))
    expect(await saveWith(...ids)).toBe(expected)
    expect(await saveWith()).toBe('ok')
  })

  it('a mirror that keeps failing reads as failing through every later save', async () => {
    watch([copy('idb', 0)])
    await saveWith('idb')
    await saveWith('idb')
    await saveWith('idb')
    expect(health).toEqual(['ok', 'degraded'])
  })

  it('one copy recovering leaves the other failing', async () => {
    watch([copy('idb', 0)])
    await saveWith('local', 'idb')
    expect(await saveWith('idb')).toBe('degraded')
    expect(await saveWith('local')).toBe('degraded')
    expect(await saveWith()).toBe('ok')
  })

  it('waits for the mirror to settle before calling the data at risk', async () => {
    watch([copy('idb', 0)])
    failing = new Set(['local', 'idb'])
    own.save({ name: 1 })
    expect(health.at(-1)).toBe('degraded')
    own.flush()
    await tick()
    expect(health.at(-1)).toBe('at-risk')
  })

  it.each([
    ['success', 'failure', 'ok'],
    ['failure', 'success', 'degraded'],
  ])('a newer %s stands when an older %s settles after it', async (newer, older, expected) => {
    const writes = []
    watch([sinkOf('idb', 0, async () => null, () => new Promise((resolve, reject) => { writes.push({ success: resolve, failure: () => reject(new Error('down')) }) }))])
    own.save({ name: 1 })
    own.flush()
    own.save({ name: 2 })
    own.flush()
    writes[1][newer]()
    await tick()
    writes[0][older]()
    await tick()
    expect(health.at(-1)).toBe(expected)
  })

  it('a sink that throws synchronously counts as failing and the next sink is still written', () => {
    let written = null
    watch([
      sinkOf('idb', 0, async () => null, () => { throw new Error('boom') }),
      { id: 'native', rank: 1, read: async () => null, write: snapshot => { written = snapshot } },
    ])
    own.save({ name: 4 })
    own.flush()
    expect(health.at(-1)).toBe('degraded')
    expect(written).toEqual({ name: 4 })
  })

  it('a local error that is no denial still throws, counts as failing, and leaves the mirror written', () => {
    const written = []
    const kept = freshProfile()
    const health = []
    const own = createStorage({
      sinks: [{ id: 'idb', rank: 0, read: async () => null, write: snapshot => { written.push(snapshot) } }],
      localWrite: () => { throw new Error('disk boom') },
    })
    own.onHealthChange(h => health.push(h))
    expect(() => own.save(kept)).toThrow('disk boom')
    own.flush()
    expect(health).toEqual(['degraded'])
    expect(written).toEqual([kept])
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

describe('onStorageSync edge cases', () => {
  const fire = (newValue, key = LOCAL_KEY) => window.dispatchEvent(new StorageEvent('storage', { key, newValue }))

  it('ignores a removed key, malformed JSON, and values that are not a Profile object', () => {
    const callback = vi.fn()
    const stop = onStorageSync(callback)
    fire(null)
    fire('')
    fire('{not json')
    fire('null')
    fire('42')
    fire('"text"')
    stop()
    expect(callback).not.toHaveBeenCalled()
  })

  it('hands back a no-op unsubscribe where there is no window', () => {
    vi.stubGlobal('window', undefined)
    try {
      const stop = onStorageSync(() => {})
      expect(typeof stop).toBe('function')
      expect(() => stop()).not.toThrow()
    } finally { vi.unstubAllGlobals() }
  })

  it('hands back a no-op unsubscribe where the window cannot listen', () => {
    vi.stubGlobal('window', {})
    try {
      const stop = onStorageSync(() => {})
      expect(typeof stop).toBe('function')
      expect(() => stop()).not.toThrow()
    } finally { vi.unstubAllGlobals() }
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
    persistOnFirstKeep(store.subscribe, {}, () => true)
    persistOnFirstKeep(store.subscribe, manager(), undefined)
    expect(store.listeners()).toBe(0)
    expect(() => store.change({ workouts: [{ id: 'w1' }] })).not.toThrow()
    await settle()
    expect(store.listeners()).toBe(0)
    expect(localStorage.getItem(PERSIST_ASKED_KEY)).toBeNull()
  })

  it('asks even when the browser cannot say whether storage is persistent', async () => {
    const m = { persist: vi.fn(async () => true) }
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, m, () => true)
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    expect(m.persist).toHaveBeenCalledTimes(1)
  })

  it('asks when the persistent check itself fails', async () => {
    const m = { persist: vi.fn(async () => true), persisted: vi.fn(async () => { throw new Error('unsupported') }) }
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, m, () => true)
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    expect(m.persist).toHaveBeenCalledTimes(1)
  })

  it('swallows a refused persist request', async () => {
    const unhandled = vi.fn()
    process.on('unhandledRejection', unhandled)
    const m = { persist: vi.fn(async () => { throw new Error('refused') }), persisted: vi.fn(async () => false) }
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, m, () => true)
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    process.off('unhandledRejection', unhandled)
    expect(m.persist).toHaveBeenCalledTimes(1)
    expect(unhandled).not.toHaveBeenCalled()
  })

  it('does not ask when this device cannot remember having asked', async () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new DOMException('denied', 'SecurityError') } })
    const m = manager()
    const store = fakeStore({ workouts: [] })
    persistOnFirstKeep(store.subscribe, m, () => true)
    store.change({ workouts: [{ id: 'w1' }] })
    await settle()
    vi.unstubAllGlobals()
    expect(m.persist).not.toHaveBeenCalled()
  })
})

describe('loadLocal', () => {
  it('reads nothing when localStorage holds no Profile', () => {
    expect(loadLocal()).toBeNull()
  })

  it('reads nothing, without throwing, when the stored text is corrupt', () => {
    localStorage.setItem(LOCAL_KEY, '{corrupt')
    expect(loadLocal()).toBeNull()
  })
})

describe('boot with no running Profile', () => {
  it('adopts the stored copy when the running Profile is null', async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ _ts: 5, workouts: ['local'] }))
    use([])
    const out = await load({ running: () => null, overlay: x => x })
    expect(out.state).toEqual({ _ts: 5, workouts: ['local'] })
  })
})

describe('a denied localStorage write', () => {
  const throwing = (error) => { writeImpl = () => { throw error } }
  const outcome = () => {
    try { return { returned: save({ name: 1 }) } } catch (e) { return { thrown: e } }
  }

  it('reports blocked, without throwing, for every way a browser says the quota or access is gone', () => {
    const signatures = [
      { name: 'QuotaExceededError' },
      { name: 'NS_ERROR_DOM_QUOTA_REACHED' },
      { code: 22 },
      { code: 1014 },
      { name: 'SecurityError' },
      { name: 'NotAllowedError' },
      { code: 18 },
      { code: 1000 },
    ]
    for (const sig of signatures) {
      throwing(sig)
      expect(outcome(), JSON.stringify(sig)).toEqual({ returned: false })
    }
  })

  it('recognises a denial by its message when the browser gives only a DOMException with an unknown name', () => {
    for (const message of ['Storage QUOTA reached', 'Storage exceeded the limit', 'Security check refused the write', 'Access Is Denied', 'The operation is Not Allowed', 'Blocked by policy', 'No Permission']) {
      throwing(new DOMException(message, 'UnknownError'))
      expect(outcome(), message).toEqual({ returned: false })
    }
  })

  it('lets a DOMException with an unrelated message through', () => {
    const error = new DOMException('Something else broke', 'UnknownError')
    throwing(error)
    expect(outcome().thrown).toBe(error)
  })

  it('lets a plain error through even when its message mentions the quota', () => {
    const error = new Error('quota exceeded')
    throwing(error)
    expect(outcome().thrown).toBe(error)
  })

  it('lets a plain error through in a browser without DOMException', () => {
    vi.stubGlobal('DOMException', undefined)
    try {
      const error = new Error('quota exceeded')
      throwing(error)
      expect(outcome().thrown).toBe(error)
    } finally { vi.unstubAllGlobals() }
  })

  it('lets an unrelated error through', () => {
    const error = new TypeError('boom')
    throwing(error)
    expect(outcome().thrown).toBe(error)
  })

  it('lets a thrown nothing through rather than counting it as a denial', () => {
    throwing(undefined)
    expect(outcome()).toHaveProperty('thrown', undefined)
    expect(outcome()).not.toHaveProperty('returned')
  })
})

describe('the default localStorage write', () => {
  it('saves into localStorage when no write is injected', () => {
    const own = createStorage({ sinks: [] })
    expect(own.save({ _ts: 9, name: 'default' })).toBe(true)
    expect(loadLocal()).toEqual({ _ts: 9, name: 'default' })
  })
})

describe('the IndexedDB mirror', () => {
  beforeEach(() => { vi.useRealTimers() })
  afterEach(() => { vi.unstubAllGlobals() })

  const freshModule = async () => { vi.resetModules(); return import('./storage.ts') }
  const settle = () => new Promise(r => setTimeout(r, 20))
  const noRunning = { running: () => ({}), overlay: x => x }

  it('brings a saved Profile back after localStorage is wiped', async () => {
    fakeIndexedDB()
    const mod = await freshModule()
    const first = mod.createStorage()
    first.save({ _ts: 7, workouts: ['w1'] })
    first.flush()
    await settle()
    localStorage.clear()
    const out = await mod.createStorage().load(noRunning)
    expect(out.state).toEqual({ _ts: 7, workouts: ['w1'] })
    expect(out.missing).toEqual([])
  })

  it('reports the mirror missing on a fresh install', async () => {
    fakeIndexedDB()
    const mod = await freshModule()
    const out = await mod.createStorage().load(noRunning)
    expect(out.state).toBeNull()
    expect(out.missing).toHaveLength(1)
  })

  it('reports a database that will not open as unreadable, and opens it on a later try', async () => {
    fakeIndexedDB({ openFailures: 3 })
    const mod = await freshModule()
    const own = mod.createStorage()
    expect((await own.load({ running: () => null, overlay: x => x })).unreadable).toBe(true)
    own.save({ _ts: 3, name: 'kept' })
    own.flush()
    await settle()
    localStorage.clear()
    expect((await mod.createStorage().load(noRunning)).state).toEqual({ _ts: 3, name: 'kept' })
  })

  it('counts a database the browser forbids as holding no copy', async () => {
    fakeIndexedDB({ openFailures: Infinity, openErrorName: 'SecurityError' })
    const mod = await freshModule()
    const out = await mod.createStorage().load(noRunning)
    expect(out.missing).toHaveLength(1)
    expect(out.unreadable).toBe(false)
  })

  it('counts a database as forbidden when the browser forbids localStorage too, whatever the open says', async () => {
    fakeIndexedDB({ openFailures: Infinity })
    const mod = await freshModule()
    vi.stubGlobal('localStorage', { getItem: () => { throw new DOMException('The operation is insecure', 'SecurityError') } })
    const out = await mod.createStorage().load(noRunning)
    expect(out.missing).toHaveLength(1)
    expect(out.unreadable).toBe(false)
  })

  it('reports a failed read as unreadable, not as an empty mirror', async () => {
    fakeIndexedDB({ failRead: true })
    const mod = await freshModule()
    const out = await mod.createStorage().load(noRunning)
    expect(out.state).toBeNull()
    expect(out.unreadable).toBe(true)
  })

  it('reports a transaction the browser refuses as unreadable', async () => {
    fakeIndexedDB({ failTransaction: true })
    const mod = await freshModule()
    const out = await mod.createStorage().load(noRunning)
    expect(out.state).toBeNull()
    expect(out.unreadable).toBe(true)
  })

  it('counts a database that never got its store as holding no copy', async () => {
    fakeIndexedDB({ noStore: true })
    const mod = await freshModule()
    const out = await mod.createStorage().load(noRunning)
    expect(out.missing).toHaveLength(1)
    expect(out.unreadable).toBe(false)
  })

  it('keeps localStorage and throws nothing when the mirror write fails', async () => {
    fakeIndexedDB({ failWrite: true })
    const mod = await freshModule()
    const own = mod.createStorage()
    expect(own.save({ _ts: 2, name: 'local only' })).toBe(true)
    expect(() => own.flush()).not.toThrow()
    await settle()
    expect(mod.loadLocal()).toEqual({ _ts: 2, name: 'local only' })
  })

  it('reports a write that aborts at commit without an error event', async () => {
    fakeIndexedDB({ failCommit: true })
    const mod = await freshModule()
    const own = mod.createStorage()
    const onHealthChange = vi.fn()
    own.onHealthChange(onHealthChange)
    own.save({ ...freshProfile(), _ts: 2 })
    own.flush()
    await settle()
    expect(onHealthChange.mock.calls).toEqual([['degraded']])
    expect(mod.loadLocal()).toMatchObject({ _ts: 2 })
  })

  it('reconnects for the next save after the browser closes the connection', async () => {
    const idb = fakeIndexedDB()
    const mod = await freshModule()
    const own = mod.createStorage()
    const onHealthChange = vi.fn()
    own.onHealthChange(onHealthChange)
    own.save({ ...freshProfile(), _ts: 1 })
    own.flush()
    await settle()
    idb.closeConnections()
    own.save({ ...freshProfile(), _ts: 2 })
    own.flush()
    await settle()
    expect(idb.records.get('state')).toMatchObject({ _ts: 2 })
    expect(mod.loadLocal()).toMatchObject({ _ts: 2 })
    expect(onHealthChange).not.toHaveBeenCalled()
  })

  it('calls the mirror failing only when the reconnect fails too, until a write lands', async () => {
    const idb = fakeIndexedDB()
    const mod = await freshModule()
    const own = mod.createStorage()
    const onHealthChange = vi.fn()
    own.onHealthChange(onHealthChange)
    own.save({ ...freshProfile(), _ts: 1 })
    own.flush()
    await settle()
    idb.closeConnections({ failReopens: 1 })
    own.save({ ...freshProfile(), _ts: 2 })
    own.flush()
    await settle()
    expect(onHealthChange.mock.calls).toEqual([['degraded']])
    own.save({ ...freshProfile(), _ts: 3 })
    own.flush()
    await settle()
    expect(onHealthChange.mock.calls).toEqual([['degraded'], ['ok']])
    expect(idb.records.get('state')).toMatchObject({ _ts: 3 })
  })

  it('opens one new connection for two writes that meet the same closed one, and the later write lands last', async () => {
    const idb = fakeIndexedDB()
    const mod = await freshModule()
    const own = mod.createStorage()
    own.save({ ...freshProfile(), _ts: 1 })
    own.flush()
    await settle()
    idb.closeConnections()
    own.save({ ...freshProfile(), _ts: 2 })
    own.flush()
    own.save({ ...freshProfile(), _ts: 3 })
    own.flush()
    await settle()
    expect(idb.opens()).toBe(2)
    expect(idb.records.get('state')).toMatchObject({ _ts: 3 })
  })

  it('tries only once more when the new connection is closed too', async () => {
    fakeIndexedDB({ failTransaction: true })
    const mod = await freshModule()
    const own = mod.createStorage()
    const onHealthChange = vi.fn()
    own.onHealthChange(onHealthChange)
    own.save({ ...freshProfile(), _ts: 1 })
    own.flush()
    await settle()
    expect(onHealthChange.mock.calls).toEqual([['degraded']])
  })

  it('does not reconnect for a write refused for another reason', async () => {
    const idb = fakeIndexedDB({ noStore: true })
    const mod = await freshModule()
    const own = mod.createStorage()
    own.save({ ...freshProfile(), _ts: 1 })
    own.flush()
    await settle()
    expect(idb.opens()).toBe(1)
  })

  it('works from localStorage alone where IndexedDB does not exist', async () => {
    const mod = await freshModule()
    expect('indexedDB' in globalThis).toBe(false)
    const own = mod.createStorage()
    own.save({ _ts: 1, name: 'local only' })
    expect(() => own.flush()).not.toThrow()
    await settle()
    const out = await mod.createStorage().load({ running: () => ({}), overlay: x => x })
    expect(out.state).toEqual({ _ts: 1, name: 'local only' })
    expect(out.missing).toHaveLength(1)
  })
})
