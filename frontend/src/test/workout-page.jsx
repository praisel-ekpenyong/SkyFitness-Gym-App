import { act } from 'react'
import { fireEvent, screen, within } from '@testing-library/react'
import { vi } from 'vitest'
import { useUI } from '../store/useUI.ts'
import { topSheet } from './sheet-host.jsx'

const page = () => within(document.querySelector('.pg.log'))

export const pageButton = name => page().getByRole('button', { name })
export const pageButtonIfAny = name => page().queryByRole('button', { name })

export const pastTapGuard = () => act(() => { vi.advanceTimersByTime(1000) })

export function tapPage(name) {
  pastTapGuard()
  fireEvent.click(pageButton(name))
}

export const logSet = () => tapPage('Log set')

export const setKey = () => pageButton(/^(Set \d+ of \d+|Warm-up set \d+|All sets done|Set done)$/)
export const exerciseKey = () => pageButton(/^Exercise \d+ of \d+$/)

function openFrom(key) {
  fireEvent.click(key)
  return within(topSheet())
}

export const openSets = () => openFrom(setKey())
export const openMenu = () => openFrom(pageButton('Edit exercise'))
export const openOverview = () => openFrom(exerciseKey())

export const closeTop = () => act(() => { useUI.getState().closeSheet(useUI.getState().sheets.at(-1).id) })

export const exerciseShown = () => page().getByRole('heading', { level: 2 }).textContent
export const clockText = () => screen.queryAllByRole('timer').map(el => el.textContent.match(/\d+:\d{2}/)?.[0]).at(0) ?? null
export const milestoneText = () => page().queryByRole('status', { name: /^Milestone: / })?.textContent ?? null
