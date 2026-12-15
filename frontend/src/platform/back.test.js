// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createHardwareBackAdapter } from './back.js'

const cap = vi.hoisted(() => ({
  handler: /** @type {any} */ (null),
  addListenerCalls: /** @type {any[]} */ ([]),
  removals: 0,
  exits: 0,
  addError: /** @type {Error | null} */ (null),
  exitError: /** @type {Error | null} */ (null),
}))
vi.mock('@capacitor/app', () => ({
  App: {
    addListener: async (/** @type {string} */ event, /** @type {any} */ handler) => {
      cap.addListenerCalls.push(event)
      if (cap.addError) throw cap.addError
      cap.handler = handler
      return { remove: async () => { cap.removals++ } }
    },
    exitApp: async () => { cap.exits++; if (cap.exitError) throw cap.exitError },
  },
}))

const INSIDE_WINDOW = 500
const PAST_WINDOW = 10_000

function harness({ consumed = false } = {}) {
  let state = { consumed }
  let now = 1000
  let handler = null
  let removals = 0
  let installs = 0
  let handleCalls = 0
  const calls = { goBack: 0, toasts: [], exit: 0 }
  const adapter = createHardwareBackAdapter({
    listen: fn => {
      installs++
      handler = fn
      return () => { removals++; handler = null }
    },
    goBack: () => { calls.goBack++ },
    toast: m => calls.toasts.push(m),
    exit: () => { calls.exit++ },
    now: () => now,
  })
  const dispose = adapter.install(() => { handleCalls++; return state.consumed })
  return {
    calls,
    dispose,
    press: (ev = {}) => handler?.(ev),
    handleCalls: () => handleCalls,
    setConsumed: value => { state.consumed = value },
    tick: ms => { now += ms },
    installs: () => installs,
    removals: () => removals,
    hasHandler: () => handler !== null,
  }
}

describe('hardware-Back Adapter install seam', () => {
  it('wires one native listener at install and removes it on dispose', () => {
    const h = harness()
    expect(h.installs()).toBe(1)
    expect(h.hasHandler()).toBe(true)
    h.press({ canGoBack: true })
    expect(h.handleCalls()).toBe(1)

    h.dispose()
    h.dispose()
    expect(h.removals()).toBe(1)
    expect(h.hasHandler()).toBe(false)
    const before = h.handleCalls()
    h.press({ canGoBack: true })
    expect(h.handleCalls()).toBe(before)
  })

  it('leaves history and exit alone when the Module consumed the press', () => {
    const h = harness({ consumed: true })
    h.press({ canGoBack: true })
    expect(h.calls.goBack).toBe(0)
    expect(h.calls.toasts).toEqual([])
    expect(h.calls.exit).toBe(0)
  })

  it('a locked sheet consumes the press without arming exit', () => {
    const h = harness({ consumed: true })
    h.press({ canGoBack: false })
    h.setConsumed(false)
    h.tick(PAST_WINDOW)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(0)
    expect(h.calls.toasts).toHaveLength(1)
  })

  it('walks app history when the press was not consumed', () => {
    const h = harness()
    h.press({ canGoBack: true })
    expect(h.calls.goBack).toBe(1)
    expect(h.calls.toasts).toEqual([])
    expect(h.calls.exit).toBe(0)
  })

  it('warns once, then exits on a second press inside the window', () => {
    const h = harness()
    h.press({ canGoBack: false })
    expect(h.calls.toasts).toEqual(['Press back again to exit'])
    expect(h.calls.exit).toBe(0)
    h.tick(INSIDE_WINDOW)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(1)
  })

  it('re-arms rather than exiting once the window has passed', () => {
    const h = harness()
    h.press({ canGoBack: false })
    h.tick(PAST_WINDOW)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(0)
    expect(h.calls.toasts).toHaveLength(2)
  })

  it('disarms the exit when another press does real work', () => {
    const h = harness()
    h.press({ canGoBack: false })
    h.setConsumed(true)
    h.press({ canGoBack: false })
    h.setConsumed(false)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(0)
    expect(h.calls.toasts).toHaveLength(2)
  })

  it('disarms after walking history, and re-arms after exiting', () => {
    const h = harness()
    h.press({ canGoBack: true })
    expect(h.calls.goBack).toBe(1)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(0)
    expect(h.calls.toasts).toHaveLength(1)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(1)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(1)
    expect(h.calls.toasts).toHaveLength(2)
  })

  it('treats a press with no payload object as no app history', () => {
    let handler = null
    const toasts = []
    const adapter = createHardwareBackAdapter({
      listen: fn => { handler = fn; return () => {} },
      goBack: () => {},
      toast: m => toasts.push(m),
      exit: () => {},
      now: () => 1000,
    })
    adapter.install(() => false)
    expect(() => handler(undefined)).not.toThrow()
    expect(() => handler()).not.toThrow()
    expect(toasts).toHaveLength(1)
  })

  it('walks the browser history by default when the native press can go back', () => {
    const back = vi.spyOn(window.history, 'back').mockImplementation(() => {})
    try {
      let handler = null
      const adapter = createHardwareBackAdapter({
        listen: fn => { handler = fn; return () => {} },
        toast: () => {},
        exit: () => {},
        now: () => 1000,
      })
      adapter.install(() => false)
      handler({ canGoBack: true })
      expect(back).toHaveBeenCalledTimes(1)
    } finally { back.mockRestore() }
  })

  it('treats a missing event payload as no app history', () => {
    const h = harness()
    h.press()
    expect(h.calls.goBack).toBe(0)
    expect(h.calls.toasts).toHaveLength(1)
  })

  it('re-arms at exactly the exit window and exits one millisecond inside it', () => {
    const h = harness()
    h.press({ canGoBack: false })
    h.tick(2000)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(0)
    expect(h.calls.toasts).toHaveLength(2)
    h.tick(1999)
    h.press({ canGoBack: false })
    expect(h.calls.exit).toBe(1)
  })

  it('ignores a press delivered to the handler after dispose', () => {
    let handler = null
    let removals = 0
    let handleCalls = 0
    const adapter = createHardwareBackAdapter({
      listen: fn => { handler = fn; return () => { removals++ } },
      goBack: () => {},
      toast: () => {},
      exit: () => {},
      now: () => 1000,
    })
    const dispose = adapter.install(() => { handleCalls++; return false })
    dispose()
    handler({ canGoBack: true })
    expect(handleCalls).toBe(0)
    expect(removals).toBe(1)
  })

  it('attaches an async registration, and removes it at once when it lands after dispose', async () => {
    const settle = () => new Promise(r => setTimeout(r, 0))
    let handler = null
    let removals = 0
    let resolveRegistration
    const registration = new Promise(r => { resolveRegistration = r })
    const adapter = createHardwareBackAdapter({
      listen: fn => { handler = fn; return registration },
      goBack: () => {},
      toast: () => {},
      exit: () => {},
      now: () => 1000,
    })
    let handleCalls = 0
    const dispose = adapter.install(() => { handleCalls++; return true })
    dispose()
    resolveRegistration(() => { removals++ })
    await settle()
    expect(removals).toBe(1)
    handler({ canGoBack: true })
    expect(handleCalls).toBe(0)
  })

  it('removes an async registration that lands before dispose when disposed', async () => {
    const settle = () => new Promise(r => setTimeout(r, 0))
    let removals = 0
    const adapter = createHardwareBackAdapter({
      listen: () => Promise.resolve(() => { removals++ }),
      goBack: () => {},
      toast: () => {},
      exit: () => {},
      now: () => 1000,
    })
    const dispose = adapter.install(() => false)
    await settle()
    dispose()
    expect(removals).toBe(1)
  })

  it('survives a registration that rejects', async () => {
    const settle = () => new Promise(r => setTimeout(r, 0))
    const adapter = createHardwareBackAdapter({
      listen: () => Promise.reject(new Error('no native bridge')),
      goBack: () => {},
      toast: () => {},
      exit: () => {},
      now: () => 1000,
    })
    const dispose = adapter.install(() => false)
    await settle()
    expect(() => dispose()).not.toThrow()
  })
})

