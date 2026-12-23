// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.jsx'
import { useStore } from '../store/useStore.js'
import { seedProfile } from '../test/seed-profile.js'
import { refuseProfileCommands } from '../test/refuse-commands.js'
import { useUI } from '../store/useUI.js'
import { DEF } from '../lib/profile/index.ts'
import { setNav } from '../platform/nav.ts'
import { fmtDate, todayISO } from '../lib/dates.ts'
import { weighInSheet, goalSheet } from './bodyweight.jsx'

let container
let root
let navigated

const screen = () => within(container)
const field = name => screen().getByRole('textbox', { name })

const open = async opener => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { opener() })
}

const seed = entries => seedProfile(s => {
  s.unit = 'kg'
  s.bodyweight = entries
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

describe('weigh-in sheet', () => {
  it('steps down as well as up, and stops at 1 and at 300', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(() => weighInSheet())
    const weight = () => field('Body weight (kg)')

    fireEvent.click(screen().getByRole('button', { name: 'Decrease by 0.1 kg' }))
    expect(weight().value).toBe('82.7')

    fireEvent.change(weight(), { target: { value: '1' } })
    fireEvent.click(screen().getByRole('button', { name: 'Decrease by 0.1 kg' }))
    expect(weight().value).toBe('1')

    fireEvent.change(weight(), { target: { value: '300' } })
    fireEvent.click(screen().getByRole('button', { name: 'Increase by 0.1 kg' }))
    expect(weight().value).toBe('300')
  })

  it('refuses to save a cleared field and stays open', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    const onDone = vi.fn()
    await open(() => weighInSheet({ required: true, onDone }))

    fireEvent.change(field('Body weight (kg)'), { target: { value: '' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save and start workout' }))

    expect(useUI.getState().toastMsg).toBe('Enter a valid weight')
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useStore.getState().S.bodyweight).toEqual([{ date: '2026-01-01', weight: 82.8, t: 1 }])
  })

  it('saving without a workout waiting to start toasts and closes', async () => {
    seed([{ date: '2026-01-01', weight: 80, t: 1 }])
    await open(() => weighInSheet())

    expect(screen().getByRole('heading', { name: 'Log body weight' })).toBeTruthy()
    expect(container.textContent).toContain(fmtDate(todayISO(), true))
    fireEvent.click(screen().getByRole('button', { name: 'Save' }))

    expect(useUI.getState().toastMsg).toBe('Weight saved')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight.at(-1).weight).toBe(80)
  })

  it('choosing a different workout leaves without weighing in, and a required sheet hides recent weigh-ins', async () => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    const onDone = vi.fn()
    await open(() => weighInSheet({ required: true, onDone }))

    expect(screen().queryByText('Recent weigh-ins')).toBeNull()
    fireEvent.click(screen().getByRole('button', { name: 'Choose a different workout' }))

    expect(navigated).toEqual(['/workout'])
    expect(onDone).not.toHaveBeenCalled()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('starting without weighing in closes a required sheet that was given no callback', async () => {
    const errors = vi.spyOn(console, 'error').mockImplementation(() => {})
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(() => weighInSheet({ required: true }))

    fireEvent.click(screen().getByRole('button', { name: 'Start without weighing in' }))

    expect(errors.mock.calls.flat().join(' ')).not.toContain('is not a function')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useStore.getState().S.bodyweight).toHaveLength(1)
  })

  it('starts at 70 with no weigh-in yet and shows no recent list', async () => {
    seed([])
    await open(() => weighInSheet())

    expect(field('Body weight (kg)').value).toBe('70')
    expect(screen().queryByText('Recent weigh-ins')).toBeNull()
  })

  it('lists only the three latest weigh-ins, newest first', async () => {
    seed([
      { date: '2026-01-01', weight: 91, t: 1 },
      { date: '2026-01-02', weight: 92, t: 2 },
      { date: '2026-01-03', weight: 93, t: 3 },
      { date: '2026-01-04', weight: 94, t: 4 },
    ])
    await open(() => weighInSheet())

    expect(screen().getByText('Recent weigh-ins')).toBeTruthy()
    expect(container.textContent).toContain('Sun 4 Jan')
    const text = container.textContent
    expect(text.indexOf('94')).toBeLessThan(text.indexOf('93'))
    expect(text.indexOf('93')).toBeLessThan(text.indexOf('92'))
    expect(text).not.toContain('91')
  })
})

describe('a refused command from the weight sheets', () => {
  it.each([
    ['a Weigh-in', () => weighInSheet(), 'Save'],
    ['a goal', () => goalSheet(), 'Save goal'],
  ])('reports no success for %s', async (_, opener, button) => {
    seed([{ date: '2026-01-01', weight: 82.8, t: 1 }])
    await open(opener)
    refuseProfileCommands()
    fireEvent.click(screen().getByRole('button', { name: button }))

    expect(useUI.getState().toastMsg).toBe('')
  })

  it('reports no success for a deleted goal', async () => {
    seedProfile(s => { s.targetW = 75 })
    await open(goalSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Delete goal' }))
    refuseProfileCommands()
    await act(async () => { fireEvent.click(screen().getByRole('button', { name: 'Delete' })) })

    expect(useUI.getState().toastMsg).toBe('')
  })
})

describe('goal weight sheet', () => {
  it('refuses to save a cleared field and stays open', async () => {
    seedProfile(s => { s.unit = 'kg'; s.targetW = 75 })
    await open(goalSheet)

    fireEvent.change(field('Goal weight (kg)'), { target: { value: '' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(useUI.getState().toastMsg).toBe('Enter a valid weight')
    expect(useStore.getState().S.targetW).toBe(75)
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('starts from the saved goal and toasts how far it is from the latest weigh-in', async () => {
    seedProfile(s => {
      s.unit = 'kg'
      s.targetW = 75
      s.bodyweight = [{ date: '2026-01-01', weight: 80, t: 1 }]
    })
    await open(goalSheet)

    expect(field('Goal weight (kg)').value).toBe('75')
    fireEvent.change(field('Goal weight (kg)'), { target: { value: '78' } })
    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(useStore.getState().S.targetW).toBe(78)
    expect(useUI.getState().toastMsg).toBe('Goal set: 78\u00a0kg (2 to go)')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('starts at 70 with no goal and no weigh-in, offers no delete, and saving sets it with no distance to report', async () => {
    seed([])
    await open(goalSheet)

    expect(field('Goal weight (kg)').value).toBe('70')
    expect(screen().queryByRole('button', { name: 'Delete goal' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Save goal' }))

    expect(useStore.getState().S.targetW).toBe(70)
    expect(useUI.getState().toastMsg).toBe('Goal set: 70\u00a0kg')
  })
})
