import { useEffect, useState } from 'react'
import type { CSSProperties } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { countUnit, durPart, fmtLoad, fmtNum, fmtSigned, fmtVol, sentenceCase, setCount } from '../lib/format.ts'
import { todayISO, workoutTimestamp } from '../lib/dates.ts'
import { lineEm } from '../lib/name-fit.ts'
import { mostReps, selectExerciseStats } from '../lib/stats-selectors.ts'
import { round2 } from '../lib/units.ts'
import { latestWeighIn } from '../lib/bodyweight.ts'
import { activeWorkoutView, pinHolds, pinOf, routineAtStart } from '../lib/active-workout.ts'
import { defaultConfig, freestyleConfig, seedForReplacement } from '../lib/target-config.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { metricRowsForEntry, workSets } from '../lib/set-row.ts'
import { workoutSummary } from '../lib/workout-summary.ts'
import { progressClass, progressionPresentation } from '../components/prescription-presentation.ts'
import { readProspectivePrescription } from '../lib/prospective-prescription.ts'
import { t } from '../lib/i18n.ts'
import { nav } from '../platform/nav.ts'
import Icon from '../components/Icon.tsx'
import Photo from '../components/Photo.tsx'
import { Button, Switch, TextArea } from '../components/ui.tsx'
import SessionMuscleDistribution from '../components/SessionMuscleDistribution.tsx'
import { confirmSheet } from './confirm.tsx'
import { weighInSheet } from './bodyweight.tsx'
import { exercisePicker } from './exercise-picker.tsx'
import { exConfigSheet } from './exercise-config.tsx'
import { replaceFlow } from './replace-flow.ts'
import type { CustomExercise, Profile, Workout } from '../lib/types.ts'
import type { RoutineSync } from '../lib/active-finish.ts'
import type { ActResult } from '../lib/active-act.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'

type Pin = ReturnType<typeof pinOf>


export const toastWorkoutChanged = () => useUI.getState().toast(t('The workout changed. Try again.'))

export function startFlow(routineId?: string | null) {
  const { S } = useStore.getState()
  const weighed = latestWeighIn(S)
  if (weighed && weighed.date === todayISO()) return beginWorkout(routineId, weighed.weight)
  if (S.askWeighIn === false) return beginWorkout(routineId, null)
  weighInSheet({ required: true, onDone: bw => beginWorkout(routineId, bw) })
}
export function beginWorkout(routineId?: string | null, bw?: number | null) {
  if (!useStore.getState().act({ type: 'begin', routineId, bw }).ok) toastWorkoutChanged()
  nav('/workout')
}
interface ExerciseNoteSheetProps { entryIdx: number, pin: Pin, close: () => void }

export function ExerciseNoteSheet({ entryIdx, pin, close }: ExerciseNoteSheetProps) {
  const st = useStore(s => s.S)
  const A = st.active
  const entry = A?.entries?.[entryIdx]
  const ex = entry && (catalogueOfProfile(st).get(entry.id) || { name: entry.id })
  const [val, setVal] = useState(entry?.notes || '')
  useEffect(() => { if (!entry) close() }, [!entry, close])

  if (!entry || !ex) return null

  const send = (text: string) => {
    if (!useStore.getState().act({ type: 'note', entry: entryIdx, text, pin }).ok) toastWorkoutChanged()
    close()
  }
  const save = () => send(val)
  const clear = () => send('')

  return <>
    <h3>{t('Note')} · {ex.name}</h3>
    <TextArea
      autoFocus
      aria-label={t('Exercise note')}
      placeholder={t('Notes, cues, or machine setup…')}
      maxLength={500}
      value={val}
      onChange={e => setVal(e.target.value)}
    />
    <div className="small dim char-count">{val.length}/500</div>
    <Button variant="primary" onClick={save}>{t('Save note')}</Button>
    {entry.notes ? <>
      <div className="gap8" />
      <Button variant="ghost" className="dim" onClick={clear}>{t('Clear note')}</Button>
    </> : null}
  </>
}
export const exerciseNoteSheet = (entryIdx: number) => {
  const pin = pinOf(useStore.getState().S.active, entryIdx)
  useUI.getState().openSheet(close => <ExerciseNoteSheet entryIdx={entryIdx} pin={pin} close={close} />)
}

