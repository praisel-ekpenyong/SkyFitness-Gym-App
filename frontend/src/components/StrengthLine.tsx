import { t } from '../lib/i18n.ts'
import { fmtVol } from '../lib/format.ts'
import Icon from './Icon.tsx'
import { sexSheet } from '../sheets/profile.tsx'
import { STRENGTH_REASON } from '../lib/strength-level.ts'
import type { LiftReading, StrengthReason } from '../lib/strength-level.ts'

type StrengthReading = Omit<LiftReading, 'key' | 'name' | 'exId' | 'climb'>

export function strengthWordsOf(lift: StrengthReading, unit: string) {
  const { everTrained, trainedLately, current, peak, next } = lift
  return {
    currentLevel: current ? (current.level ? t(current.level) : t('Below Beginner')) : null,
    peak: peak?.level ? t('Peak {0}', t(peak.level)) : null,
    untrained: everTrained ? null : t('not trained yet'),
    lapsed: everTrained && !trainedLately ? t('not trained lately') : null,
    needsWeighIn: trainedLately && !current ? t('Needs a weigh-in near this lift') : null,
    next: next ? t('Next: {0} at {1}', t(next.level), fmtVol(next.weight, unit)) : null,
  }
}

export const AskSex = () => <div className="pair ask-row"><p className="para">{t('Set your sex to see strength levels.')}</p>
  <button type="button" className="linekey semi" onClick={sexSheet}>{t('Set sex')}<Icon name="chevronRight" /></button></div>

interface ExerciseStrengthLineProps { reading: StrengthReading & { reason: StrengthReason }, unit: string }

export function ExerciseStrengthLine({ reading, unit }: ExerciseStrengthLineProps) {
  const { reason, trainedLately } = reading
  if (reason === STRENGTH_REASON.sex) return <AskSex />
  if (reason === STRENGTH_REASON.weighIn) return <div className="small muted ex-strength">{t('Log a weigh-in to see strength levels.')}</div>
  const w = strengthWordsOf(reading, unit)
  const passedPeak = reading.peak?.level === reading.current?.level ? null : w.peak
  const parts = trainedLately
    ? [w.currentLevel ?? w.needsWeighIn, passedPeak, w.next]
    : [w.peak, w.lapsed ?? w.untrained]
  return <div className={'small ex-strength' + (trainedLately ? '' : ' dim')}>
    <span className="muted">{t('Strength')}</span> {parts.filter(Boolean).join(' · ')}
  </div>
}
