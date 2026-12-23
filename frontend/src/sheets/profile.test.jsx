// @vitest-environment happy-dom
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, within } from '@testing-library/react'
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest'
import Modals from '../components/Modals.jsx'
import { useStore } from '../store/useStore.js'
import { seedProfile } from '../test/seed-profile.js'
import { refuseProfileCommands } from '../test/refuse-commands.js'
import { useUI } from '../store/useUI.js'
import { DEF } from '../lib/profile/index.ts'
import { birthYearSheet, displayNameSheet, sexSheet } from './profile.jsx'

let container
let root

const screen = () => within(container)
const nameInput = () => screen().getByRole('textbox', { name: 'Your name' })
const birthYearInput = () => screen().getByRole('textbox', { name: 'Birth year' })
const saveButton = () => screen().getByRole('button', { name: 'Save' })

const open = async opener => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { opener() })
}

beforeAll(async () => {
  await import('../lib/body-paths.js')
})

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
  useUI.setState({ sheets: [], toastMsg: '', timer: null, work: null })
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
  vi.restoreAllMocks()
})

describe('DisplayNameSheet', () => {
  it('shows the saved name in the greeting, counts its characters, and offers Save and Clear', async () => {
    seedProfile(s => { s.displayName = 'Sky' })
    await open(displayNameSheet)

    expect(screen().getByRole('heading', { name: 'Your name' })).toBeTruthy()
    expect(nameInput().value).toBe('Sky')
    expect(container.textContent).toContain('Shown as “Hi, Sky” on Home. Only on this device.')
    expect(screen().getByText('3/24')).toBeTruthy()
    expect(saveButton().disabled).toBe(false)
    expect(screen().getByRole('button', { name: 'Clear' })).toBeTruthy()
  })

  it('greets “there”, disables Save and hides Clear when no name is saved', async () => {
    await open(displayNameSheet)

    expect(nameInput().value).toBe('')
    expect(nameInput().getAttribute('placeholder')).toBe('Enter your name')
    expect(container.textContent).toContain('Shown as “Hi, there” on Home. Only on this device.')
    expect(screen().getByText('0/24')).toBeTruthy()
    expect(saveButton().disabled).toBe(true)
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('updates the greeting and the count as the name is typed, sanitized for the greeting', async () => {
    await open(displayNameSheet)

    fireEvent.change(nameInput(), { target: { value: '  Ada  Lovelace ' } })

    expect(container.textContent).toContain('Shown as “Hi, Ada Lovelace” on Home. Only on this device.')
    expect(screen().getByText('13/24')).toBeTruthy()
    expect(saveButton().disabled).toBe(false)
  })

  it('falls back to “there” and disables Save for a whitespace-only name', async () => {
    await open(displayNameSheet)

    fireEvent.change(nameInput(), { target: { value: '   ' } })

    expect(container.textContent).toContain('Shown as “Hi, there” on Home.')
    expect(saveButton().disabled).toBe(true)
  })

  it('saves the cleaned name, closes the sheet and toasts on Save', async () => {
    await open(displayNameSheet)
    fireEvent.change(nameInput(), { target: { value: '  Ada  ' } })
    fireEvent.click(saveButton())

    expect(useStore.getState().S.displayName).toBe('Ada')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Name saved')
  })

  it('saves on Enter but not on other keys', async () => {
    await open(displayNameSheet)
    fireEvent.change(nameInput(), { target: { value: 'Ada' } })

    fireEvent.keyDown(nameInput(), { key: 'a' })
    expect(useStore.getState().S.displayName).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(1)

    fireEvent.keyDown(nameInput(), { key: 'Enter' })
    expect(useStore.getState().S.displayName).toBe('Ada')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Name saved')
  })

  it('refuses to save an empty name on Enter, toasting the lifter instead', async () => {
    await open(displayNameSheet)

    fireEvent.keyDown(nameInput(), { key: 'Enter' })

    expect(useStore.getState().S.displayName).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useUI.getState().toastMsg).toBe('Enter a name')
  })

  it.each(['Save', 'Clear'])('reports no success when %s is refused', async name => {
    seedProfile(s => { s.displayName = 'Sky' })
    await open(displayNameSheet)
    refuseProfileCommands()
    fireEvent.click(screen().getByRole('button', { name }))

    expect(useUI.getState().toastMsg).toBe('')
  })

  it('reports no success when a choice is refused', async () => {
    await open(sexSheet)
    refuseProfileCommands()
    fireEvent.click(screen().getByRole('button', { name: 'Female' }))

    expect(useUI.getState().toastMsg).toBe('')
  })

  it('clears the saved name, closes the sheet and toasts on Clear', async () => {
    seedProfile(s => { s.displayName = 'Sky' })
    await open(displayNameSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))

    expect(useStore.getState().S.displayName).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Name cleared')
  })
})

