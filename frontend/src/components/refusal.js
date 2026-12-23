import { useUI } from '../store/useUI.js'
import { t } from '../lib/i18n.ts'

/**
 * @template {{ ok: boolean }} R
 * @param {R} res
 * @returns {R}
 */
export function reportRefusal(res) {
  if (!res.ok) useUI.getState().toast(t('That didn’t save. Try again.'))
  return res
}
