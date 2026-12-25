// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.tsx'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'
import { useUI } from '../store/useUI.ts'
import { DEF } from '../lib/profile/index.ts'
import { catalogueOf } from '../lib/catalogue.ts'
import { setNav } from '../platform/nav.ts'
import { addToRoutineSheet } from './add-to-routine.tsx'

let container
let root
let navigated

const screen = () => within(container)
const ex = () => catalogueOf([]).get('0025')
const rowOf = text => within(screen().getByRole('dialog')).getByRole('button', { name: new RegExp('^' + text) })

const seed = () => seedProfile(s => {
  s.routines = [
    { id: 'r-pull', name: 'Pull Day', icon: 'pullup', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }, { id: '0001', sets: 3, reps: 8 }] },
    { id: 'r-push', name: 'Push Day', icon: 'barbell', prog: 'double', ex: [{ id: '0001', sets: 3, reps: 8 }] },
  ]
})

const open = async () => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { addToRoutineSheet(ex()) })
}

const confirmConfig = () => fireEvent.click(screen().getByRole('button', { name: 'Add to routine' }))

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
  navigated = []
  setNav(dest => { navigated.push(dest) })
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { useUI.setState({ sheets: [] }) })
  if (root) await act(async () => { root.unmount() })
  container?.remove()
  root = null
  container = null
  setNav(() => {})
  vi.restoreAllMocks()
})

describe('AddToRoutine sheet', () => {
  it('says nothing was saved, and claims no success, when the routine was deleted while configuring', async () => {
    seed()
    await open()
    fireEvent.click(rowOf('Push Day'))
    await act(async () => { seedProfile(s => { s.routines = [] }) })

    await act(async () => { confirmConfig() })

    expect(useUI.getState().toastMsg).toBe('That didn’t save. Try again.')
    expect(navigated).toEqual([])
  })

  it('names the exercise and tags only the routine that already contains it', async () => {
    seed()
    await open()

    expect(screen().getByRole('heading', { name: 'Add “barbell bench press”' })).toBeTruthy()
    expect(container.textContent).toContain('Pick a routine — sets, reps and weight come next.')
    expect(rowOf('Push Day').textContent).toContain('1 exercise')
    expect(within(rowOf('Push Day')).queryByText('Already in')).toBeNull()
    expect(rowOf('Pull Day').textContent).toContain('2 exercises')
    expect(within(rowOf('Pull Day')).getByText('Already in')).toBeTruthy()
    expect(rowOf('New routine').textContent).toContain('Create one and start with this exercise')
  })

  it('picking an existing routine replaces this sheet with its config, inheriting its progression rule, and saving adds the exercise there', async () => {
    seed()
    await open()
    fireEvent.click(rowOf('Push Day'))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(screen().getByRole('heading', { name: 'barbell bench press' })).toBeTruthy()
    expect(container.textContent).toContain('Follow the routine (Double progression)')

    confirmConfig()

    const S = useStore.getState().S
    expect(S.routines).toHaveLength(2)
    expect(S.routines.find(r => r.id === 'r-push').ex.map(e => e.id)).toEqual(['0001', '0025'])
    expect(useUI.getState().toastMsg).toBe('“Barbell bench press” added to Push Day')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(navigated).toEqual([])
  })

  it('picking New routine creates one on save, adds the exercise, toasts its name and navigates to it', async () => {
    seed()
    await open()
    fireEvent.click(rowOf('New routine'))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(screen().getByRole('heading', { name: 'barbell bench press' })).toBeTruthy()

    confirmConfig()

    const S = useStore.getState().S
    expect(S.routines).toHaveLength(3)
    const created = S.routines.find(r => r.id !== 'r-push' && r.id !== 'r-pull')
    expect(created).toBeTruthy()
    expect(created.name).toBe('New routine')
    expect(created.ex.map(e => e.id)).toEqual(['0025'])
    expect(useUI.getState().toastMsg).toBe('“Barbell bench press” added to New routine')
    expect(navigated).toEqual([`/plan/r/${created.id}`])
    expect(useUI.getState().sheets).toHaveLength(0)
  })
})
