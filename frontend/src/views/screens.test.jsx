// @vitest-environment happy-dom
import { Suspense } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { cleanup, render, screen } from '@testing-library/react'
import { afterEach, expect, it, vi } from 'vitest'
import { History, warmScreens } from './screens.tsx'

afterEach(cleanup)

const open = () => render(<MemoryRouter><Suspense fallback="Loading"><History /></Suspense></MemoryRouter>)

it('shows a screen at once when it is already downloaded, with no loading page first', async () => {
  open()
  expect(screen.queryByText('Loading')).toBeTruthy()
  cleanup()
  warmScreens()
  await vi.waitFor(() => {
    cleanup()
    open()
    expect(screen.queryByText('Loading')).toBeNull()
  }, { timeout: 20000 })
  expect(screen.getByRole('heading', { level: 1, name: 'History' })).toBeTruthy()
})
