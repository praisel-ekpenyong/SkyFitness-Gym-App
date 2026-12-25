import { parseBackup } from '../lib/profile/backup.ts'
import { restoreMessage } from '../lib/backup-message.ts'
import { t } from '../lib/i18n.ts'
import { readTextFile } from '../platform/json-file.ts'
import { commitBackup } from '../store/restore.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { confirmSheet } from './confirm.tsx'

export function restoreBackup(file: File | undefined) {
  if (!file) return
  const { toast } = useUI.getState()
  readTextFile(file).then(text => {
    const prepared = parseBackup(text, Date.now())
    confirmSheet({
      title: t('Replace your data with this backup?'), message: restoreMessage(useStore.getState().S, prepared), confirmText: t('Replace my data'), danger: true,
      onConfirm: () => {
        const skipped = commitBackup(prepared)
        toast(skipped > 0 ? t('Backup restored ({0} skipped)', skipped) : t('Backup restored'))
      },
    })
  }).catch(e => toast(e instanceof Error ? t(e.message) : t('Sky can’t read that file. Try again.')))
}
