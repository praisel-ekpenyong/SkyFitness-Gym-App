import { t } from '../lib/i18n.js'
import { MOBILE as ENV_MOBILE } from '../lib/env.js'
import { reminderDays } from '../lib/reminder-days.js'

/** @typedef {import('../lib/types.js').Profile} Profile */

export const MOBILE = ENV_MOBILE

const FILE = 'sky-state.json'

/** @returns {Promise<Object|null>} */
async function nativeRead() {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const r = await Filesystem.readFile({ path: FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return JSON.parse(r.data)
  } catch (e) { return null }
}

/**
 * @param {Profile} state
 * @returns {Promise<void>}
 */
async function nativeSave(state) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  await Filesystem.writeFile({ path: FILE, directory: Directory.Data, data: JSON.stringify(state), encoding: Encoding.UTF8 })
}

function reminderNotifications(S) {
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

let scheduledKey = null

/**
 * @param {Profile} S
 * @param {boolean} [interactive=false]
 * @returns {Promise<boolean>}
 */
export async function syncReminder(S, interactive = false) {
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
  async write(state) {
    const [saved] = await Promise.allSettled([nativeSave(state), syncReminder(state)])
    if (saved.status === 'rejected') throw saved.reason
  },
}

export async function shareExport(json, filename) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const w = await Filesystem.writeFile({ path: filename, directory: Directory.Cache, data: json, encoding: Encoding.UTF8 })
  await Share.share({ title: filename, url: w.uri })
}
