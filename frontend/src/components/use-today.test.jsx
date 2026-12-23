// @vitest-environment happy-dom
import { act, cleanup, render, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Heatmap from './Heatmap.tsx'
import Home from '../views/Home.tsx'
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
    const { container } = render(<Home />)
    const read = () => [
      container.querySelector('.home-date').textContent,
      container.querySelector('.home-hero-title').textContent,
      container.querySelector('.wday.today .num').textContent,
    ]
    expect(read()).toEqual(['Wednesday 1 July', 'Push', '1'])
    act(pass)
    expect(read()).toEqual(['Thursday 2 July', 'Pull', '2'])
  })

  it('Start workout offers the new day’s Routine', () => {
    const { container } = render(<Workout />)
    expect(within(container).getByText('Wednesday · today is Push')).toBeTruthy()
    act(pass)
    expect(within(container).getByText('Thursday · today is Pull')).toBeTruthy()
  })

  it('Plan marks the new day', () => {
    const { container } = render(<Plan />)
    const marked = () => container.querySelector('[aria-current="date"] .wk-day').textContent
    expect(marked()).toBe('Wednesday · Today')
    act(pass)
    expect(marked()).toBe('Thursday · Today')
  })

  it('the heatmap marks the new day', () => {
    const { container } = render(<HeatmapOfProfile />)
    const marked = () => container.querySelector('.hm-c.today').getAttribute('aria-label')
    expect(marked()).toBe('2026-07-01')
    act(pass)
    expect(marked()).toBe('2026-07-02')
  })
})
