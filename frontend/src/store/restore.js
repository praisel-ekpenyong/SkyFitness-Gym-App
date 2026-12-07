import { freshProfile, validateBackup, sanitizeRestorePayload } from '../lib/profile/index.js'
import { useStore } from './useStore.js'
import { useUI } from './useUI.js'
import { t } from '../lib/i18n.js'

/**
 * Replaces the Profile with a validated, sanitised backup and toasts the outcome.
 * @param {unknown} data - Parsed backup file.
 * @returns {number} How many records the backup lost to sanitising.
 */
export function restoreFromBackup(data) {
  validateBackup(data)
  const { clean, skipped } = sanitizeRestorePayload(data)
  useStore.getState().replaceState(clean)
  if (skipped > 0) useUI.getState().toast(t('Backup imported ({0} skipped)', skipped))
  else useUI.getState().toast(t('Backup imported'))
  return skipped
}

export function resetProfile() {
  useStore.getState().replaceState(freshProfile())
}
