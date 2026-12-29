// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, appStorage } from './useStore.ts'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { useUI } from './useUI.ts'
import { DEF } from '../lib/profile/index.ts'

vi.mock('../platform/sound.ts', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const active = id => ({ id, date: '2026-01-01', start: 1, routineId: null, entries: [{ id: 'bench', sets: [] }] })
const otherTabWrites = profile =>
  window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(profile) }))
const newer = active => ({ ...cloneDef(), active, _ts: useStore.getState().S._ts + 60_000 })

const TIMERS = {
  rest: { start: () => useUI.getState().startRest(90, () => false), running: () => useUI.getState().timer !== null },
  hold: { start: () => useUI.getState().startWork(30, 'Plank', () => {}, () => false), running: () => useUI.getState().work !== null }
}

beforeEach(() => {
  localStorage.clear()
  useStore.getState().replaceState({ ...cloneDef(), active: active('w1') })
  appStorage.flush()
})

afterEach(() => {
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  appStorage.flush()
})

describe('another tab starts a workout where this tab had none', () => {
  it('adopts it without stopping a manually running rest', () => {
    useStore.setState({ S: { ...useStore.getState().S, active: null } })
    useUI.getState().startRest(90, () => false)
    otherTabWrites(newer(active('w2')))
    expect(useStore.getState().S.active?.id).toBe('w2')
    expect(useUI.getState().timer).not.toBeNull()
  })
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
