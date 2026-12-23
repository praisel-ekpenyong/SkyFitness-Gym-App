// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Mark from './Mark.tsx'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container.remove()
  root = null
  container = null
})

describe('Mark', () => {
  it('draws the wide mark at twice the height its size asks for', async () => {
    await act(async () => { root.render(<Mark />) })
    const svg = container.querySelector('svg')
    expect(Number(svg?.getAttribute('width'))).toBe(2 * Number(svg?.getAttribute('height')))
    expect(svg?.getAttribute('aria-hidden')).toBe('true')

    await act(async () => { root.render(<Mark size={15} />) })
    const small = container.querySelector('svg')
    expect(small?.getAttribute('height')).toBe('15')
    expect(Number(small?.getAttribute('width'))).toBe(2 * Number(small?.getAttribute('height')))
  })
})
