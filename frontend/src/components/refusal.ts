import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'

export function reportRefusal<R extends { ok: boolean }>(res: R): R {
  if (!res.ok) useUI.getState().toast(t('That didn’t save. Try again.'), 'failed')
  return res
}

const reasonOf = (reason: unknown, notJson: string): string =>
  (reason instanceof SyntaxError ? notJson : reason instanceof Error ? reason.message : String(reason))

export function reportImportFailure(reason: unknown, notJson: string) {
  useUI.getState().toastUntilClosed(t('Import failed: {0}', reasonOf(reason, notJson)))
}

export function reportRestoreFailure(reason: unknown, notJson: string) {
  useUI.getState().toastUntilClosed(t('Restore failed: {0}', reasonOf(reason, notJson)))
}

export function reportShareFailure() {
  useUI.getState().toast(t('Couldn’t share the file. Try again.'), 'failed')
}
