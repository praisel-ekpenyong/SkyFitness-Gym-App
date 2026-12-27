import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { backupJson } from '../lib/profile/index.ts'
import { todayISO } from '../lib/dates.ts'
import { saveJsonFile } from '../platform/json-file.ts'
import { reportRefusal, reportShareFailure } from '../components/refusal.ts'
import { t } from '../lib/i18n.ts'

export async function backUp(): Promise<boolean> {
  const { S, actProfile } = useStore.getState()
  const at = Date.now()
  const saved = await saveJsonFile('sky-backup-' + todayISO() + '.json', backupJson({ ...S, lastExport: at }))
  if (saved === 'failed') { reportShareFailure(); return false }
  if (saved === 'cancelled') return false
  useUI.getState().toast(t('Backup saved'), 'done')
  reportRefusal(actProfile({ type: 'setField', field: 'lastExport', value: at }))
  return true
}
