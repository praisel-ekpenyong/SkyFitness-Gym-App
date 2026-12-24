// @vitest-environment happy-dom
import React, { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from './App.tsx'
import { useStore } from './store/useStore.ts'

vi.mock('./platform/sound.ts', async orig => (await import('./test/platform-mocks.js')).mockSound(await orig()))
vi.mock('./platform/mobile.ts', async orig => (await import('./test/platform-mocks.js')).mockMobile(await orig()))
vi.mock('./platform/wakelock.ts', async orig => (await import('./test/platform-mocks.js')).stubPlatformModule(await orig()))

let root
let container

const settle = () => act(async () => {
  await vi.dynamicImportSettled()
  await new Promise(r => setTimeout(r, 50))
})
const screen = () => within(container)
const tap = async name => {
  fireEvent.click(screen().getByRole('button', { name }))
  await settle()
}

beforeEach(async () => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  globalThis.fetch = vi.fn(() => Promise.reject(new Error('network disabled in tests')))
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(<App />) })
  await settle()
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  window.location.hash = ''
  vi.restoreAllMocks()
})

describe('deleting a Routine from its edit screen', () => {
  it('waits for the confirm sheet to leave history, then replaces the deleted Routine with the list', async () => {
    await act(async () => {
      const { S, replaceState } = useStore.getState()
      replaceState({ ...S, routines: [{ id: 'r-doomed', name: 'Push Day', icon: 'barbell', ex: [] }] })
    })
    await tap('Plan')
    await tap('Routines')
    await tap(/^Push Day/)
    expect(window.location.hash).toBe('#/plan/r/r-doomed')

    await tap('More')
    await tap('Delete routine')
    const go = window.history.go.bind(window.history)
    let rewind
    vi.spyOn(window.history, 'go').mockImplementation(delta => { rewind = () => go(delta) })
    const push = vi.spyOn(window.history, 'pushState')
    fireEvent.click(within(screen().getByRole('alertdialog')).getByRole('button', { name: 'Delete' }))
    await settle()

    expect(useStore.getState().S.routines).toEqual([])
    expect(push, 'a push before the rewind lands is undone by it').not.toHaveBeenCalled()

    await act(async () => { rewind() })
    await settle()

    expect(window.location.hash).toBe('#/plan/routines')
    expect(screen().getByRole('heading', { level: 1, name: 'Routines' })).toBeTruthy()
  })
})
