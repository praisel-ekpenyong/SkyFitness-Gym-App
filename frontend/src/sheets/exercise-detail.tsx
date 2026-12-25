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
import { exercisePhoto } from '../lib/exercise-photo.ts'
import { plannedMode } from '../lib/set-row.ts'
import { selectExerciseStats } from '../lib/stats-selectors.ts'
import { bestUnweighted } from '../lib/stats.ts'
import LineChart from '../components/LineChart.tsx'
import Media from '../components/Media.tsx'
import { Heading } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import Icon from '../components/Icon.tsx'
import { Button, Stepper } from '../components/ui.tsx'
import { muscleName, primaryMuscleOf, secondaryMusclesOf } from '../lib/muscles.ts'
import { estimate1RM, REP_CAP } from '../lib/onerm.ts'
import { strengthLevelOf } from '../lib/strength-level.ts'
import { ExerciseStrengthLine } from '../components/StrengthLine.tsx'
import { workoutDetailSheet } from './history.tsx'
import { addToRoutineSheet } from './add-to-routine.tsx'
import { customExSheet, deleteCustomEx } from './custom-exercise.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { CustomExercise } from '../lib/types.ts'

interface OneRMProps { ex: CustomExercise }

function OneRM({ ex }: OneRMProps) {
  const st = useStore(s => s.S)
  const best = best1RM(st, ex.id)
  const loaded = bestOf(st, ex.id)
  const [w, setW] = useState<number | undefined>(best ? best.weight : loaded || undefined)
  const [r, setR] = useState<number | undefined>(best?.r ?? (loaded ? 5 : undefined))
  const est = estimate1RM(w, r)
  if (catalogueOfProfile(st).isBodyweight(ex) && !best) return null
  return <>
    <h2 className="subhead">{t('Estimated 1RM')}</h2>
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
      ? t('Enter a weight and 1–{0} reps. Above that, the estimate is a guess.', REP_CAP)
      : t('Worked out from one set with the Epley formula. It is not a tested max.')}</div>
  </>
}

const muscleLine = (ex: CustomExercise, cardio: boolean) => {
  const primary = primaryMuscleOf(ex)
  return cardio ? t('Cardio') : sentenceCase([primary, ...secondaryMusclesOf(ex)].filter(m => m != null).map(m => muscleName(m).toLowerCase()).join(', '))
}

interface HowToProps { ex: CustomExercise }

export function HowTo({ ex }: HowToProps) {
  const cardio = useCatalogue().isCardio(ex)
  const steps = ex.st || []
  return <>
    <div className="sheet-top"><h3>{t('How to')}</h3><span className="grey">{muscleLine(ex, cardio)}</span></div>
    <Media ex={ex} />
    {ex.desc && <div className="exnote">{ex.desc}</div>}
    {steps.length > 0 ? <ol className="steps-list">{steps.map((s, i) => <li key={i}><span>{s}</span></li>)}</ol>
      : !ex.gif && !ex.desc && <p className="para">{t('No instructions for this exercise.')}</p>}
  </>
}
export const howToSheet = (ex: CustomExercise) => useUI.getState().openSheet(() => <HowTo ex={ex} />)

interface ExerciseDetailProps { ex: CustomExercise, close: () => void }

