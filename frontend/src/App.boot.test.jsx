// @vitest-environment happy-dom
import React, { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { useStore } from './store/useStore.ts'
import { seedProfile } from './test/seed-profile.js'
import { nav } from './platform/nav.ts'
import { useWakeLock } from './platform/wakelock.ts'

vi.mock('./platform/sound.ts', async orig => (await import('./test/platform-mocks.js')).mockSound(await orig()))
vi.mock('./platform/mobile.ts', async orig => (await import('./test/platform-mocks.js')).mockMobile(await orig()))
vi.mock('./platform/wakelock.ts', async orig => (await import('./test/platform-mocks.js')).stubPlatformModule(await orig()))
beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  globalThis.fetch = vi.fn(() => Promise.reject(new Error('network disabled in tests')))
})

let root
let container

async function boot() {
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(React.createElement(App)) })
  await act(async () => { await new Promise(r => setTimeout(r, 0)) })
  await act(async () => { await new Promise(r => setTimeout(r, 50)) })
}

let metaTheme

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  if (container) container.remove()
  root = null
  container = null
  window.location.hash = ''
  document.body.setAttribute('class', '')
  metaTheme?.remove()
  metaTheme = null
  useStore.setState({ ready: true, newerProfile: false, storageHealth: 'ok' })
  vi.restoreAllMocks()
})

const screen = () => within(container)
const bodyClass = () => document.body.getAttribute('class') ?? ''