interface WorkoutCompleteProps { close: () => void }

function addActiveExercise() {
  const { S } = useStore.getState()
  const { active } = S
  if (!active) return
  exercisePicker(ex => exConfigSheet(ex, {
    onSave: target => { if (!sendActive({ type: 'addExercise', exId: ex.id, target }).ok) toastWorkoutChanged() },
    routine: routineAtStart(active, S.routines),
    initial: active.routineId ? null : freestyleConfig(S, { id: ex.id, ...defaultConfig(ex.id, catalogueOfProfile(S)) }),
  }))
}

function WorkoutComplete({ close }: WorkoutCompleteProps) {
  return <div className="confirm">
    <h3>{t("That's everything")}</h3>
    <div className="confirm-msg">{t('Finish, or add another exercise.')}</div>
    <Button variant="primary" className="go" icon="flag" onClick={() => { close(); finishWorkout() }}>{t('Finish workout')}</Button>
    <div className="gap8" />
    <Button icon="plus" onClick={() => { close(); addActiveExercise() }}>{t('Add exercise')}</Button>
    <div className="gap8" />
    <Button variant="ghost" onClick={close}>{t('Continue workout')}</Button>
  </div>
}
export const workoutCompleteSheet = () => useUI.getState().openSheet(close => <WorkoutComplete close={close} />, { kind: 'center' })


const SYNC_LABEL: Record<string, (names: string[], change: { from?: number, to?: number }) => string> = {
  replaced: ([from, to]) => t('⇄ Replaced {0} → {1}', from, to),
  added: ([name]) => t('+ {0}', name),
  removed: ([name]) => t('\u2212 {0}', name),
  reordered: () => t('⇅ Reordered'),
  superset: names => t('Superset: {0}', names.join(' + ')),
  unlinkedSuperset: names => t('Unlinked superset: {0}', names.join(' + ')),
  sets: ([name], { from, to }) => t(to === 1 ? '{0}: {1} → {2} set' : '{0}: {1} → {2} sets', name, from, to),
  noteUpdated: ([name]) => t('{0}: note updated', name),
  noteRemoved: ([name]) => t('{0}: note removed', name),
}

interface FinishSummaryProps {
  w: Workout
  prs: string[]
  e1prs?: Array<{ id: string, est: number }>
  routineSync?: RoutineSync | null
  close: () => void
}

interface FinishLiftsProps { w: Workout, prs: string[], e1prs: Array<{ id: string, est: number }> }

function finishedLift(S: Profile, w: Workout, id: string): { y: number, unit: string, gain: number } | null {
  const stats = selectExerciseStats(S, id, { now: w.end ?? w.start })
  const points = stats?.points ?? []
  const at = points.findIndex(p => p.t === workoutTimestamp(w))
  if (stats && at >= 0) return { y: points[at].y, unit: stats.unit, gain: at > 0 ? round2(points[at].y - points[at - 1].y) : 0 }
  const reps = mostReps(w.entries.filter(e => e.id === id))
  return reps > 0 ? { y: reps, unit: t('reps'), gain: 0 } : null
}

function FinishLifts({ w, prs, e1prs }: FinishLiftsProps) {
  const st = useStore(s => s.S)
  const catalogue = useCatalogue()
  const lifts = [...new Set(w.entries.map(e => e.id))].flatMap(id => {
    const lift = finishedLift(st, w, id)
    return lift ? [{ id, name: catalogue.name(w.entries.find(e => e.id === id) ?? { id }), ...lift }] : []
  })
  return <div className="lines">
    {lifts.map(l => <div key={l.id} className="line"><span className="nm">{sentenceCase(l.name)}
      {prs.includes(l.id) && <span className="sub neon">{t('New record')}</span>}
      {e1prs.filter(p => p.id === l.id).map(p => <span key={p.id} className="sub">{t('Best estimated 1RM: {0}', fmtVol(p.est, st.unit))}</span>)}</span>
      {l.gain !== 0 && <span className={l.gain > 0 ? 'sm neon semi' : 'sm'}>{fmtSigned(l.gain, fmtLoad)}</span>}<span className="amt">{fmtLoad(l.y)}<i>{countUnit(l.y, l.unit)}</i></span></div>)}
  </div>
}

