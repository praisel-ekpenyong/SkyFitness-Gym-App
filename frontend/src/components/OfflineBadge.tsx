import { useSyncExternalStore } from 'react'
import { t } from '../lib/i18n.ts'

function subscribe(fn: () => void) {
  window.addEventListener('online', fn)
  window.addEventListener('offline', fn)
  return () => {
    window.removeEventListener('online', fn)
    window.removeEventListener('offline', fn)
  }
}

export default function OfflineBadge() {
  const online = useSyncExternalStore(subscribe, () => navigator.onLine, () => true)
  if (online) return null
  return <div className="offline-badge" role="status">{t('Offline · serving locally')}</div>
}
