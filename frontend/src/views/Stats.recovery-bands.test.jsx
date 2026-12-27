// @vitest-environment happy-dom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import Stats from './Stats.tsx'
import Modals from '../components/Modals.tsx'
import { isoOf } from '../lib/dates.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { DEF, normalizeState } from '../lib/profile/index.ts'

const DAY = 24 * 60 * 60 * 1000

function installWorkout(ageMs) {
  const now = Date.now()
  const start = now - ageMs
  const S = normalizeState({
    ...DEF,
    workouts: [{
      id: 'band-check',
      date: isoOf(new Date(start)),
      start,
      unit: 'kg',
      entries: [{
        id: '1254',
        sets: [{ done: true, weight: 80, r: 8, rir: 2, unit: 'kg' }],
      }],
    }],
  }, now)
  useStore.setState({ S })
}

afterEach(() => {
  cleanup()
  useUI.setState({ sheets: [], progress: useUI.getInitialState().progress })
})

const showView = name => {
  fireEvent.click(screen.getByRole('button', { name: /^Sets in 1 month/ }))
  fireEvent.click(screen.getByRole('button', { name: new RegExp('^' + name) }))
}

const mapClass = muscle => muscle.getAttribute('class')

describe('Stats recovery map bands', () => {
  it('shows a one-set Fatigue score in the low band instead of scaling it to the whole map', async () => {
    installWorkout(0)
    render(<MemoryRouter initialEntries={['/stats?tab=muscles']}><Stats /><Modals /></MemoryRouter>)

    showView('Fatigue')
    const chest = await screen.findByRole('button', { name: 'Chest, Ready' })

    expect(mapClass(chest), 'the visible Fatigue level is conveyed by BodyMap color classes').toContain('l1')
  })

  it('shows retained strength in the correct fixed band after detraining', async () => {
    installWorkout(18 * DAY)
    render(<MemoryRouter initialEntries={['/stats?tab=muscles']}><Stats /><Modals /></MemoryRouter>)

    showView('Strength kept')
    const chest = await screen.findByRole('button', { name: /Chest, \d+%/ })

    expect(mapClass(chest), 'the visible Strength level is conveyed by BodyMap color classes').toContain('l3')
  })

  it('shows a muscle trained just now in the top Strength band', async () => {
    installWorkout(0)
    render(<MemoryRouter initialEntries={['/stats?tab=muscles']}><Stats /><Modals /></MemoryRouter>)

    showView('Strength kept')
    const chest = await screen.findByRole('button', { name: 'Chest, 100%' })

    expect(mapClass(chest), 'the visible Strength level is conveyed by BodyMap color classes').toContain('l4')
  })
})
