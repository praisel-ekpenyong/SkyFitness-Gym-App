import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { backupDue, backupSnoozed, snoozeBackup } from '../platform/storage.ts'
import { sharesFiles } from '../platform/json-file.ts'
import { DAY_MS, isoOf, parseDay, todayISO, workoutTimestamp } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { Button, SheetTop } from '../components/ui.tsx'
import { useTapGuard } from '../components/use-tap-guard.ts'
import { whenClosed } from './when-closed.ts'
import { backUp } from './back-up.ts'
import { offerInstall } from './install.tsx'
import type { Profile } from '../lib/types.ts'

const FIRST_BACKUP_AFTER = 3

const exportedAt = (lastExport: number | string) => (typeof lastExport === 'number' ? lastExport : parseDay(lastExport).getTime())

function sinceBackup(S: Profile, lastExport: number | string): string {
  const at = exportedAt(lastExport)
  const days = Math.round((parseDay(todayISO()).getTime() - parseDay(isoOf(new Date(at))).getTime()) / DAY_MS)
  const count = S.workouts.filter(w => workoutTimestamp(w) > at).length
  return count === 1
    ? t('Your last backup was {0} days ago. The workout since then is only on this phone.', days)
    : t('Your last backup was {0} days ago. The {1} workouts since then are only on this phone.', days, count)
}

function neverBackedUp(count: number): string {
  if (sharesFiles()) {
    return count === FIRST_BACKUP_AFTER
      ? t('Your first {0} workouts are only on this phone. Save a copy somewhere else, like iCloud Drive or Google Drive.', count)
      : t('Your {0} workouts are only on this phone. Save a copy somewhere else, like iCloud Drive or Google Drive.', count)
  }
  return count === FIRST_BACKUP_AFTER
    ? t('Your first {0} workouts are only on this phone. Download a copy, then keep it somewhere else, like Google Drive or your email.', count)
    : t('Your {0} workouts are only on this phone. Download a copy, then keep it somewhere else, like Google Drive or your email.', count)
}

function BackupAsk({ S, close }: { S: Profile, close: () => void }) {
  const guard = useTapGuard('ask', { fromStart: true })
  const save = guard.tap(() => {
    close()
    void backUp().then(saved => { if (!saved) snoozeBackup(null) })
  })
  return <>
    <SheetTop title={S.lastExport ? t('Time to back up') : t('Back up your log')} close={close} />
    <div className="sheet-sub">{S.lastExport ? sinceBackup(S, S.lastExport) : neverBackedUp(S.workouts.length)}</div>
    <div className="gap16" />
    <Button className="go" aria-disabled={guard.paused} onClick={save}>{t('Back up now')}</Button>
    <div className="gap8" />
    <Button variant="ghost" className="dim" aria-disabled={guard.paused} onClick={guard.tap(close)}>{t('Not now')}</Button>
  </>
}

function askForBackup(): boolean {
  const { S } = useStore.getState()
  const now = Date.now()
  if (!S.lastExport && S.workouts.length < FIRST_BACKUP_AFTER) return false
  if (!backupDue(S.lastExport, now) || backupSnoozed(now)) return false
  const sheet = useUI.getState().openSheet(close => <BackupAsk S={S} close={close} />)
  whenClosed(sheet, () => snoozeBackup(Date.now()))
  return true
}

export function remindAfterWorkout() {
  if (!askForBackup()) offerInstall()
}
