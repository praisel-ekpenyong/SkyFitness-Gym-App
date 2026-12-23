// @vitest-environment happy-dom
import { act, cleanup, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Heatmap from './Heatmap.tsx'
import Home from '../views/Home.tsx'
import { Calendar, RecapSheet } from '../sheets/history.tsx'
import Plan from '../views/Plan.tsx'
import Workout from '../views/Workout.tsx'
import { DEF } from '../lib/profile/index.ts'
import { useStore } from '../store/useStore.ts'
import { seedProfile } from '../test/seed-profile.js'

vi.mock('react-router-dom', () => ({ useNavigate: () => () => {} }))

const WEDNESDAY = new Date(2026, 6, 1, 23, 59, 30)
const THURSDAY = new Date(2026, 6, 2, 7)

const waitAMinute = () => vi.advanceTimersByTime(60_000)
const comeBackInTheMorning = () => {
  vi.setSystemTime(THURSDAY)
  document.dispatchEvent(new Event('visibilitychange'))
}

const HeatmapOfProfile = () => <Heatmap S={useStore(s => s.S)} onDay={() => {}} />

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  localStorage.clear()
  vi.useFakeTimers({ toFake: ['Date', 'setInterval', 'clearInterval'] })
  vi.setSystemTime(WEDNESDAY)
  useStore.getState().replaceState(structuredClone(DEF))
  seedProfile(s => {
    s.routines = [
      { id: 'push', name: 'Push', icon: 'barbell', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] },
      { id: 'pull', name: 'Pull', icon: 'barbell', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] },
    ]
    s.week = { 3: 'push', 4: 'pull' }
  })
})

afterEach(() => {
  cleanup()
  vi.useRealTimers()
})

describe.each([['midnight passes on screen', waitAMinute], ['Sky is shown again the next morning', comeBackInTheMorning]])('when %s', (_, pass) => {
  it('Home moves to the new day and its Routine', () => {
    const shows = (day, routine) => {
      expect(screen.getByText(day)).toBeTruthy()
      expect(screen.getByRole('heading', { name: routine })).toBeTruthy()
      expect(screen.getByRole('button', { current: 'date', name: day })).toBeTruthy()
    }
    render(<Home />)
    shows('Wednesday 1 July', 'Push')
    act(pass)
    shows('Thursday 2 July', 'Pull')
  })

  it('Start workout offers the new day’s Routine', () => {
    render(<Workout />)
    expect(screen.getByText('Wednesday · today is Push')).toBeTruthy()
    act(pass)
    expect(screen.getByText('Thursday · today is Pull')).toBeTruthy()
  })

  it('Plan marks the new day', () => {
    render(<Plan />)
    expect(screen.getByRole('button', { current: 'date', name: 'Wednesday: Push' })).toBeTruthy()
    act(pass)
    expect(screen.getByRole('button', { current: 'date', name: 'Thursday: Pull' })).toBeTruthy()
  })

  it('the heatmap marks the new day', () => {
    render(<HeatmapOfProfile />)
    const marked = () => screen.getByRole('img', { current: 'date' }).getAttribute('aria-label')
    expect(marked()).toBe('2026-07-01')
    act(pass)
    expect(marked()).toBe('2026-07-02')
  })

  it('an open calendar marks the new day', () => {
    render(<Calendar close={() => {}} />)
    const marked = () => screen.getByRole('button', { current: 'date' }).textContent
    expect(marked()).toBe('1')
    act(pass)
    expect(marked()).toBe('2')
  })
})

it('an open recap stops calling a month "So far" once it is over', () => {
  vi.setSystemTime(new Date(2026, 5, 30, 23, 59, 30))
  render(<RecapSheet close={() => {}} />)
  expect(screen.getByText('So far')).toBeTruthy()
  act(waitAMinute)
  expect(screen.getByRole('heading', { name: 'June 2026' })).toBeTruthy()
  expect(screen.queryByText('So far')).toBeNull()
})
