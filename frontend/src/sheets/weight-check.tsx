import { useState } from 'react'
import { useUI } from '../store/useUI.ts'
import { weightDoubt } from '../lib/weight-doubt.ts'
import { fmtSigned, fmtVol, sentenceCase } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { HoldButton } from '../components/HoldButton.tsx'
import { Button, NumberField } from '../components/ui.tsx'
import { confirmSheet } from './confirm.tsx'
import type { activeEntriesView } from '../lib/active-workout.ts'
import type { Unit } from '../lib/types.ts'

const STEP = 2.5

interface MissingWeightProps { name: string, unit: Unit, onSave: (weight: number) => void, onNone: () => void, close: () => void }

export function MissingWeight({ name, unit, onSave, onNone, close }: MissingWeightProps) {
  const [weight, setWeight] = useState(0)
  const by = (dir: number) => setWeight(Math.max(0, weight + dir * STEP))
  return <>
    <h3>{t('How much weight?')}</h3>
    <div className="sheet-sub">{t('{0} is set to 0 {1}. Sky fills in the rest of your sets from this one.', name, unit)}</div>
    <div className="bwstep">
      <HoldButton className="bw-pm" aria-label={t('Decrease by {0} {1}', STEP, unit)} onStep={() => by(-1)}>{fmtSigned(-STEP)}</HoldButton>
      <label className="bw-read">
        <NumberField className="bw-num" value={weight} onChange={setWeight} aria-label={t('Weight ({0})', unit)} />
        <span className="u">{unit}</span>
      </label>
      <HoldButton className="bw-pm" aria-label={t('Increase by {0} {1}', STEP, unit)} onStep={() => by(1)}>{fmtSigned(STEP)}</HoldButton>
    </div>
    <div className="gap16" />
    <Button className="go" disabled={weight <= 0} onClick={() => { close(); onSave(weight) }}>{t('Log set')}</Button>
    <Button variant="ghost" className="dim" onClick={() => { close(); onNone() }}>{t('Log it without weight')}</Button>
  </>
}

type CheckedView = ReturnType<typeof activeEntriesView>[number]

export const missingWeightSheet = (view: CheckedView, onWeight: (weight: number) => void, onLog: () => void) =>
  useUI.getState().openSheet(close => <MissingWeight name={sentenceCase(view.ex.name)} unit={view.unit} close={close} onNone={onLog}
    onSave={weight => { onWeight(weight); onLog() }} />, { label: t('How much weight?') })

interface CheckedLog { view: CheckedView, set: number, onWeight: (weight: number) => void, onLog: () => void }

export function logChecked({ view, set, onWeight, onLog }: CheckedLog) {
  const doubt = weightDoubt(view, set)
  if (!doubt) { onLog(); return }
  if (doubt.kind === 'heavy') {
    confirmSheet({
      title: t('{0}, is that right?', fmtVol(doubt.weight, view.unit)),
      message: doubt.best > 0 ? t('Your best so far is {0}.', fmtVol(doubt.best, view.unit)) : t('That is heavier than most people ever lift.'),
      confirmText: t('Yes, log it'), cancelText: t('Change it'), onConfirm: onLog,
    })
    return
  }
  missingWeightSheet(view, onWeight, onLog)
}
