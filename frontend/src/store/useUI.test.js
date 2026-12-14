// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))

const load = async () => (await import('./useUI.js')).useUI
const sound = async () => await import('../platform/sound.js')

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, value: hidden })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: hidden ? 'hidden' : 'visible' })
}

function fakeNotification(permission) {
  const made = []
  class FakeNotification {
    constructor(title, opts) { made.push({ title, opts }) }
  }
  FakeNotification.permission = permission
  FakeNotification.requestPermission = vi.fn(async () => permission)
  window.Notification = FakeNotification
  return { made, FakeNotification }
}

function setServiceWorker(reg) {
  Object.defineProperty(window.navigator, 'serviceWorker', { configurable: true, value: reg })
}

beforeEach(async () => {
  vi.useFakeTimers()
  const useUI = await load()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  setHidden(false)
  delete window.Notification
  delete window.navigator.serviceWorker
})

afterEach(async () => {
  const useUI = await load()
  useUI.getState().stopRest()
  useUI.getState().stopWork()
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  setHidden(false)
  delete window.Notification
  delete window.navigator.serviceWorker
  vi.clearAllMocks()
  vi.useRealTimers()
})

describe('useUI rest timer', () => {
  it('ticks down to zero without throwing and announces the end of rest', async () => {
    const { useUI } = await import('./useUI.js')
    const ui = useUI.getState()
    ui.startRest(1, () => true)
    expect(() => vi.advanceTimersByTime(1100)).not.toThrow()
    expect(useUI.getState().timer).toBeNull()
  })

  it('warns at three seconds left with the live sound setting, then completes', async () => {
    const { useUI } = await import('./useUI.js')
    const { playTimerComplete, playTimerWarning } = await sound()

    useUI.getState().startRest(5, () => false)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(4)
    expect(playTimerWarning).not.toHaveBeenCalled()

    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(3)
    expect(playTimerWarning).toHaveBeenCalledWith(false)

    vi.advanceTimersByTime(3000)
    expect(playTimerComplete).toHaveBeenCalledWith(false)
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
    expect(useUI.getState().timer).toBeNull()
  })

  it('ignores a visibility tick within the same second', async () => {
    const { useUI } = await import('./useUI.js')
    useUI.getState().startRest(10, () => true)
    const before = useUI.getState().timer

    document.dispatchEvent(new Event('visibilitychange'))

    expect(useUI.getState().timer).toBe(before)
  })

  it('finishes work timer early with vibration and elapsed time', async () => {
    const { useUI } = await import('./useUI.js')
    const ui = useUI.getState()
    const onDone = vi.fn()

    ui.startWork(45, 'Plank', onDone, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 45, total: 45, label: 'Plank' }))

    vi.advanceTimersByTime(10000)
    expect(useUI.getState().work?.left).toBe(35)

    ui.finishWorkEarly()

    const { vibrate } = await sound()
    expect(vibrate).toHaveBeenCalledWith(30)
    expect(onDone).toHaveBeenCalledWith(10)
    expect(useUI.getState().work).toBeNull()
  })

  it('refuses a timer without a live sound setting, so mute cannot be ignored', async () => {
    const { useUI } = await import('./useUI.js')
    expect(() => useUI.getState().startRest(60)).toThrow(/soundOn/)
    expect(() => useUI.getState().startWork(30, 'Plank', () => {})).toThrow(/soundOn/)
    expect(useUI.getState().timer).toBeNull()
  })
})

describe('useUI sheets and toast', () => {
  it('stacks sheets, locks only the locked one, and closes by id, handle or all', async () => {
    const useUI = await load()
    const renderA = () => null
    const renderB = () => null
    const a = useUI.getState().openSheet(renderA)
    const b = useUI.getState().openSheet(renderB, { kind: 'alertdialog', locked: true, label: 'Confirm' })

    expect(useUI.getState().sheets.map(s => [s.id, s.kind, s.locked, s.label])).toEqual([
      [a.id, 'sheet', false, undefined],
      [b.id, 'alertdialog', true, 'Confirm'],
    ])
    expect(useUI.getState().sheets[0].render).toBe(renderA)

    a.lock(true)
    expect(useUI.getState().sheets.map(s => s.locked)).toEqual([true, true])
    b.lock(false)
    expect(useUI.getState().sheets.map(s => s.locked)).toEqual([true, false])

    a.close()
    expect(useUI.getState().sheets.map(s => s.id)).toEqual([b.id])

    const c = useUI.getState().openSheet(renderA)
    useUI.getState().closeSheet(b.id)
    expect(useUI.getState().sheets.map(s => s.id)).toEqual([c.id])

    useUI.getState().closeAll()
    expect(useUI.getState().sheets).toEqual([])
  })

  it('starts with no sheets, no toast and no timers', async () => {
    vi.resetModules()
    const fresh = (await import('./useUI.js')).useUI
    expect(fresh.getState().sheets).toEqual([])
    expect(fresh.getState().toastMsg).toBe('')
    expect(fresh.getState().timer).toBeNull()
    expect(fresh.getState().work).toBeNull()
  })

  it('shows a toast and clears it after 2.2 seconds, restarting the clock on a new toast', async () => {
    const useUI = await load()
    useUI.getState().toast('First')
    vi.advanceTimersByTime(2199)
    expect(useUI.getState().toastMsg).toBe('First')
    vi.advanceTimersByTime(1)
    expect(useUI.getState().toastMsg).toBe('')

    useUI.getState().toast('Second')
    vi.advanceTimersByTime(2000)
    useUI.getState().toast('Third')
    vi.advanceTimersByTime(200)
    expect(useUI.getState().toastMsg).toBe('Third')
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().toastMsg).toBe('')
  })
})

