// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.ts'
import { fakeStorage, LOCAL_KEY } from '../test/fake-storage.js'
import { DEF } from '../lib/profile/index.ts'

vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const NOW = new Date(2026, 10, 16, 12).getTime()
const HOUR = 3_600_000

const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const stored = () => JSON.parse(localStorage.getItem(LOCAL_KEY))

const otherTabsHear = () =>
  window.dispatchEvent(new StorageEvent('storage', { key: LOCAL_KEY, newValue: localStorage.getItem(LOCAL_KEY) }))

function openTab() {
  const { storage } = fakeStorage()
  const tab = createStore(storage)
  const change = (field, value) => {
    tab.getState().actProfile({ type: 'setField', field, value })
    otherTabsHear()
  }
  const replace = profile => {
    tab.getState().replaceState(profile)
    otherTabsHear()
  }
  return { tab, storage, change, replace }
}

function twoTabsThenTheClockGoesBack() {
  const ahead = openTab()
  const behind = openTab()
  vi.setSystemTime(NOW + HOUR)
  ahead.change('displayName', 'Ahead')
  expect(ahead.tab.getState().S._ts).toBe(NOW + HOUR)
  vi.setSystemTime(NOW)
  return { ahead, behind }
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] })
  vi.setSystemTime(NOW)
  localStorage.clear()
})

afterEach(() => {
  vi.useRealTimers()
})

describe('the last change wins when the clock is set back', () => {
  it('a change made in one tab is adopted by the other, whose next save keeps it', () => {
    const { ahead, behind } = twoTabsThenTheClockGoesBack()

    behind.change('restSec', 120)
    expect(ahead.tab.getState().S.restSec).toBe(120)

    ahead.change('displayName', 'Next')
    expect(stored()).toMatchObject({ restSec: 120, displayName: 'Next' })
  })

  it('a restored Backup with an old stamp of its own is adopted', () => {
    const { ahead, behind } = twoTabsThenTheClockGoesBack()

    behind.replace({ ...cloneDef(), _ts: 5, restSec: 150 })

    expect(ahead.tab.getState().S.restSec).toBe(150)
  })

  it('a reset is adopted', () => {
    const { ahead, behind } = twoTabsThenTheClockGoesBack()

    behind.replace(cloneDef())

    expect(ahead.tab.getState().S.displayName).toBe(DEF.displayName)
    expect(ahead.tab.getState().S._ts).toBeGreaterThan(NOW + HOUR)
  })

  it('boot stamps what it changes later than the Profile it adopted', async () => {
    const adopted = { ...cloneDef(), _ts: NOW + HOUR, reminder: { on: true, time: '18:00', tz: 'Somewhere/Else' } }
    localStorage.setItem(LOCAL_KEY, JSON.stringify(adopted))
    const { tab, storage } = openTab()

    await tab.getState().boot()
    storage.flush()

    expect(stored().reminder.tz).not.toBe('Somewhere/Else')
    expect(stored()._ts).toBeGreaterThan(NOW + HOUR)
  })
})

describe('a damaged stored stamp', () => {
  it.each([1e300, 'Infinity', Number.MAX_SAFE_INTEGER])('%s does not stick to later saves', async damaged => {
    localStorage.setItem(LOCAL_KEY, JSON.stringify({ ...cloneDef(), _ts: damaged }))
    const { tab, change } = openTab()
    await tab.getState().boot()

    change('restSec', 120)

    expect(stored()._ts).toBe(NOW)
  })
})

describe('with a normal clock', () => {
  it('a save is stamped with the current time', () => {
    const { change, replace } = openTab()

    change('restSec', 120)
    expect(stored()._ts).toBe(NOW)

    vi.setSystemTime(NOW + 1000)
    replace(cloneDef())
    expect(stored()._ts).toBe(NOW + 1000)
  })
})