describe('hardware-Back Adapter default native wiring', () => {
  const settle = () => new Promise(r => setTimeout(r, 0))

  const loadMobile = async () => {
    vi.resetModules()
    vi.stubEnv('VITE_MOBILE', '1')
    return import('./back.js')
  }

  beforeEach(() => {
    cap.handler = null
    cap.addListenerCalls = []
    cap.removals = 0
    cap.exits = 0
    cap.addError = null
    cap.exitError = null
  })

  afterEach(() => { vi.unstubAllEnvs() })

  it('registers with Capacitor on mobile and removes the subscription on dispose', async () => {
    const { createHardwareBackAdapter: create } = await loadMobile()
    const toasts = []
    const dispose = create({ toast: m => toasts.push(m), goBack: () => {}, exit: () => {}, now: () => 1000 }).install(() => false)
    await settle()
    expect(cap.addListenerCalls).toEqual(['backButton'])
    cap.handler({ canGoBack: false })
    expect(toasts).toHaveLength(1)
    dispose()
    await settle()
    expect(cap.removals).toBe(1)
  })

  it('still installs when the native bridge refuses the listener', async () => {
    cap.addError = new Error('no bridge')
    const { createHardwareBackAdapter: create } = await loadMobile()
    const dispose = create({ toast: () => {}, goBack: () => {}, exit: () => {} }).install(() => false)
    await settle()
    expect(() => dispose()).not.toThrow()
  })

  it('exits through Capacitor on a quick second press, and swallows a refused exit', async () => {
    const { createHardwareBackAdapter: create } = await loadMobile()
    create({ toast: () => {}, goBack: () => {}, now: () => 1000 }).install(() => false)
    await settle()
    cap.handler({ canGoBack: false })
    cap.handler({ canGoBack: false })
    await settle()
    expect(cap.exits).toBe(1)

    cap.exitError = new Error('cannot exit')
    const { createHardwareBackAdapter: createAgain } = await loadMobile()
    createAgain({ toast: () => {}, goBack: () => {}, now: () => 1000 }).install(() => false)
    await settle()
    cap.handler({ canGoBack: false })
    expect(() => cap.handler({ canGoBack: false })).not.toThrow()
    await settle()
    expect(cap.exits).toBe(2)
  })

  it('never touches the native bridge on the web build', async () => {
    vi.resetModules()
    vi.stubEnv('VITE_MOBILE', '')
    const { createHardwareBackAdapter: create } = await import('./back.js')
    const dispose = create({ toast: () => {} }).install(() => false)
    await settle()
    expect(cap.addListenerCalls).toEqual([])
    expect(() => dispose()).not.toThrow()
  })
})
