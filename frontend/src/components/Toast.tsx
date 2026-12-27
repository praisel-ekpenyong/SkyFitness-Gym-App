import { useLayoutEffect, useRef, useState } from 'react'
import type { PointerEvent } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'
import { createMessageMotion } from '../platform/message-motion.ts'
import type { MessageMotion } from '../platform/message-motion.ts'
import Icon from './Icon.tsx'

export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const atRisk = useStore(s => s.storageHealth === 'at-risk')
  const claimsSaved = useUI(s => s.toastClaimsSaved)
  const stays = useUI(s => s.toastStays)
  const saidTone = useUI(s => s.toastTone)
  const closeToast = useUI(s => s.closeToast)
  const holdToast = useUI(s => s.holdToast)
  const releaseToast = useUI(s => s.releaseToast)
  const sheetOpen = useUI(s => s.sheets.length > 0)
  const [shown, setShown] = useState(msg)
  if (msg && msg !== shown) setShown(msg)
  const pill = useRef<HTMLDivElement>(null)
  const motion = useRef<MessageMotion | null>(null)
  const finger = useRef<number | null>(null)
  const up = !!msg
  const notSaved = atRisk && claimsSaved
  const tone = notSaved ? 'failed' : saidTone

  useLayoutEffect(() => {
    if (!pill.current) return
    const made = createMessageMotion(pill.current, () => setShown(''))
    motion.current = made
    return () => made.stop()
  }, [])
  useLayoutEffect(() => {
    const edge = sheetOpen ? 'top' : 'bottom'
    if (up) motion.current?.show(edge)
    else motion.current?.leave(edge)
  }, [up, sheetOpen])

  const onPointerDown = (e: PointerEvent<HTMLDivElement>) => {
    if (!up || finger.current !== null || e.button !== 0) return
    if (e.target instanceof Element && e.target.closest('button')) return
    finger.current = e.pointerId
    e.currentTarget.setPointerCapture?.(e.pointerId)
    holdToast()
    motion.current?.grab(e.clientY, e.timeStamp)
  }
  const onPointerMove = (e: PointerEvent) => {
    if (e.pointerId === finger.current) motion.current?.drag(e.clientY, e.timeStamp)
  }
  const letGo = (e: PointerEvent, cancelled: boolean) => {
    if (e.pointerId !== finger.current) return
    finger.current = null
    const swipedAway = motion.current?.drop(e.timeStamp)
    if (swipedAway && !cancelled) closeToast()
    else if (up) releaseToast()
  }

  return <div id="toast" data-over-modals="" className={(up ? 'show' : '') + (sheetOpen ? ' over-sheet' : '')}>
    <div ref={pill} className={'toast-pill' + (tone ? ' ' + tone : '')}
      onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={e => letGo(e, false)} onPointerCancel={e => letGo(e, true)}>
      {shown && tone && <Icon name={tone === 'done' ? 'check' : 'alert'} />}
      <output>{shown && notSaved ? t('Not saved on this phone') : shown}</output>
      {shown && stays && <button type="button" className="iconbtn bare" aria-label={t('Close message')} onClick={closeToast}><Icon name="xmark" /></button>}
    </div>
  </div>
}
