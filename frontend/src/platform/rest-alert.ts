import { MOBILE } from './mobile.ts'
import { t } from '../lib/i18n.ts'

const ALERT_ID = 200

let wanted: number | null = null
let queue = Promise.resolve()

async function apply(): Promise<void> {
  const { LocalNotifications } = await import('@capacitor/local-notifications')
  if (wanted !== null) {
    let perm = await LocalNotifications.checkPermissions()
    if (perm.display === 'prompt') perm = await LocalNotifications.requestPermissions()
    if (perm.display !== 'granted') return
  }
  if (wanted === null) {
    await LocalNotifications.cancel({ notifications: [{ id: ALERT_ID }] })
    return
  }
  if (wanted <= Date.now()) return
  const title = t('Time for your next set')
  await LocalNotifications.schedule({
    notifications: [{ id: ALERT_ID, title, body: title, schedule: { at: new Date(wanted), allowWhileIdle: true } }],
  })
}

function setWanted(endsAt: number | null): void {
  if (!MOBILE) return
  wanted = endsAt
  queue = queue.then(apply).catch(() => {})
}

export const scheduleRestAlert = (endsAt: number) => setWanted(endsAt)

export const cancelRestAlert = () => setWanted(null)

if (MOBILE && typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden && wanted !== null && wanted <= Date.now()) cancelRestAlert()
  })
}
