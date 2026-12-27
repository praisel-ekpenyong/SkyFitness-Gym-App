import { useSyncExternalStore } from 'react'
import { useUI } from '../store/useUI.ts'
import { fmtSec } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'

function subscribe(check: () => void) {
  const interval = setInterval(check, 250)
  document.addEventListener('visibilitychange', check)
  return () => {
    clearInterval(interval)
    document.removeEventListener('visibilitychange', check)
  }
}

export const RestOverTitle = () => <span role="alert" className="over-title">{t('Rest over')}</span>

export function RestOverBy() {
  const endsAt = useUI(s => s.restOver)
  const late = useSyncExternalStore(subscribe, () => (endsAt === null ? 0 : Math.max(0, Math.floor((Date.now() - endsAt) / 1000))))
  return <span>{`+${fmtSec(late)}`}</span>
}

export const RestOver = () => <div className="pair rest-over"><RestOverTitle /><RestOverBy /></div>
