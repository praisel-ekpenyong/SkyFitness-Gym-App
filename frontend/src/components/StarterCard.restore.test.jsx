// @vitest-environment happy-dom
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import StarterCard from './StarterCard.tsx'
import Modals from './Modals.tsx'
import { useUI } from '../store/useUI.ts'
import { useStore } from '../store/useStore.ts'
import { backupJson, DEF } from '../lib/profile/index.ts'

beforeEach(() => {
  useUI.setState({ sheets: [] })
  useStore.getState().replaceState(JSON.parse(JSON.stringify(DEF)))
})
afterEach(cleanup)

it('restores a backup from the first screen, after asking', async () => {
  const saved = { ...JSON.parse(JSON.stringify(DEF)), routines: [{ id: 'r1', name: 'Old Push', icon: 'arm', ex: [{ id: '0025', sets: 3, reps: 8, weight: 60 }] }] }
  const { container } = render(<><StarterCard onBuild={() => {}} /><Modals /></>)
  expect(screen.getByRole('button', { name: 'Restore a backup' })).toBeTruthy()
  const picker = container.querySelector('input[type="file"]')
  fireEvent.change(picker, { target: { files: [new File([backupJson(saved)], 'sky-backup.json', { type: 'application/json' })] } })
  const confirm = await vi.waitFor(() => screen.getByRole('button', { name: 'Restore' }))
  expect(useStore.getState().S.routines).toEqual([])
  fireEvent.click(confirm)
  expect(useStore.getState().S.routines.map(r => r.name)).toEqual(['Old Push'])
})

it('neither opens the file picker nor reads a file while a workout is running', async () => {
  useStore.getState().act({ type: 'begin', routineId: null, bw: null })
  const { active } = useStore.getState().S
  const { container } = render(<><StarterCard onBuild={() => {}} /><Modals /></>)
  const picker = /** @type {HTMLInputElement} */ (container.querySelector('input[type="file"]'))
  const opened = vi.spyOn(picker, 'click')
  fireEvent.click(screen.getByRole('button', { name: 'Restore a backup' }))
  expect(opened).not.toHaveBeenCalled()
  expect(useUI.getState().toastMsg).toBe('Finish or discard the workout in progress to restore a backup.')
  fireEvent.change(picker, { target: { files: [new File([backupJson(DEF)], 'sky-backup.json', { type: 'application/json' })] } })
  await new Promise(resolve => setTimeout(resolve, 20))
  expect(useUI.getState().sheets).toEqual([])
  expect(useStore.getState().S.active).toEqual(active)
})
