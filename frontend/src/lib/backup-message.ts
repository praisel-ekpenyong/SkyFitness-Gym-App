import { fmtDate, parseDay } from './dates.ts'
import { fmtNum, NBSP } from './format.ts'
import { t } from './i18n.ts'
import type { PreparedBackup } from './profile/backup.ts'
import type { Profile } from './types.ts'

const dayWithYear = (iso: string) => `${fmtDate(iso)} ${parseDay(iso).getFullYear()}`.replaceAll(' ', NBSP)

function logLine({ workouts }: Pick<Profile, 'workouts'>): string {
  const last = workouts.at(-1)
  if (!last) return t('no workouts')
  return workouts.length === 1
    ? t('1 workout, {0}', dayWithYear(last.date))
    : t('{0} workouts, last {1}', fmtNum(workouts.length), dayWithYear(last.date))
}

const damagedLine = (skipped: number) => t(skipped === 1 ? '{0} damaged record will be skipped.' : '{0} damaged records will be skipped.', fmtNum(skipped))

export function restoreMessage(current: Pick<Profile, 'workouts'>, { profile, skipped }: Pick<PreparedBackup, 'profile' | 'skipped'>): string {
  return [
    t('This replaces all current data with the backup file.'),
    ...(current.workouts.length ? [`${t('On this device: {0}', logLine(current))}\n${t('In the file: {0}', logLine(profile))}`] : []),
    ...(skipped > 0 ? [damagedLine(skipped)] : []),
  ].join('\n\n')
}