function NextTime({ w }: { w: Workout }) {
  const st = useStore(s => s.S)
  const progressionItems = readProspectivePrescription(w, st).progressionItems()
  if (!progressionItems.length) return null
  return <>
    <h2 className="subhead">{t('Next time')}</h2>
    <div
      className="progression-card progression-summary"
      role="list"
      aria-label={t('Progression summary')}
    >
      {progressionItems.map(item => {
        const { policyName, iconName, ariaLabel } = progressionPresentation(item)
        return (
          <div
            key={item.entryIdx}
            className="progression-item"
            role="listitem"
            aria-label={ariaLabel}
          >
            <div className="row between pi-head">
              <span className="pi-n">{sentenceCase(item.exName)}</span>
              <span className="tag nocap" aria-label={t('Progression policy: {0}', policyName)}>
                {policyName}
              </span>
            </div>
            <div className={'row pi-body' + progressClass(item)}>
              <Icon name={iconName} />
              <span>{item.text}</span>
            </div>
          </div>
        )
      })}
    </div>
  </>
}

function finishTotal(sum: { tonnage: number, workSets: number }, w: Workout, unit: string): { n: number, unit: string, caption: string } {
  if (sum.tonnage > 0) return { n: sum.tonnage, unit, caption: t('Total weight lifted') }
  const reps = w.entries.flatMap(e => metricRowsForEntry(e, 'reps')).reduce((n, s) => n + (Number(s.r) || 0), 0)
  if (reps > 0) return { n: reps, unit: reps === 1 ? t('rep') : t('reps'), caption: t('Total reps') }
  return { n: sum.workSets, unit: sum.workSets === 1 ? t('set') : t('sets'), caption: t('Sets done') }
}

export function FinishSummary({ w, prs, e1prs = [], routineSync = null, close }: FinishSummaryProps) {
  const st = useStore(s => s.S)
  const [syncChecked, setSyncChecked] = useState(false)
  const catalogue = useCatalogue()
  const sum = workoutSummary(st, w)
  const warmUps = sum.warmups
  const total = finishTotal(sum, w, st.unit)
  const volume = fmtNum(total.n)
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(volume) }
  const bests = new Set([...prs, ...e1prs.map(p => p.id)]).size
  const facts = [setCount(sum.workSets), ...durPart(sum.durationMs ?? 0)].join(', ')
  const syncRoutine = st.routines?.find(r => r.id === routineSync?.routineId)
  const syncName = (id: string): string => sentenceCase(catalogue.name(w.entries.find(e => e.id === id) ?? syncRoutine?.ex.find(e => e.id === id) ?? { id }))

  const onDismiss = () => {
    if (syncChecked && routineSync?.workoutId) {
      const res = useStore.getState().actRoutine({ type: 'syncFromWorkout', workoutId: routineSync.workoutId })
      useUI.getState().toast(res.ok ? t('Routine “{0}” updated', routineSync.routineName) : t('Routine “{0}” was not updated', routineSync.routineName))
    }
    close()
    nav('/home')
  }

  return <div className="pg open done-pg finish">
    <Photo name="proud" crop="done" />
    <h2 className="done-name finish-title">{w.name && <>{w.name}<br /></>}{t('done')}</h2>
    <div className="done-num" style={fit}><b>{volume}</b><i>{total.unit}</i></div>
    <p className="done-cap grey">{total.caption}</p>
    <div className="pair open-line">
      <span className={bests ? 'neon semi' : ''}>{bests ? t(bests === 1 ? '{0} new record' : '{0} new records', fmtNum(bests)) : t('Workout logged')}</span>
      <span className="grey">{facts}</span>
    </div>
    <FinishLifts w={w} prs={prs} e1prs={e1prs} />
    {warmUps > 0 && <p className="para">{t(warmUps === 1 ? '{0} warm-up' : '{0} warm-ups', fmtNum(warmUps))}</p>}
    <NextTime w={w} />
    <h2 className="subhead">{t('What you just trained')}</h2>
    <div className="finish-map">
      <SessionMuscleDistribution workout={w} body={st.body} />
    </div>
    {routineSync?.hasDiff && (
      <div className="sync-card">
        <div className="row between">
          <span className="sync-title">
            {t('Update routine “{0}”', routineSync.routineName)}
          </span>
          <Switch
            checked={syncChecked}
            onChange={setSyncChecked}
            label={t('Update routine “{0}”', routineSync.routineName)}
          />
        </div>
        {routineSync.changes?.length > 0 && (
          <div className="row sync-tags">
            {routineSync.changes.map((ch, idx) => (
              <span key={idx} className="tag nocap">
                {SYNC_LABEL[ch.kind](ch.ids.map(syncName), ch)}
              </span>
            ))}
          </div>
        )}
      </div>
    )}
    <div className="pinned finish-cta"><Button className="go" onClick={onDismiss}>{t('Done')}</Button></div>
  </div>
}
export function sendActive(command: ActiveCommand): ActResult {
  const res = useStore.getState().act(command, sendActive)
  if (res.effects.some(e => e.type === 'open-finish')) workoutCompleteSheet()
  return res
}
export function finishWorkout() {
  const A = useStore.getState().S.active
  if (!A) return
  const { finishGate, progress: prog } = activeWorkoutView(A)
  if (finishGate === 'empty' || finishGate === 'warmups-only') {
    confirmSheet(finishGate === 'warmups-only'
      ? { title: t('Only warm-ups logged so far'), message: t('Only warm-up sets are ticked. Finish the workout anyway?'), confirmText: t('Finish anyway'), onConfirm: doFinishWorkout }
      : { title: t('Nothing logged yet'), message: t('There are no sets to save. Discard this workout, or keep going?'), confirmText: t('Discard workout'), cancelText: t('Keep going'), danger: true, onConfirm: discardWorkout })
    return
  }
  if (finishGate === 'early') {
    confirmSheet({ title: t('Finish early?'), message: t('{0} logged, {1}. Finish the workout now?', setCount(prog.done), t('{0} still to do', fmtNum(prog.remaining))), confirmText: t('Finish workout'), onConfirm: doFinishWorkout })
    return
  }
  doFinishWorkout()
}
export function discardWorkout() {
  if (!useStore.getState().act({ type: 'discard' }).ok) toastWorkoutChanged()
  nav('/home')
}
function doFinishWorkout() {
  const { ok, result } = useStore.getState().act({ type: 'finish' })
  if (!ok) return toastWorkoutChanged()
  if (!result || !('workout' in result)) return
  const { workout, prs, e1prs, routineSync, routineProg } = result
  const w = { ...workout, routineProg }
  useUI.getState().openSheet(close => <FinishSummary w={w} prs={prs} e1prs={e1prs} routineSync={routineSync} close={close} />, { kind: 'full', locked: true })
}

