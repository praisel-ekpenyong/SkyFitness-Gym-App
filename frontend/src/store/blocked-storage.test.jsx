// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.js'
import { createStorage } from '../platform/storage.js'
import { freshProfile } from '../lib/profile/index.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

let denial = null
let store

const denyWith = name => new DOMException('denied', name)

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  denial = null
  store = createStore(createStorage({
    sinks: [{ id: 'fake', rank: 0, read: async () => null, write: () => {} }],
    localWrite: (key, value) => { if (denial) throw denial; localStorage.setItem(key, value) },
  }))
  store.setState({ S: freshProfile() })
})

function blockWrites(name) {
  denial = denyWith(name)
}

describe('blocked storage stays usable in memory', () => {
  it('a write failure that is no storage denial surfaces, with the blocked flag set and the change kept', () => {
    denial = new Error('disk boom')
    expect(() => store.getState().update(s => { s.displayName = 'Pb' })).toThrow('disk boom')
    expect(store.getState().S.displayName).toBe('Pb')
    expect(store.getState().storageBlocked).toBe(true)
  })

  it('a SecurityError denial keeps update() working in memory with a visible blocked flag', () => {
    blockWrites('SecurityError')
    expect(() => store.getState().update(s => { s.displayName = 'Pb' })).not.toThrow()
    expect(store.getState().S.displayName).toBe('Pb')
    expect(store.getState().storageBlocked).toBe(true)
  })

  it('a quota denial keeps log actions working in memory across successive updates', () => {
    blockWrites('QuotaExceededError')
    expect(() => store.getState().update(s => { s.displayName = 'A' })).not.toThrow()
    expect(() => store.getState().update(s => { s.routines = [{ id: 'r1' }] })).not.toThrow()
    expect(store.getState().S.displayName).toBe('A')
    expect(store.getState().S.routines).toHaveLength(1)
    expect(store.getState().storageBlocked).toBe(true)
  })

  it('a real log action (begin/discard Active workout) works in memory while blocked', () => {
    blockWrites('SecurityError')
    expect(store.getState().act({ type: 'begin', routineId: null, bw: null }).ok).toBe(true)
    expect(store.getState().S.active?.id).toBeTruthy()
    expect(store.getState().storageBlocked).toBe(true)
    expect(store.getState().act({ type: 'discard' }).ok).toBe(true)
    expect(store.getState().S.active).toBeNull()
    expect(store.getState().storageBlocked).toBe(true)
  })

  it('a successful write after a denial clears the blocked flag', () => {
    blockWrites('SecurityError')
    store.getState().update(s => { s.displayName = 'Blocked' })
    expect(store.getState().storageBlocked).toBe(true)
    denial = null
    store.getState().update(s => { s.displayName = 'Back' })
    expect(store.getState().S.displayName).toBe('Back')
    expect(store.getState().storageBlocked).toBe(false)
  })
})
