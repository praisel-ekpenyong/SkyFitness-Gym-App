// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import Icon from './Icon.jsx'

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

describe('Icon rendering', () => {
  it('draws nothing for a name the set does not have', async () => {
    await act(async () => { root.render(<Icon name="no-such-glyph" />) })
    expect(container.querySelector('svg')).toBeNull()
  })

  it('sizes the glyph only when a size is given', async () => {
    await act(async () => { root.render(<Icon name="house" size={24} />) })
    const sized = container.querySelector('svg')
    expect(sized?.style.width).toBe('24px')
    expect(sized?.style.height).toBe('24px')

    await act(async () => { root.render(<Icon name="house" />) })
    const unsized = container.querySelector('svg')
    expect(unsized?.style.width).toBe('')
    expect(unsized?.style.height).toBe('')
  })
})