export function replaceActiveExerciseFlow(idx: number, send: (command: ActiveCommand) => { ok: boolean } | undefined, startPin?: Pin) {
  if (typeof send !== 'function') throw new TypeError('Replacing an exercise needs the view\'s sender')
  const curS = useStore.getState().S
  if (!pinHolds(curS, startPin)) return toastWorkoutChanged()
  const A = curS?.active
  if (!A) return
  const entry = A.entries?.[idx]
  if (!entry) return
  const pin = startPin ?? pinOf(A, idx)

  const seed = (newEx: CustomExercise) => {
    const s = useStore.getState().S
    const act = s?.active
    const plannedCount = workSets(entry).length || (entry.sets || []).length
    const slot = { entries: act?.entries || [], index: idx }
    return seedForReplacement(s, newEx.id, act?.routineId, plannedCount, slot)
  }

  const proceedToPicker = () => {
    if (useUI.getState().work) send({ type: 'stopHold' })
    const s = useStore.getState().S
    replaceFlow({
      seed,
      commit: (newEx, cfg) => {
        if (!send({ type: 'replaceExercise', entry: idx, exId: newEx.id, target: cfg, pin })?.ok) toastWorkoutChanged()
      },
      routine: s?.active ? routineAtStart(s.active, s.routines) : null,
      actionLabel: t('Replace'),
    })
  }

  if (activeWorkoutView(A).hasPerformed[idx]) {
    confirmSheet({
      title: t('Replace {0}?', catalogueOfProfile(curS).name(entry.id)),
      message: t('The sets you logged for this exercise in this session will be lost.'),
      confirmText: t('Replace'),
      danger: true,
      onConfirm: proceedToPicker,
    })
  } else {
    proceedToPicker()
  }
}
