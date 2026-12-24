// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import RestTimer from './RestTimer.tsx'
import { useUI } from '../store/useUI.ts'
import { useStore } from '../store/useStore.ts'
import { setNav } from '../platform/nav.ts'
import { DEF } from '../lib/profile/index.ts'

beforeEach(() => {
  useUI.setState({ timer: null, work: null })
  useStore.setState({ S: { ...DEF, active: { id: 'a', name: 'Push Day', date: '2026-07-01', routineId: null, bw: null, entries: [], cur: 0, start: 1 } } })
})

afterEach(() => {
  cleanup()
  setNav(null)
  useUI.setState({ timer: null, work: null })
})

describe('Resume bar', () => {
  it('names the running workout and goes back to it', () => {
    const go = vi.fn()
    setNav(go)
    render(<RestTimer resume />)
    expect(screen.getByText('Push Day')).toBeTruthy()
    fireEvent.click(screen.getByRole('button', { name: 'Resume workout' }))
    expect(go).toHaveBeenCalledWith('/workout')
  })

  it('stays beside the rest timer while the lifter rests', () => {
    useUI.setState({ timer: { left: 90, total: 90, endsAt: Date.now() + 90000 } })
    render(<RestTimer resume />)
    expect(screen.getByRole('timer')).toBeTruthy()
    expect(screen.getByRole('button', { name: 'Resume workout' })).toBeTruthy()
  })

  it('is absent when there is no workout to resume', () => {
    render(<RestTimer />)
    expect(screen.queryByRole('button', { name: 'Resume workout' })).toBeNull()
  })
})
