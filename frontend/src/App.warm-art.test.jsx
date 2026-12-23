// @vitest-environment happy-dom
import React, { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { useStore } from './store/useStore.ts'

vi.mock('./platform/mobile.ts', async orig => (await import('./test/platform-mocks.js')).mockMobile(await orig()))

let idle
let root
let container
let fetchStub
let onlineDescriptor
let serviceWorkerDescriptor

const WARM_ID = '0001'
const ART_URLS = [
  'media/images/0001-2gPfomN.jpg',
  'media/videos/0001-2gPfomN.gif',
]

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  fetchStub = vi.fn(async () => ({}))
  vi.stubGlobal('fetch', fetchStub)
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] })
  idle = []
  window.requestIdleCallback = vi.fn(cb => idle.push(cb))
  window.cancelIdleCallback = vi.fn()
  onlineDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'onLine')
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, value: true })
  serviceWorkerDescriptor = Object.getOwnPropertyDescriptor(window.navigator, 'serviceWorker')
  Object.defineProperty(window.navigator, 'serviceWorker', { configurable: true, value: { controller: {} } })
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  delete window.requestIdleCallback
  delete window.cancelIdleCallback
  if (onlineDescriptor) Object.defineProperty(window.navigator, 'onLine', onlineDescriptor)
  else delete window.navigator.onLine
  if (serviceWorkerDescriptor) Object.defineProperty(window.navigator, 'serviceWorker', serviceWorkerDescriptor)
  else delete window.navigator.serviceWorker
  vi.useRealTimers()
  vi.unstubAllGlobals()
  vi.clearAllMocks()
})

const settle = () => act(async () => {
  await vi.advanceTimersByTimeAsync(60_000)
  await vi.dynamicImportSettled()
})

const renderApp = async () => {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(React.createElement(App)) })
  await act(async () => {
    await vi.dynamicImportSettled()
    for (let i = 0; i < 20; i++) await Promise.resolve()
  })
}

const planPush = async () => {
  const S = useStore.getState().S
  const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(day => [day, 'push']))
  await act(async () => {
    useStore.setState({
      S: {
        ...S,
        routines: [{ id: 'push', name: 'Push', ex: [{ id: WARM_ID }] }],
        week,
        dayPlan: {},
        active: null,
      },
    })
  })
}

describe('warming exercise art without an idle callback', () => {
  it('falls back to a three-second timer, and cancels it on unmount', async () => {
    delete window.requestIdleCallback
    delete window.cancelIdleCallback
    await renderApp()
    await planPush()

    expect(fetchStub).not.toHaveBeenCalled()
    await act(async () => {
      await vi.advanceTimersByTimeAsync(2999)
      await vi.dynamicImportSettled()
    })
    expect(fetchStub).not.toHaveBeenCalled()

    await act(async () => { await vi.advanceTimersByTimeAsync(1) })
    await settle()
    expect(fetchStub.mock.calls.map(([url]) => url)).toEqual(ART_URLS)

    fetchStub.mockClear()
    await act(async () => { root.unmount() })
    root = null
    container.remove()
    container = null
    await renderApp()
    await planPush()
    await act(async () => { root.unmount() })
    root = null
    await settle()
    expect(fetchStub).not.toHaveBeenCalled()
  })
})

describe('warming exercise art while the Profile is not ready', () => {
  it('schedules no idle warm-up until the Profile is ready', async () => {
    await renderApp()
    await planPush()
    await settle()
    const scheduled = idle.length
    expect(scheduled).toBeGreaterThan(0)

    await act(async () => { useStore.setState({ ready: false }) })
    await act(async () => {
      for (let i = 0; i < 20; i++) await Promise.resolve()
    })
    expect(idle.length).toBe(scheduled)
    expect(fetchStub).not.toHaveBeenCalled()
  })
})

describe('warming exercise art', () => {
  it('requests the planned exercise art only once the browser is idle', async () => {
    container = document.createElement('div')
    document.body.appendChild(container)
    root = createRoot(container)
    await act(async () => { root.render(React.createElement(App)) })
    await settle()

    const S = useStore.getState().S
    const week = Object.fromEntries([0, 1, 2, 3, 4, 5, 6].map(day => [day, 'push']))
    await act(async () => {
      useStore.setState({
        S: {
          ...S,
          routines: [{ id: 'push', name: 'Push', ex: [{ id: WARM_ID }] }],
          week,
          dayPlan: {},
          active: null,
        },
      })
    })

    expect(fetchStub).not.toHaveBeenCalled()

    await act(async () => { idle.splice(0).forEach(cb => cb()) })
    await settle()

    expect(fetchStub.mock.calls.map(([url]) => url)).toEqual(ART_URLS)
  })
})
