import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'

export function reportRefusal<R extends { ok: boolean }>(res: R): R {
  if (!res.ok) useUI.getState().toast(t('That didn’t save. Try again.'))
  return res
}
