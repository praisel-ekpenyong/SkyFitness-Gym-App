// @vitest-environment happy-dom
import React from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it } from 'vitest'
import Stats from './Stats.jsx'
import { isoOf } from '../lib/dates.ts'
import { useStore } from '../store/useStore.js'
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

afterEach(() => cleanup())

const mapClass = muscle => muscle.getAttribute('class')

describe('Stats recovery map bands', () => {
  it('shows a one-set Fatigue score in the low band instead of scaling it to the whole map', async () => {
    installWorkout(0)
    render(<MemoryRouter><Stats /></MemoryRouter>)

    fireEvent.click(screen.getByRole('radio', { name: 'Fatigue' }))
    const chest = await screen.findByRole('button', { name: 'Chest, Ready' })

    expect(mapClass(chest), 'the visible Fatigue level is conveyed by BodyMap color classes').toContain('l1')
  })

  it('shows retained strength in the correct fixed band after detraining', async () => {
    installWorkout(18 * DAY)
    render(<MemoryRouter><Stats /></MemoryRouter>)

    fireEvent.click(screen.getByRole('radio', { name: 'Strength' }))
    const chest = await screen.findByRole('button', { name: /Chest, \d+%/ })

    expect(mapClass(chest), 'the visible Strength level is conveyed by BodyMap color classes').toContain('l3')
  })

  it('shows a muscle trained just now in the top Strength band', async () => {
    installWorkout(0)
    render(<MemoryRouter><Stats /></MemoryRouter>)

    fireEvent.click(screen.getByRole('radio', { name: 'Strength' }))
    const chest = await screen.findByRole('button', { name: 'Chest, 100%' })

    expect(mapClass(chest), 'the visible Strength level is conveyed by BodyMap color classes').toContain('l4')
  })
})
