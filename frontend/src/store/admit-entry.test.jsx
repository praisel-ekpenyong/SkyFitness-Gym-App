// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore, appStorage } from './useStore.js'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { DEF } from '../lib/profile/index.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))

function legacyProfile(ts) {
  return {
    _ts: ts,
    unit: 'kg',
    workouts: [{
      id: 'w-legacy', date: '2026-01-01', start: 1, end: 2, name: 'Push',
      entries: [{
        id: '0025',
        sets: [
          { warmup: true, weight: 40, r: 5, done: true },
          { weight: 60, r: 5, done: true },
        ],
      }],
    }],
  }
}

const firstSet = () => useStore.getState().S.workouts[0].entries[0].sets[0]

beforeEach(() => {
  localStorage.clear()
  useStore.getState().replaceState(cloneDef())
  useStore.setState({ ready: false })
  appStorage.flush()
})

afterEach(() => {
  appStorage.flush()
})

describe('a Profile entering the store runs admit', () => {
  it('upgrades a legacy warm-up shape on boot', async () => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify(legacyProfile(Date.now() + 60_000)))

    await useStore.getState().boot()

    expect(firstSet()).toEqual({ weight: 40, r: 5, done: true, phase: 'warmup' })
    expect(firstSet().warmup).toBeUndefined()
  })

  it('upgrades a legacy warm-up shape written by another tab', () => {
    useStore.setState({ S: { ...cloneDef(), _ts: 1 } })

    window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: JSON.stringify(legacyProfile(2)) }))

    expect(firstSet()).toEqual({ weight: 40, r: 5, done: true, phase: 'warmup' })
    expect(firstSet().warmup).toBeUndefined()
  })
})
