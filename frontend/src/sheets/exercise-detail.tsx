import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { fmtVol, sentenceCase } from '../lib/format.ts'
import { fmtDate } from '../lib/dates.ts'
import { WEIGHT_NUDGE } from '../lib/units.ts'
import { setLabel } from '../lib/set-label.ts'
import { best as bestOf, best1RM, lastExerciseWorkout } from '../lib/training-log.ts'
import { t } from '../lib/i18n.ts'
import Media from '../components/Media.tsx'
import Icon from '../components/Icon.tsx'
import { Button, Stepper } from '../components/ui.tsx'
import { muscleName, primaryMuscleOf, secondaryMusclesOf } from '../lib/muscles.ts'
import { estimate1RM, REP_CAP } from '../lib/onerm.ts'
import { strengthLevelOf } from '../lib/strength-level.ts'
import { ExerciseStrengthLine } from '../components/StrengthLine.tsx'
import { addToRoutineSheet } from './add-to-routine.tsx'
import { customExSheet, deleteCustomEx } from './custom-exercise.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { CustomExercise } from '../lib/types.ts'

interface OneRMProps { ex: CustomExercise }

function OneRM({ ex }: OneRMProps) {
  const st = useStore(s => s.S)
  const best = best1RM(st, ex.id)
  const [w, setW] = useState(best ? best.weight : bestOf(st, ex.id) || 20)
  const [r, setR] = useState(best ? best.r : 5)
  const est = estimate1RM(w, r)
  if (catalogueOfProfile(st).isBodyweight(ex) && !best) return null
  return <>
    <h4 className="sec">{t('Estimated 1RM')}</h4>
    {best && <div className="onerm-now">
      {t('From your log:')} <b className="record">{fmtVol(best.est, st.unit)}</b>
      <span className="dim"> · {t('{0} × {1} on {2}', fmtVol(best.weight, st.unit), best.r, fmtDate(best.date, true))}</span>
    </div>}
    <div className="row cfgrow onerm-in">
      <Stepper label={t('Weight ({0})', st.unit)} value={w} step={WEIGHT_NUDGE} onChange={setW} />
      <Stepper label={t('Reps')} value={r} step={1} decimal={false} onChange={setR} />
    </div>
    <div className="row between onerm-out">
      <span className="muted small">{t('Estimate')}</span>
      <b className="onerm-est">{est === null ? '—' : fmtVol(est, st.unit)}</b>
    </div>
    <div className="small dim">{est === null
      ? t('Enter a weight and 1–{0} reps — beyond that an estimate is guesswork.', REP_CAP)
      : t('Epley formula — a calculation from one set, not a tested max.')}</div>
  </>
}

interface ExerciseDetailProps { ex: CustomExercise, close: () => void }

export function ExerciseDetail({ ex, close }: ExerciseDetailProps) {
  const steps = ex.st || []
  const st = useStore(s => s.S)
  const last = lastExerciseWorkout(st, ex.id)
  const best = bestOf(st, ex.id)
  const strength = strengthLevelOf(st, ex.id, Date.now())
  const favs = st.favorites || []
  const isFav = favs.includes(ex.id)
  const catalogue = useCatalogue()
  const isCardioEx = catalogue.isCardio(ex)
  const primary = primaryMuscleOf(ex)
  const primaryName = primary ? muscleName(primary) : null
  const secondaries = secondaryMusclesOf(ex)
  return <>
    <div className="row between sheet-title-row">
      <h3 className="flush">{ex.name}</h3>
      <button
        className={'iconbtn bare' + (isFav ? ' on-ss' : '')}
        aria-label={isFav ? t('Remove from favorites') : t('Add to favorites')}
        onClick={() => {
          reportRefusal(useStore.getState().actProfile({ type: 'toggleFavorite', id: ex.id }))
        }}
      >
        <Icon name={isFav ? 'starFill' : 'star'} />
      </button>
    </div>
    <Media ex={ex} />
    <div className="row detail-tags">
      {isCardioEx ? (
        <span className="tag strong">{t('Cardio')}</span>
      ) : (
        primaryName && <span className="tag strong nocap">{t('Primary: {0}', sentenceCase(primaryName))}</span>
      )}
      {ex.eq && <span className="tag nocap">{sentenceCase(t(ex.eq))}</span>}
      {!isCardioEx && secondaries.map((s, i) => <span key={i} className="tag nocap">{t('Secondary: {0}', sentenceCase(muscleName(s)))}</span>)}
    </div>
    {ex.desc && <div className="exnote">{ex.desc}</div>}
    {best > 0 && <div className="small row best-line"><Icon name="trophy" /><span>{t('Best')} <b>{fmtVol(best, st.unit)}</b>{last ? ` · ${t('last {0} · {1}', fmtDate(last.date), last.sets.map(s => setLabel(ex.id, s, catalogue, last.target)).join(', '))}` : ''}</span></div>}
    {strength && <ExerciseStrengthLine reading={strength} unit={st.unit} />}
    <div className="gap8" />
    <Button variant="primary" icon="plus" onClick={() => addToRoutineSheet(ex)}>{t('Add to a routine')}</Button>
    {ex.custom && <div className="split">
      <Button icon="pencil" onClick={() => { close(); customExSheet(ex) }}>{t('Edit')}</Button>
      <Button variant="danger" icon="trash" onClick={() => deleteCustomEx(ex, close)}>{t('Delete')}</Button>
    </div>}
    {!isCardioEx && <OneRM ex={ex} />}
    {steps.length > 0 && <><h4 className="sec">{t('How to')}</h4><ol className="steps-list">{steps.map((s, i) => <li key={i}>{s}</li>)}</ol></>}
  </>
}
export const exerciseDetailSheet = (ex: CustomExercise) => useUI.getState().openSheet(close => <ExerciseDetail ex={ex} close={close} />)
