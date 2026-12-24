// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TabBar from './TabBar.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { DEF } from '../lib/profile/index.ts'

const route = vi.hoisted(() => ({ pathname: '/home' }))
const navigate = vi.hoisted(() => vi.fn())
vi.mock('react-router-dom', () => ({ useNavigate: () => navigate, useLocation: () => route }))

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  navigate.mockClear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  route.pathname = '/home'
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
})

const render = () => act(async () => { root.render(<TabBar />) })
const tabs = () => within(within(container).getByRole('navigation', { name: 'Main' }))
const tab = name => tabs().getByRole('button', { name })
const current = () => tabs().getAllByRole('button').filter(b => b.getAttribute('aria-current') === 'page').map(b => b.textContent)

describe('tab bar', () => {
  it('has four tabs, whether or not a workout runs', async () => {
    await render()
    const names = () => tabs().getAllByRole('button').map(b => b.textContent)
    expect(names()).toEqual(['Today', 'Plan', 'Progress', 'Exercises'])
    await act(async () => { seedProfile(s => { s.active = { id: 'a', name: 'Push', start: Date.now(), cur: 0, entries: [] } }) })
    expect(names()).toEqual(['Today', 'Plan', 'Progress', 'Exercises'])
  })

  it.each([
    ['/', 'Today'], ['/home', 'Today'], ['/workout', 'Today'],
    ['/plan', 'Plan'], ['/plan/routines', 'Plan'], ['/plan/r/r1', 'Plan'], ['/history', 'Plan'], ['/settings', 'Plan'],
    ['/stats', 'Progress'], ['/library', 'Exercises'],
  ])('marks only the right tab current on %s', async (path, name) => {
    route.pathname = path
    await render()
    expect(current()).toEqual([name])
  })

  it('marks nothing on an unknown path', async () => {
    route.pathname = '/nowhere'
    await render()
    expect(current()).toEqual([])
  })

  it.each([['Today', '/home'], ['Plan', '/plan'], ['Progress', '/stats'], ['Exercises', '/library']])('goes to %s', async (name, path) => {
    await render()
    await act(async () => { tab(name).dispatchEvent(new MouseEvent('click', { bubbles: true })) })
    expect(navigate).toHaveBeenCalledWith(path)
  })
})