function ExerciseFacts({ ex, reading, now, close }: ExerciseDetailProps & { reading: ReturnType<typeof selectExerciseStats>, now: number }) {
  const st = useStore(s => s.S)
  const catalogue = useCatalogue()
  const last = lastExerciseWorkout(st, ex.id)
  const latest = reading?.recent.at(0)?.workout
  const mode = reading?.points.length ? reading.mode : plannedMode(ex, catalogue)
  const strength = strengthLevelOf(st, ex.id, now)
  const cardio = catalogue.isCardio(ex)
  return <>
    {last && latest && <button type="button" className="para last-line" onClick={() => workoutDetailSheet(latest)}>
      <span>{t('Last on {0}: {1}', fmtDate(last.date), last.sets.map(s => setLabel(ex.id, s, catalogue, last.target)).join(', '))}</span><Icon name="chevronRight" />
    </button>}
    {!cardio && <p className="para">{t('Works {0}.', muscleLine(ex, false).toLowerCase())}</p>}
    {strength && <ExerciseStrengthLine reading={strength} unit={st.unit} />}
    {mode === 'reps' && <OneRM ex={ex} />}
    {ex.custom && <div className="split list-head">
      <Button icon="pencil" onClick={() => customExSheet(ex, saved => { close(); exerciseDetailSheet(saved) }, undefined, close)}>{t('Edit')}</Button>
      <Button variant="danger" icon="trash" onClick={() => deleteCustomEx(ex, close)}>{t('Delete')}</Button>
    </div>}
  </>
}

function ExerciseBar({ id, close }: { id: string, close: () => void }) {
  const isFav = useStore(s => (s.S.favorites || []).includes(id))
  return <div className="ohead">
    <button type="button" className="iconbtn" aria-label={t('Close')} onClick={close}><Icon name="chevronDown" /></button>
    <span />
    <button type="button" className="iconbtn" aria-label={isFav ? t('Unsave exercise') : t('Save exercise')} aria-pressed={isFav}
      onClick={() => reportRefusal(useStore.getState().actProfile({ type: 'toggleFavorite', id: id }))}><Icon name={isFav ? 'starFill' : 'star'} /></button>
  </div>
}

interface BestLineProps { best: number, reading: ReturnType<typeof selectExerciseStats>, unit: string }

function BestLine({ best, reading, unit }: BestLineProps) {
  const shown = best > 0 ? { value: best, unit: reading?.unit ?? unit } : bestUnweighted(reading)
  return shown && <span className="neon semi">{t('Best {0}', fmtVol(shown.value, shown.unit))}</span>
}

export function ExerciseDetail({ ex, close }: ExerciseDetailProps) {
  const st = useStore(s => s.S)
  const catalogue = useCatalogue()
  const now = Date.now()
  const best = bestOf(st, ex.id)
  const reading = selectExerciseStats(st, ex.id, { now })
  const cardio = catalogue.isCardio(ex)
  const primary = primaryMuscleOf(ex)
  const benchPress = primary === 'chest' && ex.eq === 'barbell'
  const photo = benchPress ? 'bench' : exercisePhoto(ex, plannedMode(ex, catalogue))
  const cropClass = benchPress ? 'exercise' : 'exercise-any log-' + photo
  const facts = [cardio ? t('Cardio') : primary && muscleName(primary), ex.eq && t(ex.eq).toLowerCase()].filter(Boolean).join(', ')
  return <div className="pg open ex-pg">
    <Photo name={photo} crop={cropClass} />
    <ExerciseBar id={ex.id} close={close} />
    <div className="open-head">
      {(ex.gif || ex.st?.length || ex.desc) && <button type="button" className="playkey" aria-label={t('How to do it')} onClick={() => howToSheet(ex)}><Icon name="play" /></button>}
      <Heading size="name" lines={2}>{ex.name}</Heading>
    </div>
    <div className="pair open-line">
      <span>{sentenceCase(facts)}</span>
      <BestLine best={best} reading={reading} unit={st.unit} />
    </div>
    {reading && reading.points.length > 1 && <LineChart points={reading.points} h={200} unit={reading.unit} />}
    <ExerciseFacts ex={ex} reading={reading} now={now} close={close} />
    <div className="pinned"><Button className="go" onClick={() => addToRoutineSheet(ex)}>{t('Add to a routine')}</Button></div>
  </div>
}
export const exerciseDetailSheet = (ex: CustomExercise) => useUI.getState().openSheet(close => <ExerciseDetail ex={ex} close={close} />, { kind: 'full' })