describe('SexSheet', () => {
  it('saves Female, closes and toasts, with no Clear while unset', async () => {
    await open(sexSheet)

    expect(screen().getByRole('heading', { name: 'Sex' })).toBeTruthy()
    expect(container.textContent).toContain('Only used to pick the strength standards. Stays on this device.')
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Female' }))

    expect(useStore.getState().S.sex).toBe('female')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Sex saved')
  })

  it('saves Male when Male is tapped', async () => {
    await open(sexSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Male' }))

    expect(useStore.getState().S.sex).toBe('male')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Sex saved')
  })

  it('offers Clear once a sex is set, and clearing unsets it with its own toast', async () => {
    seedProfile(s => { s.sex = 'male' })
    await open(sexSheet)

    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))

    expect(useStore.getState().S.sex).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Sex cleared')
  })
})

describe('BirthYearSheet', () => {
  it('starts from the saved year, enables Save and offers Clear', async () => {
    seedProfile(s => { s.birthYear = 1990 })
    await open(birthYearSheet)

    expect(screen().getByRole('heading', { name: 'Birth year' })).toBeTruthy()
    expect(container.textContent).toContain('Adjusts strength levels from age 40. Stays on this device.')
    expect(birthYearInput().value).toBe('1990')
    expect(birthYearInput().getAttribute('placeholder')).toBe('1990')
    expect(screen().queryByRole('alert')).toBeNull()
    expect(saveButton().disabled).toBe(false)
    expect(screen().getByRole('button', { name: 'Clear' })).toBeTruthy()
  })

  it('strips non-digits as the year is typed', async () => {
    await open(birthYearSheet)

    expect(birthYearInput().value).toBe('')
    expect(screen().queryByRole('alert')).toBeNull()
    fireEvent.change(birthYearInput(), { target: { value: '19a9x0' } })

    expect(birthYearInput().value).toBe('1990')
    expect(screen().queryByRole('alert')).toBeNull()
    expect(saveButton().disabled).toBe(false)
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()
  })

  it('saves a valid year, closes and toasts', async () => {
    await open(birthYearSheet)
    fireEvent.change(birthYearInput(), { target: { value: '1985' } })
    fireEvent.click(saveButton())

    expect(useStore.getState().S.birthYear).toBe(1985)
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Birth year saved')
  })

  it('warns and disables Save for a year that is not four digits, and Enter refuses too', async () => {
    await open(birthYearSheet)
    fireEvent.change(birthYearInput(), { target: { value: '199' } })

    expect(screen().getByRole('alert').textContent).toBe('Enter a four-digit year')
    expect(saveButton().disabled).toBe(true)

    fireEvent.keyDown(birthYearInput(), { key: 'Enter' })
    expect(useStore.getState().S.birthYear).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useUI.getState().toastMsg).toBe('Enter a four-digit year')
  })

  it('warns that this year is not in the future, while next year is', async () => {
    const year = new Date().getFullYear()
    await open(birthYearSheet)

    fireEvent.change(birthYearInput(), { target: { value: String(year) } })
    expect(screen().queryByRole('alert')).toBeNull()
    expect(saveButton().disabled).toBe(false)

    fireEvent.change(birthYearInput(), { target: { value: String(year + 1) } })
    expect(screen().getByRole('alert').textContent).toBe("Birth year can't be in the future")
    expect(saveButton().disabled).toBe(true)
  })

  it('saves on Enter but not on other keys', async () => {
    await open(birthYearSheet)
    fireEvent.change(birthYearInput(), { target: { value: '1985' } })

    fireEvent.keyDown(birthYearInput(), { key: '8' })
    expect(useStore.getState().S.birthYear).toBeNull()

    fireEvent.keyDown(birthYearInput(), { key: 'Enter' })
    expect(useStore.getState().S.birthYear).toBe(1985)
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Birth year saved')
  })

  it('clears the saved year, closes and toasts on Clear', async () => {
    seedProfile(s => { s.birthYear = 1990 })
    await open(birthYearSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))

    expect(useStore.getState().S.birthYear).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('Birth year cleared')
  })
})
