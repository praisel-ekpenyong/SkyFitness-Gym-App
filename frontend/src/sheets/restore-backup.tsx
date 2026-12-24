import { prepareBackup } from '../lib/profile/index.ts'
import { restoreMessage } from '../lib/backup-message.ts'
import { t } from '../lib/i18n.ts'
import { readTextFile } from '../platform/json-file.ts'
import { commitBackup } from '../store/restore.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { reportImportFailure } from '../components/refusal.ts'
import { confirmSheet } from './confirm.tsx'

export function restoreBackup(file: File | undefined) {
  if (!file) return
  const { toast } = useUI.getState()
  readTextFile(file).then(text => {
    const prepared = prepareBackup(JSON.parse(text), Date.now())
    confirmSheet({
      title: t('Import backup?'), message: restoreMessage(useStore.getState().S, prepared), confirmText: t('Import'), danger: true,
      onConfirm: () => {
        const skipped = commitBackup(prepared)
        toast(skipped > 0 ? t('Backup imported ({0} skipped)', skipped) : t('Backup imported'))
      },
    })
  }).catch(reportImportFailure)
}
