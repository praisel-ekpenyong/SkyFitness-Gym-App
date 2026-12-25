import { freshProfile, prepareBackup } from '../lib/profile/index.ts'
import { useStore } from './useStore.ts'
import { runEffects } from './effects.ts'
import type { PreparedBackup } from '../lib/profile/backup.ts'
import type { Profile } from '../lib/types.ts'

function replaceProfile(profile: Profile): void {
  runEffects([{ type: 'rest:stop' }, { type: 'hold:stop' }], () => useStore.getState().S)
  useStore.getState().replaceState(profile)
}

export function commitBackup(prepared: PreparedBackup): number {
  replaceProfile(prepared.profile)
  return prepared.skipped
}

export function restoreFromBackup(data: unknown): number {
  return commitBackup(prepareBackup(data, Date.now()))
}

export function resetProfile(): void {
  replaceProfile(freshProfile())
}