describe('useUI rest extension and stopping', () => {
  it('extends the running rest by the added seconds', async () => {
    const useUI = await load()
    useUI.getState().startRest(10, () => true)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer).toEqual(expect.objectContaining({ left: 9, total: 10 }))

    useUI.getState().addRest(5)
    expect(useUI.getState().timer).toEqual(expect.objectContaining({ left: 14, total: 15 }))

    vi.advanceTimersByTime(1000)
    expect(useUI.getState().timer.left).toBe(13)
  })

  it('ends the rest when extension brings it to zero, and ignores extension with no rest', async () => {
    const useUI = await load()
    useUI.getState().addRest(5)
    expect(useUI.getState().timer).toBeNull()

    useUI.getState().startRest(10, () => true)
    useUI.getState().addRest(-10)
    expect(useUI.getState().timer).toBeNull()
    vi.advanceTimersByTime(2000)
    expect(useUI.getState().timer).toBeNull()
  })

  it('stopping rest leaves no ticking timer behind', async () => {
    const useUI = await load()
    const { playTimerComplete } = await sound()
    useUI.getState().startRest(2, () => true)
    useUI.getState().stopRest()
    vi.advanceTimersByTime(5000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().timer).toBeNull()
    expect(playTimerComplete).not.toHaveBeenCalled()
  })
})

describe('useUI work timer', () => {
  it('warns near the end and calls onDone with the total when it completes', async () => {
    const useUI = await load()
    const { playTimerComplete, playTimerWarning } = await sound()
    const onDone = vi.fn()

    useUI.getState().startWork(3, 'Hold', onDone, () => false)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().work.left).toBe(2)
    expect(playTimerWarning).toHaveBeenCalledWith(false)

    vi.advanceTimersByTime(2000)
    expect(playTimerComplete).toHaveBeenCalledWith(false)
    expect(onDone).toHaveBeenCalledWith(3)
    expect(useUI.getState().work).toBeNull()
  })

  it('warns when the hold reaches three seconds left', async () => {
    const useUI = await load()
    const { playTimerWarning } = await sound()
    useUI.getState().startWork(4, 'Hold', () => {}, () => true)
    vi.advanceTimersByTime(1000)
    expect(useUI.getState().work.left).toBe(3)
    expect(playTimerWarning).toHaveBeenCalledWith(true)
  })

  it('ticks the hold on visibility change and ignores a same-second tick', async () => {
    const useUI = await load()
    useUI.getState().startWork(10, 'Hold', () => {}, () => true)
    const before = useUI.getState().work
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().work).toBe(before)

    vi.setSystemTime(Date.now() + 2000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().work.left).toBe(8)
  })

  it('completing a hold with no onDone callback just stops it', async () => {
    const useUI = await load()
    useUI.getState().startWork(1, 'Hold', undefined, () => true)
    expect(() => vi.advanceTimersByTime(1000)).not.toThrow()
    expect(useUI.getState().work).toBeNull()
  })

  it('rounds the hold length and never starts a zero-length hold', async () => {
    const useUI = await load()
    useUI.getState().startWork(2.6, 'Hold', () => {}, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 3, total: 3 }))

    useUI.getState().startWork(0, 'Hold', () => {}, () => true)
    expect(useUI.getState().work).toEqual(expect.objectContaining({ left: 1, total: 1 }))
  })

  it('finishing early with no running hold does nothing', async () => {
    const useUI = await load()
    expect(() => useUI.getState().finishWorkEarly()).not.toThrow()
    expect(useUI.getState().work).toBeNull()
  })

  it('finishing early without an onDone callback just stops the hold', async () => {
    const useUI = await load()
    const { vibrate } = await sound()
    useUI.getState().startWork(5, 'Hold', undefined, () => true)
    vi.advanceTimersByTime(2000)
    expect(() => useUI.getState().finishWorkEarly()).not.toThrow()
    expect(vibrate).toHaveBeenCalledWith(30)
    expect(useUI.getState().work).toBeNull()
  })

  it('a stopped hold never calls its onDone', async () => {
    const useUI = await load()
    const onDone = vi.fn()
    useUI.getState().startWork(2, 'Hold', onDone, () => true)
    useUI.getState().stopWork()
    vi.advanceTimersByTime(5000)
    useUI.getState().finishWorkEarly()
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().work).toBeNull()
  })
})

