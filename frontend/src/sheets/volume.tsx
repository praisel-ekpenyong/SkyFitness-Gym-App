import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'
import { Button, Segmented, Stepper, Section, Row } from '../components/ui.tsx'
import { muscleName } from '../lib/muscles.ts'
import {
  STYLE_RANGES, TRAINING_STYLES, RANGED_MUSCLES, RANGE_MAX, trainingStyleOf, volumeRangeOf, validRangeEdit, hasRangeEdits,
  lowPinned, trainingStyleName,
} from '../lib/volume-ranges.ts'
import { confirmSheet } from './confirm.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { TrainingStyle } from '../lib/types.ts'

interface RangeEditSheetProps { slug: string, close: () => void }

export function RangeEditSheet({ slug, close }: RangeEditSheetProps) {
  const st = useStore(s => s.S)
  const style = trainingStyleOf(st)
  const styleRange = STYLE_RANGES[style][slug]
  const { range, edited } = volumeRangeOf(st, slug)
  const shown = range ?? styleRange
  const pinned = lowPinned(slug)
  const [low, setLow] = useState(shown[0])
  const [high, setHigh] = useState(shown[1])
  const capped = (v: number) => (v == null ? v : Math.min(RANGE_MAX, v))
  const valid = validRangeEdit(slug, [low, high])
  const save = () => {
    if (!valid) return
    reportRefusal(useStore.getState().actProfile({ type: 'setVolumeRange', slug, range: valid }))
    close()
  }
  const useStyle = () => {
    reportRefusal(useStore.getState().actProfile({ type: 'setVolumeRange', slug, range: styleRange }))
    close()
  }
  return <>
    <h3>{muscleName(slug)}</h3>
    <div className="sheet-sub">{t('Effective sets a week. The {0} style gives {1} to {2}.', trainingStyleName(style), styleRange[0], styleRange[1])}</div>
    <div className="row cfgrow">
      {!pinned && <Stepper label={t('Low end')} value={low} step={1} decimal={false} onChange={v => setLow(capped(v))} />}
      <Stepper label={t('High end')} value={high} step={1} decimal={false} onChange={v => setHigh(capped(v))} />
    </div>
    <div className="small dim cfg-note">{pinned
      ? t('Whole numbers from 0 to {0}. The low end stays at 0: pressing covers front delts.', RANGE_MAX)
      : t('Whole numbers from 0 to {0}, with the low end no higher than the high end.', RANGE_MAX)}</div>
    <Button variant="primary" onClick={save} disabled={!valid}>{t('Save')}</Button>
    {edited && <><div className="gap8" /><Button variant="ghost" onClick={useStyle}>{t('Use style range')}</Button></>}
  </>
}

function VolumeRangesSheet() {
  const st = useStore(s => s.S)
  const style = trainingStyleOf(st)
  const edits = hasRangeEdits(st)
  const pickStyle = (next: TrainingStyle) => {
    if (next === style) return
    if (!edits) { reportRefusal(useStore.getState().actProfile({ type: 'switchTrainingStyle', style: next })); return }
    confirmSheet({
      title: t('Switch to {0}?', trainingStyleName(next)),
      message: t('Switching style clears your edited volume ranges.'),
      confirmText: t('Switch style'),
      onConfirm: () => reportRefusal(useStore.getState().actProfile({ type: 'switchTrainingStyle', style: next })),
    })
  }
  return <>
    <h3>{t('Volume ranges')}</h3>
    <div className="sheet-sub">{t('Effective sets a week each muscle is aimed at. The training style sets every range; tap a muscle to change its own.')}</div>
    <Segmented className="seg-range" label={t('Training style')} value={style} onChange={pickStyle}
      options={TRAINING_STYLES.map(v => ({ value: v, label: trainingStyleName(v) }))} />
    <Section title={t('Muscles')} footer={t('Defaults follow Schoenfeld’s research: about 4 hard sets a week is enough to grow, and 10 to 20 brings most of the growth. The Pelland et al. meta-regression finds gains keep rising with more sets, at a slowing rate. Strength needs less. No studies count side or rear delts alone, so those ranges are a judgement call.')}>
      {RANGED_MUSCLES.map(slug => {
        const { range, edited } = volumeRangeOf(st, slug)
        const shown = range ?? STYLE_RANGES[style][slug]
        return <Row key={slug} title={muscleName(slug)} value={t('{0} to {1}', shown[0], shown[1])} accessory="chevron"
          onClick={() => useUI.getState().openSheet(close => <RangeEditSheet slug={slug} close={close} />)}>
          {edited && <span className="tag">{t('edited')}</span>}
        </Row>
      })}
    </Section>
    {edits && <><div className="gap8" /><Button variant="ghost" onClick={() => reportRefusal(useStore.getState().actProfile({ type: 'clearVolumeRanges' }))}>{t('Back to the style’s ranges')}</Button></>}
  </>
}
export const volumeRangesSheet = () => useUI.getState().openSheet(() => <VolumeRangesSheet />)
