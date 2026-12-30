// @vitest-environment happy-dom
import * as fc from 'fast-check'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createStore } from './useStore.ts'
import { useUI } from './useUI.ts'
import { fakeIndexedDB } from '../test/fake-indexeddb.js'
import { LOCAL_KEY } from '../test/fake-storage.js'
import { failureInCI, failureOf } from '../test/properties.js'
import { freshProfile } from '../lib/profile/index.ts'

vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const NOW = new Date(2026, 10, 16, 12).getTime()
const HOUR = 3_600_000
const EVERY_RETRY_MS = 700
const SETTLED_MS = 1000
const FLUSHED_MS = 50
const SWITCHED = 'Loaded your newer log. Check your last change.'

const faults = fc.record({
  openFailures: fc.constantFrom(0, 1, 3, 6),
  failRead: fc.boolean(),
  failWrite: fc.boolean(),
  localFull: fc.boolean(),
})

const step = fc.oneof(
  { weight: 5, arbitrary: fc.record({ do: fc.constant('change') }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constant('wait') }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constant('fail'), faults }) },
  { weight: 4, arbitrary: fc.record({ do: fc.constantFrom('reopen', 'reopen', 'crash') }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('loseLocalStorage') }) },
  { weight: 2, arbitrary: fc.record({ do: fc.constant('recover') }) },
  { weight: 3, arbitrary: fc.record({ do: fc.constantFrom('restore', 'startEmpty', 'openTab', 'switchTab', 'closeConnection') }) },
  { weight: 1, arbitrary: fc.record({ do: fc.constant('moveClock'), hours: fc.integer({ min: -48, max: 48 }) }) },
)

const shownBy = tab => Number(tab.store.getState().S.displayName) || 0
const warns = tab => tab.store.getState().storageHealth !== 'ok' || tab.store.getState().unreadableLog

function device(damage) {
  const idb = fakeIndexedDB()
  let tabs = []
  let visible
  let changes = 0
  let localFull = false
  let keptInBoth = 0
  let keptInLocal = 0
  let foundAtOpening = 0

  const newestStored = () => {
    const local = JSON.parse(localStorage.getItem(LOCAL_KEY) ?? 'null')
    return Math.max(local?._ts ?? 0, idb.records.get('state')?._ts ?? 0)
  }

  const localWrite = from => (key, value) => {
    if (localFull) throw new DOMException('The quota has been exceeded', 'QuotaExceededError')
    localStorage.setItem(key, value)
    for (const tab of tabs) if (tab !== from) tab.hear(new StorageEvent('storage', { key, newValue: value }))
  }

  async function open() {
    foundAtOpening = newestStored()
    vi.resetModules()
    const { createStorage } = await import('../platform/storage.ts')
    const tab = { unsettled: 0 }
    tab.storage = damage(createStorage({ localWrite: (key, value) => localWrite(tab)(key, value) }))
    const onWindow = vi.spyOn(window, 'addEventListener').mockImplementation((type, listener) => { if (type === 'storage') tab.hear = listener })
    const onDocument = vi.spyOn(document, 'addEventListener').mockImplementation((type, listener) => { if (type === 'visibilitychange') tab.visibilityChanged = listener })
    tab.store = createStore(tab.storage)
    onWindow.mockRestore()
    onDocument.mockRestore()
    tabs.push(tab)
    visible = tab
    const booting = tab.store.getState().boot()
    await vi.advanceTimersByTimeAsync(EVERY_RETRY_MS)
    await booting
  }

  async function settle(ms = SETTLED_MS) {
    useUI.setState({ toastMsg: '' })
    await vi.advanceTimersByTimeAsync(ms)
    if (!visible.unsettled) return
    const switched = shownBy(visible) !== visible.unsettled
    if (switched && useUI.getState().toastMsg !== SWITCHED) throw new Error(`Sky dropped change ${visible.unsettled} with no warning`)
    if (switched || warns(visible)) keptInLocal = keptInBoth
    else keptInBoth = keptInLocal = visible.unsettled
    visible.unsettled = 0
  }

  async function hide() {
    const visibility = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('hidden')
    visible.visibilityChanged()
    visibility.mockRestore()
    await settle(FLUSHED_MS)
  }

  function dropTimers() {
    const now = Date.now()
    vi.clearAllTimers()
    vi.setSystemTime(now)
  }

  function close(closed = [visible]) {
    dropTimers()
    tabs = tabs.filter(tab => !closed.includes(tab))
  }

  function saved() {
    foundAtOpening = 0
    visible.unsettled = changes
    if (!warns(visible)) keptInLocal = changes
  }

  const steps = {
    change() {
      if (visible.store.getState().unreadableLog) return
      visible.store.getState().actProfile({ type: 'setField', field: 'displayName', value: String(++changes) })
      saved()
    },
    restore() {
      if (visible.store.getState().unreadableLog) return
      visible.store.getState().replaceState({ ...freshProfile(), displayName: String(++changes) })
      saved()
    },
    startEmpty() {
      if (!visible.store.getState().unreadableLog) return
      visible.store.getState().startEmpty()
      keptInBoth = keptInLocal = 0
    },
    wait: () => settle(),
    async reopen() { await hide(); close(); await open() },
    async crash() { close(); await open() },
    async openTab() { await hide(); await open() },
    async switchTab() { await hide(); visible = tabs[(tabs.indexOf(visible) + 1) % tabs.length] },
    closeConnection() { idb.closeConnections() },
    async loseLocalStorage() {
      await hide()
      close(tabs)
      localStorage.clear()
      keptInLocal = keptInBoth
      await open()
    },
    moveClock({ hours }) { vi.setSystemTime(Date.now() + hours * HOUR) },
    fail({ faults }) { idb.setFaults(faults); localFull = faults.localFull },
    recover() { idb.setFaults({}); localFull = false },
  }

  const check = when => {
    if (newestStored() < foundAtOpening) throw new Error(`${when}: opening Sky wrote over the newest log`)
    const kept = Math.max(keptInBoth, keptInLocal)
    for (const tab of tabs) {
      if (!warns(tab) && shownBy(tab) < kept) throw new Error(`${when}: Sky kept change ${kept}, but shows change ${shownBy(tab)} with no warning`)
    }
  }

  return {
    open,
    async take(one) { await steps[one.do](one); check(JSON.stringify(one)) },
    async finish() {
      await hide()
      steps.recover()
      close(tabs)
      await open()
      await settle()
      if (warns(visible)) throw new Error('Sky still warns after storage works again')
      check('after storage works again')
    },
  }
}

const keepsSavedChanges = (damage = storage => storage) => fc.asyncProperty(fc.array(step, { minLength: 10, maxLength: 30 }), async steps => {
  localStorage.clear()
  vi.setSystemTime(NOW)
  const sky = device(damage)
  await sky.open()
  for (const one of steps) await sky.take(one)
  await sky.finish()
})

const ignoresUnreadableCopies = storage => ({ ...storage, load: async args => ({ ...await storage.load(args), unreadable: false }) })

beforeEach(() => { vi.useFakeTimers() })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('a change Sky saved without a warning', () => {
  it('is still there after storage fails, tabs open and close, and the clock moves', async () => {
    expect(await failureOf(keepsSavedChanges())).toBeNull()
  })

  it('is reported lost when a copy that could not be read counts as empty', async () => {
    expect(await failureInCI(keepsSavedChanges(ignoresUnreadableCopies))).toContain('with no warning')
  })
})