describe('useUI rest notifications', () => {
  const finishRest = async () => {
    const useUI = await load()
    useUI.getState().startRest(1, () => true)
    vi.advanceTimersByTime(1000)
    await vi.advanceTimersByTimeAsync(0)
    for (let i = 0; i < 10; i++) await Promise.resolve()
    return useUI
  }

  it('sends no notification while the app is on screen', async () => {
    const { made, FakeNotification } = fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => undefined) })
    const useUI = await finishRest()
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
    expect(made).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
  })

  it('notifies through the service worker registration when hidden', async () => {
    const { made } = fakeNotification('granted')
    const showNotification = vi.fn()
    setServiceWorker({ getRegistration: vi.fn(async () => ({ showNotification })) })
    setHidden(true)
    await finishRest()
    expect(showNotification).toHaveBeenCalledWith('Rest over — next set!', { body: 'Rest over — next set!' })
    expect(made).toEqual([])
  })

  it('falls back to a Notification when there is no service worker', async () => {
    const { made } = fakeNotification('granted')
    setHidden(true)
    await finishRest()
    expect(made).toEqual([{ title: 'Rest over — next set!', opts: { body: 'Rest over — next set!' } }])
  })

  it('falls back to a Notification when the registration has no showNotification', async () => {
    const { made } = fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => undefined) })
    setHidden(true)
    await finishRest()
    expect(made).toHaveLength(1)
  })

  it('asks permission when hidden and none has been decided', async () => {
    const { made, FakeNotification } = fakeNotification('granted')
    FakeNotification.permission = 'default'
    setHidden(true)
    await finishRest()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toHaveLength(1)
  })

  it('sends nothing when permission was denied', async () => {
    const { made, FakeNotification } = fakeNotification('denied')
    setHidden(true)
    await finishRest()
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
    expect(made).toEqual([])
  })

  it('swallows a failing service-worker lookup instead of breaking the rest end', async () => {
    fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => { throw new Error('no sw') }) })
    setHidden(true)
    const useUI = await finishRest()
    expect(useUI.getState().timer).toBeNull()
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
  })

  it('shares one pending permission request between rest starts', async () => {
    const useUI = await load()
    const { FakeNotification } = fakeNotification('default')
    let resolveRequest
    FakeNotification.requestPermission = vi.fn(() => new Promise(r => { resolveRequest = r }))

    useUI.getState().startRest(30, () => true)
    useUI.getState().startRest(30, () => true)
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)

    resolveRequest('granted')
    for (let i = 0; i < 10; i++) await Promise.resolve()

    useUI.getState().startRest(30, () => true)
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(2)

    resolveRequest('granted')
    for (let i = 0; i < 10; i++) await Promise.resolve()
  })

  it('ticks on visibility change even between interval beats', async () => {
    const useUI = await load()
    useUI.getState().startRest(10, () => true)
    vi.setSystemTime(Date.now() + 3000)
    document.dispatchEvent(new Event('visibilitychange'))
    expect(useUI.getState().timer.left).toBe(7)
  })

  it('sends no notification when the browser has no Notification API', async () => {
    setHidden(true)
    const useUI = await finishRest()
    expect(useUI.getState().timer).toBeNull()
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
  })

  it('sends nothing when the permission request is refused', async () => {
    const { made, FakeNotification } = fakeNotification('default')
    FakeNotification.requestPermission = vi.fn(async () => 'denied')
    setHidden(true)
    const useUI = await finishRest()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
  })

  it('sends no notification when requesting permission fails', async () => {
    const { made, FakeNotification } = fakeNotification('default')
    FakeNotification.requestPermission = vi.fn(async () => { throw new Error('denied by browser') })
    setHidden(true)
    const useUI = await finishRest()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toEqual([])
    expect(useUI.getState().toastMsg).toBe('Rest over — next set!')
  })
})
