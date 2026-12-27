import { useStore } from '../store/useStore.ts'
import { t } from '../lib/i18n.ts'
import { backUp } from '../sheets/back-up.ts'
import { confirmSheet } from '../sheets/confirm.tsx'
import { Button } from './ui.tsx'

const title = () => t('Sky can’t save on this phone')
const risk = () => t('What you log now may be lost when you close Sky.')

export function StorageWarning() {
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  if (!atRisk) return null
  return <div role="alert" className="storage-warning">
    <b>{title()}</b>
    <p>{risk()}</p>
    <Button variant="primary" onClick={() => { void backUp() }}>{t('Back up now')}</Button>
  </div>
}

const explain = () => confirmSheet({
  title: title(), message: risk(), confirmText: t('Back up now'), cancelText: t('Not now'), onConfirm: () => { void backUp() },
})

export function StorageTag() {
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  if (!atRisk) return null
  return <div role="alert" className="storage-tag">
    <button type="button" aria-haspopup="dialog" onClick={explain}>{title()}</button>
  </div>
}
