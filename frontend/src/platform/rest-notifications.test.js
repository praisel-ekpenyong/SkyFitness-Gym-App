// @vitest-environment happy-dom
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { maybeRestNotification, requestRestNotificationPermission } from './rest-notifications.ts'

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

beforeEach(() => {
  setHidden(false)
  delete window.Notification
  delete window.navigator.serviceWorker
})

afterEach(() => {
  setHidden(false)
  delete window.Notification
  delete window.navigator.serviceWorker
  vi.clearAllMocks()
})

describe('rest notifications', () => {
  it('sends no notification while the app is on screen', async () => {
    const { made, FakeNotification } = fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => undefined) })
    await maybeRestNotification()
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
    expect(made).toEqual([])
  })

  it('notifies through the service worker registration when hidden', async () => {
    const { made } = fakeNotification('granted')
    const showNotification = vi.fn()
    setServiceWorker({ getRegistration: vi.fn(async () => ({ showNotification })) })
    setHidden(true)
    await maybeRestNotification()
    expect(showNotification).toHaveBeenCalledWith('Rest over — next set!', { body: 'Rest over — next set!' })
    expect(made).toEqual([])
  })

  it('falls back to a Notification when there is no service worker', async () => {
    const { made } = fakeNotification('granted')
    setHidden(true)
    await maybeRestNotification()
    expect(made).toEqual([{ title: 'Rest over — next set!', opts: { body: 'Rest over — next set!' } }])
  })

  it('falls back to a Notification when the registration has no showNotification', async () => {
    const { made } = fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => undefined) })
    setHidden(true)
    await maybeRestNotification()
    expect(made).toHaveLength(1)
  })

  it('asks permission when hidden and none has been decided', async () => {
    const { made, FakeNotification } = fakeNotification('granted')
    FakeNotification.permission = 'default'
    setHidden(true)
    await maybeRestNotification()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toHaveLength(1)
  })

  it('sends nothing when permission was denied', async () => {
    const { made, FakeNotification } = fakeNotification('denied')
    setHidden(true)
    await maybeRestNotification()
    expect(FakeNotification.requestPermission).not.toHaveBeenCalled()
    expect(made).toEqual([])
  })

  it('swallows a failing service-worker lookup', async () => {
    const { made } = fakeNotification('granted')
    setServiceWorker({ getRegistration: vi.fn(async () => { throw new Error('no sw') }) })
    setHidden(true)
    await expect(maybeRestNotification()).resolves.toBeUndefined()
    expect(made).toEqual([])
  })

  it('sends no notification when the browser has no Notification API', async () => {
    setHidden(true)
    await expect(maybeRestNotification()).resolves.toBeUndefined()
  })

  it('sends nothing when the permission request is refused', async () => {
    const { made, FakeNotification } = fakeNotification('default')
    FakeNotification.requestPermission = vi.fn(async () => 'denied')
    setHidden(true)
    await maybeRestNotification()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toEqual([])
  })

  it('sends no notification when requesting permission fails', async () => {
    const { made, FakeNotification } = fakeNotification('default')
    FakeNotification.requestPermission = vi.fn(async () => { throw new Error('denied by browser') })
    setHidden(true)
    await maybeRestNotification()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)
    expect(made).toEqual([])
  })

  it('shares one pending permission request between concurrent callers', async () => {
    const { FakeNotification } = fakeNotification('default')
    let resolveRequest
    FakeNotification.requestPermission = vi.fn(() => new Promise(r => { resolveRequest = r }))

    const first = requestRestNotificationPermission()
    const second = requestRestNotificationPermission()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(1)

    resolveRequest('granted')
    await expect(first).resolves.toBe(true)
    await expect(second).resolves.toBe(true)

    const third = requestRestNotificationPermission()
    expect(FakeNotification.requestPermission).toHaveBeenCalledTimes(2)

    resolveRequest('granted')
    await expect(third).resolves.toBe(true)
  })
})
