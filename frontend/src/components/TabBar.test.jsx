// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import TabBar from './TabBar.jsx'
import { useStore } from '../store/useStore.js'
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

const render = async (onStart = vi.fn()) => { await act(async () => { root.render(<TabBar onStart={onStart} />) }); return onStart }
const tap = async name => { await act(async () => { tab(name).dispatchEvent(new MouseEvent('click', { bubbles: true })) }) }
const scheduleToday = ex => {
  const routine = { id: 'r-today', name: 'Push', ex }
  useStore.getState().update(s => {
    s.routines = [routine]
    s.week = { [new Date().getDay()]: routine.id }
    s.dayPlan = {}
  })
}
const tabs = () => within(container).getByRole('navigation', { name: 'Main' })
const tab = name => within(tabs()).getByRole('button', { name })

describe('tab bar Start', () => {
  it('is a tab named Start in the main navigation, beside Home', async () => {
    await render()
    const names = within(tabs()).getAllByRole('button').map(b => b.textContent)
    expect(names.indexOf('Start')).toBeGreaterThan(names.indexOf('Home'))
    expect(tab('Start').getAttribute('aria-current')).toBeNull()
  })

  it('turns to Resume, marked as running, while a workout is on', async () => {
    useStore.getState().update(s => { s.active = { id: 'a', name: 'Push', start: Date.now(), cur: 0, entries: [] } })
    await render()
    expect(within(tabs()).queryByRole('button', { name: 'Start' })).toBeNull()
    expect(tab('Resume').classList.contains('rec'), 'the running dot has no accessible name').toBe(true)
  })

  it('marks Home and no other tab current on the home screen', async () => {
    await render()
    const current = within(tabs()).getAllByRole('button').filter(b => b.getAttribute('aria-current') === 'page').map(b => b.textContent)
    expect(current).toEqual(['Home'])
  })

  it('marks Stats current from History and Home current from Settings', async () => {
    route.pathname = '/history'
    await render()
    expect(tab('Stats').getAttribute('aria-current')).toBe('page')
    expect(tab('Home').getAttribute('aria-current')).toBeNull()

    route.pathname = '/settings'
    await render()
    expect(tab('Home').getAttribute('aria-current')).toBe('page')
  })

  it('marks Home current at the root and nothing on an unknown path', async () => {
    route.pathname = '/'
    await render()
    expect(tab('Home').getAttribute('aria-current')).toBe('page')

    route.pathname = '/nowhere'
    await render()
    const current = within(tabs()).getAllByRole('button').filter(b => b.getAttribute('aria-current') === 'page')
    expect(current).toHaveLength(0)
  })

  it('goes to the tapped tab', async () => {
    await render()
    await tap('Plan')
    expect(navigate).toHaveBeenCalledWith('/plan')
  })

  it('starts today\'s scheduled Routine from Start when no workout runs', async () => {
    scheduleToday([{ id: '0025', sets: 1, reps: 5 }])
    const onStart = await render()
    await tap('Start')
    expect(onStart).toHaveBeenCalledWith('r-today')
    expect(navigate).not.toHaveBeenCalled()
  })

  it('goes to the workout screen from Start when today has no Routine to start', async () => {
    scheduleToday([])
    let onStart = await render()
    await tap('Start')
    expect(onStart).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/workout')

    navigate.mockClear()
    useStore.getState().update(s => { s.week = {}; s.routines = [] })
    onStart = await render()
    await tap('Start')
    expect(onStart).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/workout')
  })

  it('resumes through the workout screen from Resume while a workout runs', async () => {
    scheduleToday([{ id: '0025', sets: 1, reps: 5 }])
    useStore.getState().update(s => { s.active = { id: 'a', name: 'Push', start: Date.now(), cur: 0, entries: [] } })
    const onStart = await render()
    await tap('Resume')
    expect(onStart).not.toHaveBeenCalled()
    expect(navigate).toHaveBeenCalledWith('/workout')
  })

  it('is the current tab on the workout screen', async () => {
    route.pathname = '/workout'
    await render()
    expect(tab('Start').getAttribute('aria-current')).toBe('page')
    expect(tab('Home').getAttribute('aria-current')).toBeNull()
  })
})
