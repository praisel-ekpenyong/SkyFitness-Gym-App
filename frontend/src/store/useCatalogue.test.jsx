// @vitest-environment happy-dom
import { act, createElement } from 'react'
import { createRoot } from 'react-dom/client'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useStore } from './useStore.js'
import { useCatalogue } from './useCatalogue.js'
import { catalogueOf } from '../lib/catalogue.js'
import { DEF } from '../lib/profile/index.js'

vi.mock('../platform/sound.js', async orig => (await import('../test/platform-mocks.js')).mockSound(await orig()))
vi.mock('../platform/mobile.js', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig()))

const cloneDef = () => JSON.parse(JSON.stringify(DEF))
const custom = id => ({ id, name: `Mine ${id}`, bodyPart: 'chest', tg: 'pectorals', eq: 'barbell', custom: true })

function mount() {
  const seen = []
  const Probe = () => { seen.push(useCatalogue()); return null }
  const root = createRoot(document.createElement('div'))
  act(() => root.render(createElement(Probe)))
  return { seen, unmount: () => act(() => root.unmount()) }
}

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useStore.getState().replaceState(cloneDef())
})

describe('useCatalogue', () => {
  it('reads the Catalogue of the current Profile', () => {
    const { seen, unmount } = mount()
    const S = useStore.getState().S
    expect(seen.at(-1)).toBe(catalogueOf(S.customEx))
    act(() => useStore.getState().replaceState({ ...cloneDef(), customEx: [custom('c1')] }))
    expect(seen.at(-1).get('c1')?.name).toBe('Mine c1')
    unmount()
  })

  it('does not render again when an unrelated part of the Profile changes', () => {
    const { seen, unmount } = mount()
    const before = seen.length
    act(() => useStore.setState(s => ({ S: { ...s.S, gifSize: 'large' } })))
    expect(seen.length).toBe(before)
    unmount()
  })
})
