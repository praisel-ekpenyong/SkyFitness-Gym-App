// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.js'
import { useUI } from './useUI.js'
import { DEF } from '../lib/profile/index.js'
import { __setSinksForTests, __setLocalWriteForTests, flush, LOCAL_KEY } from '../platform/storage.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const active = id => ({ id, d: '2026-01-01', start: 1, routineId: null, entries: [{ id: 'bench', sets: [] }] })
const otherTabWrites = profile =>
  window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(profile) }))
const newer = active => ({ ...cloneDef(), active, _ts: Date.now() + 60_000 })

const TIMERS = {
  rest: { start: () => useUI.getState().startRest(90, () => false), running: () => useUI.getState().timer !== null },
  hold: { start: () => useUI.getState().startWork(30, 'Plank', () => {}, () => false), running: () => useUI.getState().work !== null }
}

beforeEach(() => {
  localStorage.clear()
  __setSinksForTests([{ id: 'fake', read: async () => null, write: () => {} }])
  __setLocalWriteForTests()
  useStore.getState().replaceState({ ...cloneDef(), active: active('w1') })
  flush()
})

afterEach(() => {
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  __setSinksForTests()
  __setLocalWriteForTests()
  flush()
})

describe.each(Object.entries(TIMERS))('the %s timer when another tab changes the Active workout', (_name, timer) => {
  beforeEach(() => timer.start())

  it('stops when the workout was discarded or finished', () => {
    otherTabWrites(newer(null))
    expect(timer.running()).toBe(false)
  })

  it('stops when a different workout is now active', () => {
    otherTabWrites(newer(active('w2')))
    expect(timer.running()).toBe(false)
  })

  it('keeps running when the same workout stays active', () => {
    otherTabWrites(newer(active('w1')))
    expect(timer.running()).toBe(true)
  })
})
