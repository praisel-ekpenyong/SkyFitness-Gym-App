import { t } from '../lib/i18n.ts'
import { MOBILE as ENV_MOBILE } from '../lib/env.ts'
import { profileText } from '../lib/profile/text.ts'
import { reminderDays } from '../lib/reminder-days.ts'
import type { Profile } from '../lib/types.ts'

export const MOBILE = ENV_MOBILE

export const installed = () => ('standalone' in navigator && navigator.standalone === true) || !!window.matchMedia?.('(display-mode: standalone)').matches

const FILE = 'sky-state.json'

const NO_FILE = 'OS-PLUG-FILE-0008'

const isNoFile = (e: unknown): boolean => {
  const { code, message } = (e ?? {}) as { code?: unknown, message?: unknown }
  return code === NO_FILE || /does not exist/i.test(String(message))
}

async function nativeRead(): Promise<unknown> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  try {
    const r = await Filesystem.readFile({ path: FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return JSON.parse(r.data as string)
  } catch (e) {
    if (isNoFile(e)) return null
    throw e
  }
}

async function nativeSave(state: Profile): Promise<void> {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  await Filesystem.writeFile({ path: FILE, directory: Directory.Data, data: profileText(state), encoding: Encoding.UTF8 })
}

function reminderNotifications(S: Profile) {
  const r = S.reminder
  if (!r?.on) return null
  const [hour, minute] = (r.time || '08:00').split(':').map(Number)
  return reminderDays(S).map(({ day, routine }) => ({
    id: 100 + day,
    title: t('Workout day'),
    body: t('{0} is on the plan today — let’s go!', routine.name),
    schedule: { on: { weekday: day + 1, hour, minute }, allowWhileIdle: true },
  }))
}

let scheduledKey: string | null = null

export async function syncReminder(S: Profile, interactive = false): Promise<boolean> {
  const notifications = reminderNotifications(S)
  const key = JSON.stringify(notifications)
  if (!interactive && key === scheduledKey) return true
  scheduledKey = null
  try {
    const { LocalNotifications } = await import('@capacitor/local-notifications')
    await LocalNotifications.cancel({ notifications: [0, 1, 2, 3, 4, 5, 6].map(d => ({ id: 100 + d })) }).catch(() => {})
    if (!notifications) { scheduledKey = key; return true }
    let perm = await LocalNotifications.checkPermissions()
    if (perm.display !== 'granted' && interactive) perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return false
    if (notifications.length) await LocalNotifications.schedule({ notifications })
    scheduledKey = key
    return true
  } catch (e) { return false }
}

export const nativeSink = {
  id: 'native',
  rank: 1,
  read: nativeRead,
  async write(state: Profile) {
    const [saved] = await Promise.allSettled([nativeSave(state), syncReminder(state)])
    if (saved.status === 'rejected') throw saved.reason
  },
}

export async function shareExport(json: string, filename: string) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const w = await Filesystem.writeFile({ path: filename, directory: Directory.Cache, data: json, encoding: Encoding.UTF8 })
  await Share.share({ title: filename, url: w.uri })
}
