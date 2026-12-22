// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { fireEvent, within } from '@testing-library/react'
import Settings from './Settings.jsx'
import { useStore } from '../store/useStore.js'
import { DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.js'
import { syncReminder } from '../platform/mobile.ts'

const wake = vi.hoisted(() => ({ supported: true }))

vi.mock('../platform/mobile.ts', async orig => (await import('../test/platform-mocks.js')).mockMobile(await orig(), { MOBILE: true }))
vi.mock('react-router-dom', () => ({ useNavigate: () => vi.fn() }))
vi.mock('../platform/wakelock.ts', () => ({ wakeLockSupported: () => wake.supported }))
vi.mock('../sheets/plan-tools.jsx', () => ({ loadStarterPlan: vi.fn(), loadHypertrophyPlan: vi.fn() }))
vi.mock('../sheets/confirm.jsx', () => ({ confirmSheet: vi.fn() }))
vi.mock('../sheets/import.jsx', () => ({ importFromApp: vi.fn() }))
vi.mock('../sheets/profile.jsx', () => ({ displayNameSheet: vi.fn(), sexSheet: vi.fn(), birthYearSheet: vi.fn() }))

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  wake.supported = true
  syncReminder.mockClear()
  syncReminder.mockResolvedValue(true)
  useUI.setState({ sheets: [], toastMsg: '' })
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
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

describe('Settings workout-day reminder on the native build', () => {
  it('is offered, with its time once switched on', async () => {
    useStore.getState().update(s => { s.reminder = { ...s.reminder, on: true } })
    await act(async () => { root.render(<Settings />) })

    const titles = [...container.querySelectorAll('.lrow-t')].map(el => el.textContent)
    expect(titles).toContain('Workout day reminder')
    expect(titles).toContain('Reminder time')
  })

  it('hides the reminder time and its footer while the reminder is off', async () => {
    await act(async () => { root.render(<Settings />) })

    expect(within(container).queryByLabelText('Reminder time')).toBeNull()
    expect(within(container).queryByText('Reminds you at this time on days that have a routine planned.')).toBeNull()
    const sw = within(container).getByRole('switch', { name: 'Workout day reminder' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
  })

  it('shows the footer explanation while the reminder is on', async () => {
    useStore.getState().update(s => { s.reminder = { ...s.reminder, on: true } })
    await act(async () => { root.render(<Settings />) })

    expect(within(container).getByText('Reminds you at this time on days that have a routine planned.')).toBeTruthy()
    const sw = within(container).getByRole('switch', { name: 'Workout day reminder' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
  })

  it('switching the reminder on syncs an on-reminder carrying the stored time, then stores it', async () => {
    useStore.getState().update(s => { s.reminder = { on: false, time: '07:15', tz: 'UTC' } })
    await act(async () => { root.render(<Settings />) })

    const sw = within(container).getByRole('switch', { name: 'Workout day reminder' })
    await act(async () => { sw.click() })

    expect(syncReminder).toHaveBeenCalledOnce()
    expect(syncReminder.mock.calls[0][0].reminder).toMatchObject({ on: true, time: '07:15' })
    expect(syncReminder.mock.calls[0][1]).toBe(true)
    const reminder = useStore.getState().S.reminder
    expect(reminder.on).toBe(true)
    expect(reminder.time).toBe('07:15')
  })

  it('a refused notification change leaves the reminder off and says why', async () => {
    syncReminder.mockResolvedValue(false)
    useStore.getState().update(s => { s.reminder = { on: false, time: '07:15', tz: 'UTC' } })
    await act(async () => { root.render(<Settings />) })

    const sw = within(container).getByRole('switch', { name: 'Workout day reminder' })
    await act(async () => { sw.click() })

    expect(useStore.getState().S.reminder.on).toBe(false)
    expect(useUI.getState().toastMsg).toBe('Could not change notification settings')
  })

  it('switching the reminder off stores it without asking the platform to sync', async () => {
    useStore.getState().update(s => { s.reminder = { on: true, time: '07:15', tz: 'UTC' } })
    await act(async () => { root.render(<Settings />) })
    syncReminder.mockClear()

    const sw = within(container).getByRole('switch', { name: 'Workout day reminder' })
    await act(async () => { sw.click() })

    expect(syncReminder).not.toHaveBeenCalled()
    expect(useStore.getState().S.reminder.on).toBe(false)
    expect(useStore.getState().S.reminder.time).toBe('07:15')
  })

  it('shows the stored reminder time and changing it keeps the reminder on', async () => {
    useStore.getState().update(s => { s.reminder = { on: true, time: '07:15', tz: 'UTC' } })
    await act(async () => { root.render(<Settings />) })

    const input = within(container).getByLabelText('Reminder time')
    expect(input.value).toBe('07:15')
    await act(async () => { fireEvent.change(input, { target: { value: '09:45' } }) })

    const reminder = useStore.getState().S.reminder
    expect(reminder.time).toBe('09:45')
    expect(reminder.on).toBe(true)
  })

  it('an empty stored reminder time falls back to the default time', async () => {
    useStore.getState().update(s => { s.reminder = { on: true, time: '', tz: null } })
    await act(async () => { root.render(<Settings />) })

    expect(within(container).getByLabelText('Reminder time').value).toBe('08:00')
  })
})

describe('Settings on the native build without a wake lock', () => {
  it('does not offer keep screen awake, and shows no install tip', async () => {
    wake.supported = false
    await act(async () => { root.render(<Settings />) })

    expect(within(container).queryByText('Keep screen awake')).toBeNull()
    expect(within(container).queryByRole('heading', { name: 'Tip' })).toBeNull()
  })

  it('offers keep screen awake when the wake lock is available', async () => {
    await act(async () => { root.render(<Settings />) })

    const sw = within(container).getByRole('switch', { name: 'Keep screen awake' })
    expect(sw.getAttribute('aria-checked')).toBe('true')
    expect(sw.hasAttribute('disabled')).toBe(false)
  })
})