describe('boot lands straight in an empty Sky log', () => {
  it('mounts the main UI with no login screen, no seed and no server calls', async () => {
    await boot()

    expect(document.querySelector('#tabbar')).toBeTruthy()
    const text = document.body.textContent
    expect(text).toContain('Home')
    expect(text).toContain('Stats')

    expect(text).not.toContain('Sign in with passkey')
    expect(text).not.toContain('Continue without account')
    expect(text).not.toContain('Create new profile')

    expect(useStore.getState().S.workouts).toHaveLength(0)
    expect(useStore.getState().S.routines).toHaveLength(0)

    expect(fetch).not.toHaveBeenCalled()
  })

  it('paints the page in the Profile\'s theme and repaints when the lifter switches it', async () => {
    await boot()
    expect(document.documentElement.dataset.theme).toBe('dark')

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'theme', value: 'light' }) })
    expect(document.documentElement.dataset.theme).toBe('light')

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'theme', value: 'dark' }) })
    expect(document.documentElement.dataset.theme).toBe('dark')
  })

  it('paints a known accent and falls back to lime for an unknown one', async () => {
    await boot()
    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'accent', value: 'sky' }) })
    expect(document.documentElement.dataset.accent).toBe('sky')

    await act(async () => { seedProfile(s => { s.accent = 'bogus' }) })
    expect(document.documentElement.dataset.accent).toBe('lime')

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'accent', value: 'lime' }) })
    expect(document.documentElement.dataset.accent).toBe('lime')
  })

  it('sets the browser chrome colour from the theme', async () => {
    metaTheme = document.createElement('meta')
    metaTheme.setAttribute('name', 'theme-color')
    document.head.appendChild(metaTheme)

    await boot()
    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'theme', value: 'dark' }) })
    expect(metaTheme.content).toBe('#0a0a09')

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'theme', value: 'light' }) })
    expect(metaTheme.content).toBe('#f3f3f0')

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'theme', value: 'dark' }) })
    expect(metaTheme.content).toBe('#0a0a09')
  })

  it('shows a boot splash, without the main navigation, until the Profile is ready', async () => {
    await boot()
    expect(screen().getByRole('navigation', { name: 'Main' })).toBeTruthy()

    await act(async () => { useStore.setState({ ready: false }) })
    expect(screen().queryByRole('navigation', { name: 'Main' })).toBeNull()
    expect(screen().queryByRole('button', { name: 'Home' })).toBeNull()

    await act(async () => { useStore.setState({ ready: true }) })
    expect(screen().getByRole('navigation', { name: 'Main' })).toBeTruthy()
  })

  it('refuses a newer Profile behind an alert whose Reload key reloads the page', async () => {
    vi.spyOn(location, 'reload').mockImplementation(() => {})
    await boot()

    await act(async () => { useStore.setState({ newerProfile: true }) })
    expect(screen().getByRole('alert').textContent).toContain('Sky has been updated')
    expect(screen().getByRole('alert').textContent).toContain('newer version of Sky')
    expect(screen().queryByRole('navigation', { name: 'Main' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Reload Sky' }))
    expect(location.reload).toHaveBeenCalledTimes(1)
  })

  it('says when the log cannot be read, and starts empty only after a second yes', async () => {
    await boot()
    await act(async () => { useStore.setState({ unreadableLog: true }) })
    expect(screen().getByRole('alert').textContent).toContain('Sky can’t read your log')
    expect(screen().queryByRole('navigation', { name: 'Main' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Start with an empty log' }))
    const ask = await screen().findByRole('alertdialog', { name: 'Start with an empty log?' })
    expect(useStore.getState().unreadableLog).toBe(true)

    await act(async () => { fireEvent.click(within(ask).getByRole('button', { name: 'Start empty' })) })
    expect(useStore.getState().unreadableLog).toBe(false)
    expect(screen().getByRole('navigation', { name: 'Main' })).toBeTruthy()
  })

  it('marks the body while a workout is active, and focused on the workout screen', async () => {
    await boot()
    await act(async () => { useStore.getState().act({ type: 'begin', routineId: null, bw: null }) })
    expect(bodyClass(), 'the running workout is shown only by this body class').toContain('active-session')
    expect(bodyClass(), 'away from the workout screen there is no focused-session class').not.toContain('focus-session')

    fireEvent.click(screen().getByRole('button', { name: 'Resume' }))
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(bodyClass(), 'on the workout screen the focused-session class hides the chrome').toContain('focus-session')

    await act(async () => { useStore.getState().act({ type: 'discard' }) })
    expect(bodyClass(), 'ending the workout removes the active-session class').not.toContain('active-session')
    expect(bodyClass(), 'ending the workout removes the focused-session class').not.toContain('focus-session')
  })

  it('registers platform navigation, scrolls to the top on route change, and sets the page language', async () => {
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
    await boot()
    expect(document.documentElement.lang).toBe('en')

    scrollTo.mockClear()
    fireEvent.click(screen().getByRole('button', { name: 'Stats' }))
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(window.location.hash).toContain('/stats')
    expect(scrollTo).toHaveBeenCalledWith(0, 0)

    await act(async () => { nav('/home') })
    expect(window.location.hash).toContain('/home')
    expect(screen().getByRole('button', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
  })

  it('asks for the wake lock only while a workout runs and keeping awake is on', async () => {
    await boot()
    const lastAsk = () => useWakeLock.mock.calls.at(-1)?.[0]

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'keepAwake', value: true }) })
    expect(lastAsk(), 'no workout, no wake lock').toBe(false)

    await act(async () => { useStore.getState().act({ type: 'begin', routineId: null, bw: null }) })
    expect(lastAsk(), 'a running workout asks to keep the screen awake').toBe(true)

    await act(async () => { useStore.getState().actProfile({ type: 'setField', field: 'keepAwake', value: false }) })
    expect(lastAsk(), 'keeping awake switched off overrides the running workout').toBe(false)

    await act(async () => { useStore.getState().act({ type: 'discard' }) })
    expect(lastAsk(), 'no workout again, no wake lock').toBe(false)
  })

  it('clears the session body classes when the app unmounts mid-workout', async () => {
    await boot()
    await act(async () => { useStore.getState().act({ type: 'begin', routineId: null, bw: null }) })
    fireEvent.click(screen().getByRole('button', { name: 'Resume' }))
    await act(async () => { await new Promise(r => setTimeout(r, 50)) })
    expect(bodyClass(), 'on the workout screen the focused-session class hides the chrome').toContain('focus-session')

    await act(async () => { root.unmount() })
    root = null
    expect(bodyClass(), 'leaving the app removes the active-session class').not.toContain('active-session')
    expect(bodyClass(), 'leaving the app removes the focused-session class').not.toContain('focus-session')
  })

  it('cancels the pending art warm-up when the app unmounts', async () => {
    window.requestIdleCallback = vi.fn(() => 42)
    window.cancelIdleCallback = vi.fn()
    try {
      await boot()
      expect(window.requestIdleCallback).toHaveBeenCalled()
      await act(async () => { root.unmount() })
      root = null
      expect(window.cancelIdleCallback).toHaveBeenCalledWith(42)
    } finally {
      delete window.requestIdleCallback
      delete window.cancelIdleCallback
    }
  })

  it('redirects an unknown route to Home', async () => {
    window.location.hash = '#/no-such-screen'
    await boot()
    expect(window.location.hash).toContain('/home')
    expect(screen().getByRole('button', { name: 'Home' }).getAttribute('aria-current')).toBe('page')
  })
})
