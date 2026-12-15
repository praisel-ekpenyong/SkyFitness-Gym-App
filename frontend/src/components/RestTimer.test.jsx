// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import RestTimer from './RestTimer.jsx'
import { useUI } from '../store/useUI.js'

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

async function show() {
  await act(async () => { root.render(<RestTimer />) })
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

  it('shows the rest time and adjusts it by fifteen seconds from its buttons', async () => {
    useUI.setState({ timer: rest() })
    await show()
    expect(timer()?.textContent).toContain('1:30')

    await tap('+15s')
    expect(useUI.getState().timer?.left).toBe(105)
    await tap('\u221215s')
    expect(useUI.getState().timer?.left).toBe(90)
  })

  it('clears the rest timer on Skip', async () => {
    useUI.setState({ timer: rest() })
    await show()
    await tap('Skip')
    expect(useUI.getState().timer).toBeNull()
    expect(timer()).toBeNull()
  })

  it('fills the bar halfway at half the rest', async () => {
    useUI.setState({ timer: rest({ left: 45 }) })
    await show()
    const fill = timer()?.querySelector('i')
    expect(fill?.style.transform, 'happy-dom has no layout, so the inline scaleX transform is the only observable rendering of the bar fill').toBe('scaleX(0.5)')
  })

  it('shows the hold label with Cancel and Done, and Done stops the hold', async () => {
    useUI.setState({ work: work() })
    await show()
    expect(timer()?.textContent).toContain('Plank')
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
    expect(within(container).queryByRole('button', { name: 'Skip' })).toBeNull()
  })
})
