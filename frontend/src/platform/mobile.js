import { t } from '../lib/i18n.js'
import { MOBILE as ENV_MOBILE } from '../lib/env.js'
import { reminderDays } from '../lib/reminder-days.js'

/** @typedef {import('../lib/types.js').Profile} Profile */

export const MOBILE = ENV_MOBILE

const FILE = 'sky-state.json'

/**
 * Restores the last natively saved snapshot from the app's private file on mobile builds.
 * @returns {Promise<Object|null>} Parsed snapshot, or null on first launch or when unreadable.
 */
export async function nativeLoad() {
  try {
    const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
    const r = await Filesystem.readFile({ path: FILE, directory: Directory.Data, encoding: Encoding.UTF8 })
    return JSON.parse(r.data)
  } catch (e) { return null }
}

/**
 * Mirrors a snapshot into the app's private file so the log survives WebView eviction, without disturbing the localStorage copy.
 * @param {Profile} state - State snapshot persisted as JSON.
 * @returns {Promise<void>} Resolves once the file write completes; rejects when the write fails so the drain can record it.
 */
export async function nativeSave(state) {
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
    // Capacitor weekdays are 1 (Sunday) … 7 (Saturday); S.week uses getDay() 0…6.
    schedule: { on: { weekday: day + 1, hour, minute }, allowWhileIdle: true },
  }))
}

/**
 * Builds an isolated reminder syncer with its own debounce key.
 * @returns {(S: Profile, interactive?: boolean) => Promise<boolean>}
 */
export function createReminderSync() {
  let scheduledKey = null

  /**
   * Schedules the weekly workout-day reminders on native builds. Web builds never call it: the Capacitor
   * web plugin cannot schedule a repeating notification and would show every one of them at once.
   * @param {Profile} S - The Profile.
   * @param {boolean} [interactive=false] - True when the lifter just switched the reminder on, so permission may be asked.
   * @returns {Promise<boolean>} False when permission is missing or scheduling failed.
   */
  return async function syncReminder(S, interactive = false) {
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
}

export const syncReminder = createReminderSync()

/**
 * Storage sink factory that mirrors snapshots to the app's private file and keeps workout reminders synced;
 * rejects only when the file write fails. Tests inject an isolated syncer.
 * @param {(S: Profile, interactive?: boolean) => Promise<boolean>} [sync]
 */
export function createNativeSink(sync = syncReminder) {
  return {
    id: 'native',
    async write(state) {
      const [saved] = await Promise.allSettled([nativeSave(state), sync(state)])
      if (saved.status === 'rejected') throw saved.reason
    },
  }
}

export const nativeSink = createNativeSink()

export async function shareExport(json, filename) {
  const { Filesystem, Directory, Encoding } = await import('@capacitor/filesystem')
  const { Share } = await import('@capacitor/share')
  const w = await Filesystem.writeFile({ path: filename, directory: Directory.Cache, data: json, encoding: Encoding.UTF8 })
  await Share.share({ title: filename, url: w.uri })
}
