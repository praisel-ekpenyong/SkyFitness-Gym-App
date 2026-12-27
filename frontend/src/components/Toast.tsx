import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'

export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  const claimsSaved = useUI(s => s.toastClaimsSaved)
  const [shown, setShown] = useState(msg)
  if (msg && msg !== shown) setShown(msg)
  const clearOnceFaded = () => { if (!msg) setShown('') }
  return <output id="toast" data-over-modals="" className={msg ? 'show' : ''} onTransitionEnd={clearOnceFaded}>{shown && atRisk && claimsSaved ? t('Not saved on this phone') : shown}</output>
}
