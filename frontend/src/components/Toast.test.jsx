// @vitest-environment happy-dom
import { act } from 'react'
import { fireEvent, within } from '@testing-library/react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Toast from './Toast.tsx'
import { useUI } from '../store/useUI.ts'
import { useStore } from '../store/useStore.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ toastMsg: '' })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container.remove()
  root = null
  container = null
  useUI.setState({ toastMsg: '' })
  useStore.setState({ storageHealth: 'ok' })
})

describe('Toast', () => {
  it('shows the message the store was given, and nothing before one arrives', async () => {
    await act(async () => { root.render(<Toast />) })
    expect(container.textContent).toBe('')

    await act(async () => { useUI.getState().toast('Set saved') })
    expect(container.textContent).toBe('Set saved')
  })

  it('is announced, from a region that is there before the message is', async () => {
    await act(async () => { root.render(<Toast />) })
    const region = within(container).getByRole('status')
    await act(async () => { useUI.getState().toast('Set saved') })
    expect(region.textContent).toBe('Set saved')
  })

  it('keeps its words while it fades out, and drops them once it is gone', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => { root.render(<Toast />) })
      const region = within(container).getByRole('status')
      await act(async () => { useUI.getState().toast('Set saved') })
      await act(async () => { vi.advanceTimersByTime(1500) })
      expect(region.textContent, 'it has arrived and is up').toBe('Set saved')

      await act(async () => { useUI.getState().closeToast() })
      expect(region.textContent).toBe('Set saved')
      await act(async () => { vi.advanceTimersByTime(1500) })
      expect(region.textContent).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('does not call a change saved when the phone could not keep it', async () => {
    await act(async () => { root.render(<Toast />) })
    await act(async () => { useUI.getState().toastSaved('Weight saved') })
    expect(container.textContent).toBe('Weight saved')
    await act(async () => { useStore.setState({ storageHealth: 'at-risk' }) })
    expect(container.textContent, 'the write failed while the message was up').toBe('Not saved on this phone')

    await act(async () => { useUI.getState().toast('Backup saved') })
    expect(container.textContent, 'a backup is a file, so it was saved').toBe('Backup saved')
    await act(async () => { useUI.getState().toastSaved('Goal deleted') })
    expect(container.textContent).toBe('Not saved on this phone')
  })

  it('trusts a change that one copy still kept', async () => {
    useStore.setState({ storageHealth: 'degraded' })
    await act(async () => { root.render(<Toast />) })
    await act(async () => { useUI.getState().toastSaved('Weight saved') })
    expect(container.textContent).toBe('Weight saved')
  })

  it('keeps a failed import up until it is closed, and lets other messages leave by themselves', async () => {
    vi.useFakeTimers()
    try {
      await act(async () => { root.render(<Toast />) })
      const closeButton = () => within(container).queryByRole('button', { name: 'Close message' })
      await act(async () => { useUI.getState().toast('Set saved') })
      expect(closeButton()).toBeNull()

      await act(async () => { useUI.getState().toastUntilClosed('Import failed: boom') })
      await act(async () => { vi.advanceTimersByTime(60_000) })
      expect(useUI.getState().toastMsg).toBe('Import failed: boom')
      await act(async () => { fireEvent.click(closeButton()) })
      expect(useUI.getState().toastMsg).toBe('')
      expect(closeButton(), 'the message keeps its width while it fades').toBeTruthy()
      await act(async () => { vi.advanceTimersByTime(1500) })
      expect(closeButton()).toBeNull()

      await act(async () => { useUI.getState().toast('Set saved') })
      expect(closeButton()).toBeNull()
      await act(async () => { vi.advanceTimersByTime(60_000) })
      expect(useUI.getState().toastMsg).toBe('')
    } finally {
      vi.useRealTimers()
    }
  })

  it('marks what worked and what did not, and nothing else', async () => {
    await act(async () => { root.render(<Toast />) })
    const pill = () => within(container).getByRole('status').parentElement
    const mark = () => { const first = pill().firstElementChild; return first?.tagName === 'OUTPUT' ? null : first?.innerHTML }
    await act(async () => { useUI.getState().toast('Press back again to exit') })
    expect(mark()).toBeNull()

    await act(async () => { useUI.getState().toastSaved('Workout deleted') })
    const tick = mark()
    expect(tick).toBeTruthy()
    await act(async () => { useUI.getState().toastUntilClosed('Import failed: boom') })
    const warning = mark()
    expect(warning).toBeTruthy()
    expect(warning).not.toBe(tick)

    await act(async () => { useUI.getState().toastSaved('Workout deleted') })
    await act(async () => { useStore.setState({ storageHealth: 'at-risk' }) })
    expect(mark(), 'no tick on a change the phone lost').toBe(warning)
  })

  describe('swiped', () => {
    const pill = () => within(container).getByRole('status').parentElement
    const at = (y, pointerId = 1) => ({ clientY: y, pointerId, button: 0 })
    const show = async say => {
      await act(async () => { root.render(<Toast />) })
      await act(async () => { say(useUI.getState()) })
      await act(async () => { vi.advanceTimersByTime(1000) })
    }
    beforeEach(() => { vi.useFakeTimers() })
    afterEach(() => { vi.useRealTimers() })

    it('goes when it is pulled down, also one that waits to be closed', async () => {
      await show(ui => ui.toastUntilClosed('Import failed: boom'))
      await act(async () => {
        fireEvent.pointerDown(pill(), at(700))
        fireEvent.pointerMove(pill(), at(760))
        fireEvent.pointerUp(pill(), at(760))
      })
      expect(useUI.getState().toastMsg).toBe('')
    })

    it('waits while it is held, and leaves by itself after it is let go', async () => {
      await show(ui => ui.toast('Set saved'))
      await act(async () => { fireEvent.pointerDown(pill(), at(700)) })
      await act(async () => { vi.advanceTimersByTime(60_000) })
      expect(useUI.getState().toastMsg).toBe('Set saved')
      await act(async () => { fireEvent.pointerUp(pill(), at(700)) })
      expect(useUI.getState().toastMsg).toBe('Set saved')
      await act(async () => { vi.advanceTimersByTime(3000) })
      expect(useUI.getState().toastMsg).toBe('')
    })

    it('stays when the phone takes the touch away, or another finger lifts', async () => {
      await show(ui => ui.toastUntilClosed('Import failed: boom'))
      await act(async () => {
        fireEvent.pointerDown(pill(), at(700))
        fireEvent.pointerMove(pill(), at(760))
        fireEvent.pointerUp(pill(), at(760, 2))
      })
      expect(useUI.getState().toastMsg).toBe('Import failed: boom')
      await act(async () => { fireEvent.pointerCancel(pill(), at(760)) })
      expect(useUI.getState().toastMsg).toBe('Import failed: boom')
    })
  })
})
