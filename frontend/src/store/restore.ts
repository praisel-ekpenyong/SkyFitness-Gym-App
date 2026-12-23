import { freshProfile, prepareBackup } from '../lib/profile/index.ts'
import { useStore } from './useStore.ts'
import type { PreparedBackup } from '../lib/profile/backup.ts'

export function commitBackup(prepared: PreparedBackup): number {
  useStore.getState().replaceState(prepared.profile)
  return prepared.skipped
}

export function restoreFromBackup(data: unknown): number {
  return commitBackup(prepareBackup(data, Date.now()))
}

export function resetProfile(): void {
  useStore.getState().replaceState(freshProfile())
}
