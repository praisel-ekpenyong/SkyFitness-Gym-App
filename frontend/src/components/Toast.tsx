import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'

export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  const claimsSaved = useUI(s => s.toastClaimsSaved)
  const stays = useUI(s => s.toastStays)
  const closeToast = useUI(s => s.closeToast)
  const sheetOpen = useUI(s => s.sheets.length > 0)
  const [shown, setShown] = useState(msg)
  if (msg && msg !== shown) setShown(msg)
  const clearOnceFaded = () => { if (!msg) setShown('') }
  return <div id="toast" data-over-modals="" className={(msg ? 'show' : '') + (sheetOpen ? ' over-sheet' : '')} onTransitionEnd={clearOnceFaded}>
    <output>{shown && atRisk && claimsSaved ? t('Not saved on this phone') : shown}</output>
    {msg && stays && <button type="button" className="iconbtn bare" aria-label={t('Close message')} onClick={closeToast}><Icon name="xmark" /></button>}
  </div>
}
