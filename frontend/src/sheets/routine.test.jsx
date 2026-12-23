// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useUI } from '../store/useUI.ts'
import { resetViewTestState } from '../test/view-harness.jsx'
import { openSheets, tapInSheet } from '../test/sheet-host.jsx'
import { glyphPicker } from './routine.tsx'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container
let root

beforeEach(async () => {
  resetViewTestState()
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
  await act(async () => { root.render(<Modals />) })
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  container = null
  root = null
  vi.restoreAllMocks()
})

describe('glyphPicker', () => {
  it('closes the picker and hands back the picked glyph', async () => {
    const onPick = vi.fn()
    await act(async () => { glyphPicker(null, onPick) })
    expect(openSheets()).toHaveLength(1)

    tapInSheet('Arm')

    expect(onPick).toHaveBeenCalledWith('arm')
    expect(openSheets()).toEqual([])
  })
})
