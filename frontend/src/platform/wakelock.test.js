import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest'

vi.mock('react', () => ({ useEffect: effect => { pendingEffect = effect } }))
let pendingEffect

let requests, released, live, listeners, reject, lastKind

const setNavigator = value =>
  Object.defineProperty(globalThis, 'navigator', { value, configurable: true, writable: true })

function fakeBrowser() {
  requests = 0; released = 0; live = null; reject = false; lastKind = null
  listeners = new Set()
  globalThis.document = {
    visibilityState: 'visible',
    addEventListener: (type, fn) => { if (type === 'visibilitychange') listeners.add(fn) },
    removeEventListener: (type, fn) => { if (type === 'visibilitychange') listeners.delete(fn) },
  }
  setNavigator({
    wakeLock: {
      request: async (/** @type {any} */ kind) => {
        requests++
        lastKind = kind
        if (reject) throw new Error('NotAllowedError')
        const subs = new Set()
        let fired = false
        const s = {
          addEventListener: (/** @type {any} */ type, /** @type {any} */ fn) => { if (type === 'release') subs.add(fn) },
          release: async () => {
            if (live === s) live = null
            released++
            if (!fired) { fired = true; subs.forEach(fn => fn()) }
          },
        }
        live = s
        return s
      },
    },
  })
}
const fire = () => listeners.forEach(fn => fn())
const settle = () => new Promise(r => setTimeout(r, 0))
const background = async () => { globalThis.document.visibilityState = 'hidden'; if (live) await live.release(); fire(); await settle() }
const foreground = async () => { globalThis.document.visibilityState = 'visible'; fire(); await settle() }

let useWakeLock, wakeLockSupported
let cleanups

const mount = (enabled = true) => {
  pendingEffect = null
  useWakeLock(enabled)
  const cleanup = pendingEffect()
  if (cleanup) cleanups.push(cleanup)
}
const requestWakeLock = () => mount()
const releaseWakeLock = () => { cleanups.splice(0).forEach(fn => fn()) }

beforeEach(async () => {
  fakeBrowser()
  cleanups = []
  vi.resetModules()
  ;({ useWakeLock, wakeLockSupported } = await import('./wakelock.js'))
})
afterEach(() => { delete globalThis.document; delete globalThis.navigator })

describe('wakeLockSupported', () => {
  it('is false when the browser has no wakeLock at all', () => {
    setNavigator({})
    expect(wakeLockSupported()).toBe(false)
  })
  it('is true when it does', () => {
    expect(wakeLockSupported()).toBe(true)
  })
})

describe('useWakeLock mounting', () => {
  it('takes a lock', async () => {
    requestWakeLock(); await settle()
    expect(requests).toBe(1)
    expect(lastKind).toBe('screen')
    expect(live).not.toBeNull()
  })

  it('does not stack a second request when visibility fires while a lock is held', async () => {
    requestWakeLock(); await settle()
    fire(); await settle()
    expect(requests).toBe(1)
    expect(live).not.toBeNull()
  })

  it('does not stack a second lock while one is held', async () => {
    requestWakeLock(); await settle()
    requestWakeLock(); await settle()
    expect(requests).toBe(1)
  })

  it('does not stack a second request while the first is still in flight', async () => {
    requestWakeLock()
    fire()
    await settle()
    expect(requests).toBe(1)
    expect(live).not.toBeNull()
  })

  it('takes no lock while disabled', async () => {
    mount(false); await settle()
    expect(requests).toBe(0)
  })

  it('does not request one on a hidden document', async () => {
    globalThis.document.visibilityState = 'hidden'
    requestWakeLock(); await settle()
    expect(requests).toBe(0)
  })

  it('re-acquires after the browser drops it on backgrounding', async () => {
    requestWakeLock(); await settle()
    await background()
    expect(live).toBeNull()
    await foreground()
    expect(requests).toBe(2)
    expect(live).not.toBeNull()
  })

  it('survives a rejection and retries when the document comes back', async () => {
    reject = true
    requestWakeLock(); await settle()
    expect(live).toBeNull()
    reject = false
    await foreground()
    expect(live).not.toBeNull()
  })
})

describe('useWakeLock unmounting', () => {
  it('releases the held lock and stops re-acquiring', async () => {
    requestWakeLock(); await settle()
    releaseWakeLock(); await settle()
    expect(listeners.size).toBe(0)
    expect(released).toBe(1)
    expect(live).toBeNull()
    await background(); await foreground()
    expect(requests).toBe(1)
  })

  it('does not leak a lock when it lands while a request is in flight', async () => {
    requestWakeLock()
    releaseWakeLock()
    await settle()
    expect(live).toBeNull()
    await foreground()
    expect(requests).toBe(1)
  })
})
