import { freshProfile, prepareBackup } from '../lib/profile/index.js'
import { useStore } from './useStore.js'
import { useUI } from './useUI.js'
import { t } from '../lib/i18n.js'

/** @typedef {import('../lib/profile/backup.js').PreparedBackup} PreparedBackup */

/**
 * @param {PreparedBackup} prepared
 * @returns {number}
 */
export function commitBackup(prepared) {
  useStore.getState().replaceState(prepared.profile)
  if (prepared.skipped > 0) useUI.getState().toast(t('Backup imported ({0} skipped)', prepared.skipped))
  else useUI.getState().toast(t('Backup imported'))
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
