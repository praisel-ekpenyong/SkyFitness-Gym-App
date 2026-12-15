import { freshProfile, prepareBackup } from '../lib/profile/index.js'
import { useStore } from './useStore.js'

/** @typedef {import('../lib/profile/backup.js').PreparedBackup} PreparedBackup */

/**
 * @param {PreparedBackup} prepared
 * @returns {number}
 */
export function commitBackup(prepared) {
  useStore.getState().replaceState(prepared.profile)
  return prepared.skipped
}

/**
 * @param {unknown} data
 * @returns {number}
 */
export function restoreFromBackup(data) {
  return commitBackup(prepareBackup(data, Date.now()))
}

export function resetProfile() {
  useStore.getState().replaceState(freshProfile())
}
