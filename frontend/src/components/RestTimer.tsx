import { useLayoutEffect, useState } from 'react'
import type { CSSProperties, ReactNode } from 'react'
import { nav } from '../platform/nav.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { fmtSec, fmtSigned } from '../lib/format.ts'
import { lineEm } from '../lib/name-fit.ts'
import { timerFraction } from '../lib/timer-scale.ts'
import { t } from '../lib/i18n.ts'
import { RestOver, RestOverBy, RestOverTitle } from './RestOver.tsx'
import { Button } from './ui.tsx'

interface TimerPanelProps { action?: ReactNode }

export function TimerPanel({ action }: TimerPanelProps) {
  const timer = useUI(s => s.timer)
  const work = useUI(s => s.work)
  const addRest = useUI(s => s.addRest)
  const stopRest = useUI(s => s.stopRest)
  const finishWorkEarly = useUI(s => s.finishWorkEarly)
  const stopWork = useUI(s => s.stopWork)
  const [movedTo, setMovedTo] = useState<number | null>(null)
  const on = work || timer
  if (!on) return null
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(fmtSec(on.left).replace(/\d/g, '0').replace(':', '.')) }
  const move = (sec: number) => {
    addRest(sec)
    setMovedTo(useUI.getState().timer?.left ?? null)
  }
  return <div className="tpanel" role="timer">
    <div className="tpanel-line">
      {work ? <button type="button" onClick={stopWork}>{t('Cancel')}</button>
        : <button type="button" onClick={() => move(-15)} aria-label={t('{0} seconds', fmtSigned(-15))}>{t('{0} s', fmtSigned(-15))}</button>}
      <div className="bar"><i className={!work && movedTo === on.left ? 'moved' : undefined} style={{ transform: `scaleX(${timerFraction(on.left, on.total)})` }} /></div>
      {!work && <button type="button" onClick={() => move(15)} aria-label={t('{0} seconds', fmtSigned(15))}>{t('{0} s', fmtSigned(15))}</button>}
    </div>
    <div className="tpanel-row">
      <div className="t" style={fit}>{fmtSec(on.left)}</div>
      {work ? <Button variant="primary" className="fit" onClick={finishWorkEarly}>{t('Done')}</Button>
        : action ?? <Button variant="primary" className="fit skip" onClick={stopRest}>{t('Skip rest')}</Button>}
    </div>
  </div>
}

interface RestTimerProps { resume?: boolean }

export default function RestTimer({ resume = false }: RestTimerProps) {
  const timing = useUI(s => !!(s.work || s.timer))
  const over = useUI(s => s.restOver !== null) && !timing
  const name = useStore(s => s.S.active?.name)
  useLayoutEffect(() => {
    document.body.classList.toggle('resting', timing)
    document.body.classList.toggle('rest-ended', over)
    return () => document.body.classList.remove('resting', 'rest-ended')
  }, [timing, over])
  if (!timing && !over && !resume) return null
  return <div id="timer" className={resume ? 'resumable' : undefined}>
    {resume && <div className="pair resume-line">
      {over ? <div className="resume-over">
        <RestOverTitle />
        <div className="grey"><span className="resume-name">{`${name},`}</span><RestOverBy /></div>
      </div> : <span className="semi resume-name">{name}</span>}
      <Button className="go fit" aria-label={t('Resume workout')} onClick={() => nav('/workout')}>{t('Resume')}</Button>
    </div>}
    {over && !resume && <RestOver />}
    <TimerPanel />
  </div>
}
