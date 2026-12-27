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
import { birthYearSheet, sexSheet } from './profile.tsx'

let container
let root

const screen = () => within(container)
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

describe('SexSheet', () => {
  it('saves Female and closes, with no Clear while unset', async () => {
    await open(sexSheet)

    expect(screen().getByRole('heading', { name: 'Sex' })).toBeTruthy()
    expect(container.textContent).toContain('Only used to pick the strength standards. Stays on this device.')
    expect(screen().queryByRole('button', { name: 'Clear' })).toBeNull()

    fireEvent.click(screen().getByRole('button', { name: 'Female' }))

    expect(useStore.getState().S.sex).toBe('female')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('saves Male when Male is tapped', async () => {
    await open(sexSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Male' }))

    expect(useStore.getState().S.sex).toBe('male')
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('marks the sex already chosen', async () => {
    seedProfile(s => { s.sex = 'male' })
    await open(sexSheet)
    expect(screen().getByRole('button', { name: /^Male/ }).getAttribute('aria-pressed')).toBe('true')
    expect(screen().getByRole('button', { name: 'Female' }).getAttribute('aria-pressed')).toBe('false')
  })

  it('offers Clear once a sex is set, and clearing unsets it', async () => {
    seedProfile(s => { s.sex = 'male' })
    await open(sexSheet)

    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))

    expect(useStore.getState().S.sex).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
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

  it('saves a valid year and closes', async () => {
    await open(birthYearSheet)
    fireEvent.change(birthYearInput(), { target: { value: '1985' } })
    fireEvent.click(saveButton())

    expect(useStore.getState().S.birthYear).toBe(1985)
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('warns and disables Save for a year that is not four digits, and Enter refuses too', async () => {
    await open(birthYearSheet)
    fireEvent.change(birthYearInput(), { target: { value: '199' } })

    expect(screen().getByRole('alert').textContent).toBe('Enter a four-digit year')
    expect(saveButton().disabled).toBe(true)

    fireEvent.keyDown(birthYearInput(), { key: 'Enter' })
    expect(useStore.getState().S.birthYear).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('says why Enter did nothing in an empty box', async () => {
    await open(birthYearSheet)
    fireEvent.keyDown(birthYearInput(), { key: 'Enter' })
    expect(screen().getByRole('alert').textContent).toBe('Enter a four-digit year')
    expect(useUI.getState().sheets).toHaveLength(1)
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
    expect(useUI.getState().toastMsg).toBe('')
  })

  it('clears the saved year, and closes on Clear', async () => {
    seedProfile(s => { s.birthYear = 1990 })
    await open(birthYearSheet)
    fireEvent.click(screen().getByRole('button', { name: 'Clear' }))

    expect(useStore.getState().S.birthYear).toBeNull()
    expect(useUI.getState().sheets).toHaveLength(0)
    expect(useUI.getState().toastMsg).toBe('')
  })
})
