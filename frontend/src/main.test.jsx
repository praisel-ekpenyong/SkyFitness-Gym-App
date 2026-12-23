// @vitest-environment happy-dom
import { act } from 'react'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

beforeEach(() => {
  vi.resetModules()
  localStorage.clear()
  vi.stubGlobal('requestIdleCallback', vi.fn())
  vi.stubGlobal('cancelIdleCallback', vi.fn())
})

afterEach(() => {
  document.body.replaceChildren()
  vi.unstubAllGlobals()
})

describe('starting the app', () => {
  it('stops with an error that names the missing root element', async () => {
    await expect(import('./main.tsx')).rejects.toThrow('index.html has no #root element')
  })

  it('draws Home in the root element once the Profile has loaded', async () => {
    const root = document.createElement('div')
    root.id = 'root'
    document.body.appendChild(root)
    await act(async () => { await import('./main.tsx') })
    expect(await within(root).findByRole('heading', { name: 'Hi there' })).toBeTruthy()
  })
})
