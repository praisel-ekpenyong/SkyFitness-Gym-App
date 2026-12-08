import { freshProfile, prepareBackup } from '../lib/profile/index.js'
import { useStore } from './useStore.js'
import { useUI } from './useUI.js'
import { t } from '../lib/i18n.js'

/** @typedef {import('../lib/profile/backup.js').PreparedBackup} PreparedBackup */

/**
 * The commit half of the Profile-in seam: replaces the Profile with a prepared backup and toasts
 * the outcome. It lives at the store edge because `lib/` may not import the store.
 * @param {PreparedBackup} prepared - A backup returned by `prepareBackup`.
 * @returns {number} How many rows the backup lost to the row predicates.
 */
export function commitBackup(prepared) {
  useStore.getState().replaceState(prepared.profile)
  if (prepared.skipped > 0) useUI.getState().toast(t('Backup imported ({0} skipped)', prepared.skipped))
  else useUI.getState().toast(t('Backup imported'))
  return prepared.skipped
}

/**
 * Prepares a parsed backup and replaces the Profile with it, toasting the outcome.
 * @param {unknown} data - Parsed backup file.
 * @returns {number} How many rows the backup lost to the row predicates.
 */
export function restoreFromBackup(data) {
  return commitBackup(prepareBackup(data, Date.now()))
}

export function resetProfile() {
  useStore.getState().replaceState(freshProfile())
}
