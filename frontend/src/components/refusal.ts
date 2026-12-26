import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'

export function reportRefusal<R extends { ok: boolean }>(res: R): R {
  if (!res.ok) useUI.getState().toast(t('That didn’t save. Try again.'))
  return res
}

export function reportImportFailure(reason: unknown) {
  useUI.getState().toast(t('Import failed: {0}', reason instanceof Error ? reason.message : String(reason)))
}

export function reportRestoreFailure(reason: unknown) {
  useUI.getState().toast(t('Restore failed: {0}', reason instanceof Error ? reason.message : String(reason)))
}

export function reportShareFailure() {
  useUI.getState().toast(t('Couldn’t share the file. Try again.'))
}
