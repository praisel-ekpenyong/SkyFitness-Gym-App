// @vitest-environment happy-dom
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.ts'
import { createStorage } from '../platform/storage.ts'
import { freshProfile } from '../lib/profile/index.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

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
  it('a write failure that is no storage denial surfaces, with the change kept', () => {
    denial = new Error('disk boom')
    expect(() => store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Pb' })).toThrow('disk boom')
    expect(store.getState().S.displayName).toBe('Pb')
    expect(store.getState().storageHealth).toBe('degraded')
  })

  it('a SecurityError denial keeps a command working in memory with its health visible', () => {
    blockWrites('SecurityError')
    expect(() => store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Pb' })).not.toThrow()
    expect(store.getState().S.displayName).toBe('Pb')
    expect(store.getState().storageHealth).toBe('degraded')
  })

  it('a quota denial keeps log actions working in memory across successive commands', () => {
    blockWrites('QuotaExceededError')
    expect(() => store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'A' })).not.toThrow()
    expect(() => store.getState().actRoutine({ type: 'create' })).not.toThrow()
    expect(store.getState().S.displayName).toBe('A')
    expect(store.getState().S.routines).toHaveLength(1)
    expect(store.getState().storageHealth).toBe('degraded')
  })

  it('a real log action (begin/discard Active workout) works in memory while blocked', () => {
    blockWrites('SecurityError')
    expect(store.getState().act({ type: 'begin', routineId: null, bw: null }).ok).toBe(true)
    expect(store.getState().S.active?.id).toBeTruthy()
    expect(store.getState().storageHealth).toBe('degraded')
    expect(store.getState().act({ type: 'discard' }).ok).toBe(true)
    expect(store.getState().S.active).toBeNull()
    expect(store.getState().storageHealth).toBe('degraded')
  })

  const mirrored = write => {
    const storage = createStorage({ sinks: [{ id: 'idb', rank: 0, read: async () => null, write }] })
    const own = createStore(storage)
    own.setState({ S: freshProfile() })
    const save = async name => {
      own.getState().actProfile({ type: 'setField', field: 'displayName', value: name })
      storage.flush()
      await new Promise(r => setTimeout(r, 0))
    }
    return { own, save }
  }

  it('a mirror that rejects every write stays failing across saves while the local save lands', async () => {
    const { own, save } = mirrored(async () => { throw new Error('idb gone') })
    const seen = []
    own.subscribe(s => seen.push(s.storageHealth))
    await save('One')
    await save('Two')
    await save('Kept locally')
    expect(seen.slice(seen.indexOf('degraded')).every(h => h === 'degraded')).toBe(true)
    expect(own.getState().storageHealth).toBe('degraded')
    expect(localStorage.getItem('gym_state_v1')).toContain('Kept locally')
  })

  it('a throwing mirror does not break the command', async () => {
    const { own, save } = mirrored(() => { throw new Error('idb gone') })
    await save('Sync kept')
    expect(own.getState().storageHealth).toBe('degraded')
    expect(own.getState().S.displayName).toBe('Sync kept')
  })

  it('a failing mirror clears once that mirror saves again', async () => {
    let down = true
    const { own, save } = mirrored(async () => { if (down) throw new Error('idb gone') })
    await save('Down')
    down = false
    await save('Up')
    expect(own.getState().storageHealth).toBe('ok')
  })

  it('a successful local write after a denial clears the local failure', () => {
    blockWrites('SecurityError')
    store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Blocked' })
    expect(store.getState().storageHealth).toBe('degraded')
    denial = null
    store.getState().actProfile({ type: 'setField', field: 'displayName', value: 'Back' })
    expect(store.getState().S.displayName).toBe('Back')
    expect(store.getState().storageHealth).toBe('ok')
  })
})
