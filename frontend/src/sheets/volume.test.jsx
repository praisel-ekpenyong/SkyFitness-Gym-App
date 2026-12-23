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
import { RangeEditSheet, volumeRangesSheet } from './volume.jsx'

let container
let root

const screen = () => within(container)
const lowEnd = () => screen().getByRole('textbox', { name: 'Low end' })
const highEnd = () => screen().getByRole('textbox', { name: 'High end' })
const saveButton = () => screen().getByRole('button', { name: 'Save' })

const renderEdit = async (slug, close) => {
  await act(async () => { root.render(<RangeEditSheet slug={slug} close={close} />) })
}

const openList = async () => {
  await act(async () => { root.render(<Modals />) })
  await act(async () => { volumeRangesSheet() })
}

const seedEdit = () => seedProfile(s => { s.volumeRanges = { chest: [12, 22] } })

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

describe('RangeEditSheet', () => {
  it('starts at the style range for Chest, with Save enabled and no reset button', async () => {
    const close = vi.fn()
    await renderEdit('chest', close)

    expect(screen().getByRole('heading', { name: 'Chest' })).toBeTruthy()
    expect(container.textContent).toContain('The Standard style gives 10 to 20.')
    expect(container.textContent).toContain('Whole numbers from 0 to 40, with the low end no higher than the high end.')
    expect(lowEnd().value).toBe('10')
    expect(highEnd().value).toBe('20')
    expect(saveButton().disabled).toBe(false)
    expect(screen().queryByRole('button', { name: 'Use style range' })).toBeNull()
  })

  it('steps and types both ends, then saves the edited range and closes', async () => {
    const close = vi.fn()
    await renderEdit('chest', close)

    fireEvent.click(screen().getByRole('button', { name: 'Increase Low end' }))
    expect(lowEnd().value).toBe('11')
    fireEvent.click(screen().getByRole('button', { name: 'Increase High end' }))
    expect(highEnd().value).toBe('21')
    fireEvent.change(lowEnd(), { target: { value: '12' } })
    expect(lowEnd().value).toBe('12')

    fireEvent.click(saveButton())

    expect(useStore.getState().S.volumeRanges).toEqual({ chest: [12, 21] })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('keeps both ends whole numbers', async () => {
    const close = vi.fn()
    await renderEdit('chest', close)

    fireEvent.change(highEnd(), { target: { value: '20.9' } })

    expect(highEnd().value).toBe('20')

    fireEvent.change(lowEnd(), { target: { value: '12.9' } })

    expect(lowEnd().value).toBe('12')
  })

  it('caps the high end at 40 however often it is stepped up', async () => {
    const close = vi.fn()
    await renderEdit('chest', close)

    for (let i = 0; i < 25; i++) fireEvent.click(screen().getByRole('button', { name: 'Increase High end' }))

    expect(highEnd().value).toBe('40')
    fireEvent.click(saveButton())
    expect(useStore.getState().S.volumeRanges).toEqual({ chest: [10, 40] })
  })

  it('disables Save when the low end passes the high end, allows them level, and a forced save changes nothing', async () => {
    const close = vi.fn()
    await renderEdit('chest', close)

    fireEvent.change(lowEnd(), { target: { value: '20' } })
    expect(saveButton().disabled).toBe(false)

    fireEvent.change(lowEnd(), { target: { value: '21' } })
    expect(saveButton().disabled).toBe(true)

    fireEvent.click(saveButton())
    expect(useStore.getState().S.volumeRanges).toEqual({})
    expect(close).not.toHaveBeenCalled()
  })

  it('pins the low end at 0 for Front delts: no low stepper, and saving keeps 0', async () => {
    const close = vi.fn()
    await renderEdit('front-delts', close)

    expect(screen().getByRole('heading', { name: 'Front delts' })).toBeTruthy()
    expect(screen().queryByRole('textbox', { name: 'Low end' })).toBeNull()
    expect(screen().queryByRole('button', { name: 'Increase Low end' })).toBeNull()
    expect(highEnd().value).toBe('12')
    expect(container.textContent).toContain('The low end stays at 0: pressing covers front delts.')

    fireEvent.change(highEnd(), { target: { value: '14' } })
    fireEvent.click(saveButton())

    expect(useStore.getState().S.volumeRanges).toEqual({ 'front-delts': [0, 14] })
    expect(close).toHaveBeenCalledTimes(1)
  })

  it('Use style range restores the style range, clears the edit and closes', async () => {
    seedEdit()
    const close = vi.fn()
    await renderEdit('chest', close)

    expect(lowEnd().value).toBe('12')
    fireEvent.click(screen().getByRole('button', { name: 'Use style range' }))

    expect(useStore.getState().S.volumeRanges).toEqual({})
    expect(close).toHaveBeenCalledTimes(1)
  })
})

describe('VolumeRangesSheet', () => {
  it('lists every muscle at its style range in the Standard style, with no edited tag or reset', async () => {
    await openList()

    expect(screen().getByRole('heading', { name: 'Volume ranges' })).toBeTruthy()
    expect(container.textContent).toContain('Effective sets a week each muscle is aimed at. The training style sets every range; tap a muscle to change its own.')
    expect(screen().getByRole('radiogroup', { name: 'Training style' })).toBeTruthy()
    expect(screen().getByRole('heading', { name: 'Muscles' })).toBeTruthy()
    expect(container.textContent).toContain('Defaults follow Schoenfeld’s research: about 4 hard sets a week is enough to grow')
    expect(screen().getByRole('radio', { name: 'Standard' }).getAttribute('aria-checked')).toBe('true')
    expect(rowFor('Chest').textContent).toContain('10 to 20')
    expect(rowFor('Biceps').textContent).toContain('8 to 18')
    expect(within(rowFor('Chest')).queryByText('edited')).toBeNull()
    expect(screen().queryByRole('button', { name: 'Back to the style’s ranges' })).toBeNull()
  })

  it('tags an edited muscle with its own range, and tapping it opens its range editor', async () => {
    seedEdit()
    await openList()

    const chest = rowFor('Chest')
    expect(chest.textContent).toContain('12 to 22')
    expect(within(chest).getByText('edited')).toBeTruthy()
    expect(within(rowFor('Biceps')).queryByText('edited')).toBeNull()

    fireEvent.click(chest)

    expect(useUI.getState().sheets).toHaveLength(2)
    expect(screen().getByRole('heading', { name: 'Chest' })).toBeTruthy()
    expect(lowEnd().value).toBe('12')
  })

  it('tapping the style already in use changes nothing, even with edits', async () => {
    seedEdit()
    await openList()

    fireEvent.click(screen().getByRole('radio', { name: 'Standard' }))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useStore.getState().S.trainingStyle).toBe('standard')
    expect(useStore.getState().S.volumeRanges).toEqual({ chest: [12, 22] })
  })

  it('switches style at once when there are no edits', async () => {
    await openList()

    fireEvent.click(screen().getByRole('radio', { name: 'High volume' }))

    const S = useStore.getState().S
    expect(S.trainingStyle).toBe('high')
    expect(S.volumeRanges).toEqual({})
    expect(useUI.getState().sheets).toHaveLength(1)
    expect(rowFor('Chest').textContent).toContain('14 to 26')
  })

  it('asks before switching style over edits, and Cancel keeps both', async () => {
    seedEdit()
    await openList()
    fireEvent.click(screen().getByRole('radio', { name: 'High volume' }))

    expect(screen().getByRole('heading', { name: 'Switch to High volume?' })).toBeTruthy()
    expect(container.textContent).toContain('Switching style clears your edited volume ranges.')

    fireEvent.click(screen().getByRole('button', { name: 'Cancel' }))

    expect(useUI.getState().sheets).toHaveLength(1)
    expect(useStore.getState().S.trainingStyle).toBe('standard')
    expect(useStore.getState().S.volumeRanges).toEqual({ chest: [12, 22] })
  })

  it('confirming the switch changes style and clears the edits', async () => {
    seedEdit()
    await openList()
    fireEvent.click(screen().getByRole('radio', { name: 'High volume' }))
    fireEvent.click(screen().getByRole('button', { name: 'Switch style' }))

    expect(useStore.getState().S.trainingStyle).toBe('high')
    expect(useStore.getState().S.volumeRanges).toEqual({})
    expect(useUI.getState().sheets).toHaveLength(1)
  })

  it('Back to the style’s ranges clears every edit', async () => {
    seedEdit()
    await openList()

    fireEvent.click(screen().getByRole('button', { name: 'Back to the style’s ranges' }))

    expect(useStore.getState().S.volumeRanges).toEqual({})
    expect(screen().queryByRole('button', { name: 'Back to the style’s ranges' })).toBeNull()
    expect(rowFor('Chest').textContent).toContain('10 to 20')
  })
})

const rowFor = name => screen().getByRole('button', { name: new RegExp(name) })
