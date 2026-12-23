// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fakeStorage } from '../test/fake-storage.js'

const { createStore } = await import('./useStore.js')
const { DEF } = await import('../lib/profile/index.ts')

const hide = () => {
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'hidden' })
  document.dispatchEvent(new Event('visibilitychange'))
}

let writes
let useStore

beforeEach(() => {
  vi.useFakeTimers()
  const fake = fakeStorage()
  writes = fake.writes
  useStore = createStore(fake.storage)
  useStore.setState({ S: { ...DEF } })
})

afterEach(() => {
  delete document.visibilityState
  vi.useRealTimers()
})

describe('hiding the app', () => {
  it('does not flush while the app is still visible', () => {
    useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 })
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    expect(writes).toEqual([])
    hide()
    expect(writes).toHaveLength(1)
  })

  it('writes the pending Profile to the mirror without waiting for the debounce', () => {
    useStore.getState().actProfile({ type: 'setField', field: 'restSec', value: 120 })
    expect(writes).toEqual([])
    hide()
    expect(writes).toHaveLength(1)
    expect(writes[0].restSec).toBe(120)
  })
})
