// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RestTimer from './RestTimer.tsx'
import { useUI } from '../store/useUI.ts'
import { useStore } from '../store/useStore.ts'
import { setNav } from '../platform/nav.ts'
import { DEF } from '../lib/profile/index.ts'

let container
let root

const rest = (over = {}) => ({ left: 90, total: 90, endsAt: Date.now() + 90000, ...over })
const work = (over = {}) => ({ left: 30, total: 60, endsAt: Date.now() + 30000, label: 'Plank', ...over })

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  useUI.setState({ timer: null, work: null })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container.remove()
  root = null
  container = null
  useUI.setState({ timer: null, work: null })
})

async function show(props) {
  await act(async () => { root.render(<RestTimer {...props} />) })
}

const timer = () => within(container).queryByRole('timer')
const named = name => within(container).getByRole('button', { name })
async function tap(name) {
  await act(async () => { named(name).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

describe('RestTimer', () => {
  it('renders nothing when neither timer runs', async () => {
    await show()
    expect(timer()).toBeNull()
  })

  it('answers a tap on the bar at once, then counts down evenly again', async () => {
    useUI.setState({ timer: rest() })
    await show()
    const quick = () => container.innerHTML.includes('class="moved"')
    expect(quick()).toBe(false)
    await tap('+15 seconds')
    expect(quick()).toBe(true)
    await act(async () => { useUI.setState(s => ({ timer: s.timer && { ...s.timer, left: s.timer.left - 1 } })) })
    expect(quick()).toBe(false)
  })

  it('shows the rest time and adjusts it by fifteen seconds from its buttons', async () => {
    useUI.setState({ timer: rest() })
    await show()
    expect(timer()?.textContent).toContain('1:30')

    await tap('+15 seconds')
    expect(timer()?.textContent).toContain('1:45')
    await tap('\u221215 seconds')
    expect(timer()?.textContent).toContain('1:30')
  })

  it('clears the rest timer on Skip rest', async () => {
    useUI.setState({ timer: rest() })
    await show()
    await tap('Skip rest')
    expect(useUI.getState().timer).toBeNull()
    expect(timer()).toBeNull()
  })

  it('shows the hold with Cancel and Done, and Done stops the hold', async () => {
    useUI.setState({ work: work() })
    await show()
    expect(timer()?.textContent).toContain('0:30')
    await tap('Done')
    expect(useUI.getState().work).toBeNull()
  })

  it('cancels the hold from its Cancel button', async () => {
    useUI.setState({ work: work() })
    await show()
    await tap('Cancel')
    expect(useUI.getState().work).toBeNull()
  })

  it('shows the hold instead of the rest when both run', async () => {
    useUI.setState({ timer: rest(), work: work() })
    await show()
    expect(named('Done')).toBeTruthy()
    expect(within(container).queryByRole('button', { name: 'Skip rest' })).toBeNull()
  })

  it('offers the way back to a running workout, with or without a rest', async () => {
    const went = vi.fn()
    setNav(went)
    useStore.getState().replaceState({ ...structuredClone(DEF), active: { id: 'a', name: 'Push Day', date: '2026-07-01', routineId: null, bw: null, start: 0, cur: 0, entries: [] } })
    await show({ resume: true })
    expect(timer()).toBeNull()
    expect(container.textContent).toContain('Push Day')
    await tap('Resume workout')
    expect(went).toHaveBeenCalledWith('/workout')

    await act(async () => { useUI.setState({ timer: rest() }) })
    expect(timer()?.textContent).toContain('1:30')
    expect(named('Resume workout')).toBeTruthy()
    setNav(() => {})
  })
})
