import { prepareBackup } from '../lib/profile/index.ts'
import { restoreMessage } from '../lib/backup-message.ts'
import { t } from '../lib/i18n.ts'
import { readTextFile } from '../platform/json-file.ts'
import { commitBackup } from '../store/restore.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { reportRestoreFailure } from '../components/refusal.ts'
import { confirmSheet } from './confirm.tsx'

function blockedByWorkout(): boolean {
  if (!useStore.getState().S.active) return false
  useUI.getState().toast(t('Finish or discard the workout in progress to restore a backup.'), 'failed')
  return true
}

export function chooseBackup(input: HTMLInputElement | null) {
  if (!blockedByWorkout()) input?.click()
}

export function restoreBackup(file: File | undefined) {
  if (!file || blockedByWorkout()) return
  const { toastSaved, closeToast } = useUI.getState()
  closeToast()
  readTextFile(file).then(text => {
    const prepared = prepareBackup(JSON.parse(text), Date.now())
    confirmSheet({
      title: t('Restore this backup?'), message: restoreMessage(useStore.getState().S, prepared), confirmText: t('Restore'), danger: true,
      onConfirm: () => {
        const skipped = commitBackup(prepared)
        toastSaved(skipped > 0 ? t('Backup restored ({0} skipped)', skipped) : t('Backup restored'))
      },
    })
  }).catch(reason => { reportRestoreFailure(reason, t('not a Sky backup')) })
}
