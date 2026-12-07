import { Fragment, useCallback, useEffect, useState } from 'react'
import { useStore, actActive } from '../store/useStore.js'
import { useCatalogue } from '../store/useCatalogue.js'
import { useUI } from '../store/useUI.js'
import { fmtNum, fmtVol, fmtDurParts } from '../lib/format.js'
import { fmtDate, todayISO } from '../lib/dates.js'
import { latestWeighIn } from '../lib/bodyweight.js'
import { activeWorkoutView, pinOf } from '../lib/active-workout.js'
import { seedForReplacement } from '../lib/target-config.js'
import { toTitleCase } from '../lib/routine-sync.js'
import { catalogueOfProfile } from '../lib/catalogue.js'
import { workSets } from '../lib/set-row.js'
import { workoutSummary } from '../lib/workout-summary.js'
import { progressClass, progressionPresentation } from '../components/prescription-presentation.js'
import { readProspectivePrescription } from '../lib/prospective-prescription.js'
import { t } from '../lib/i18n.js'
import { nav } from '../platform/nav.js'
import Icon from '../components/Icon.jsx'
import { Button, Switch, TextArea } from '../components/ui.jsx'
import BodyMap from '../components/BodyMap.jsx'
import SessionMuscleDistribution from '../components/SessionMuscleDistribution.jsx'
import { muscleName } from '../lib/muscles.js'
import { loadOfWorkouts } from '../lib/muscle-load.js'
import { confirmSheet } from './confirm.jsx'
import { weighInSheet } from './bodyweight.jsx'
import { exercisePicker } from './exercise-picker.jsx'
import { exConfigSheet } from './exercise-config.jsx'

/** @typedef {import('../lib/types.js').Routine} Routine */
/** @typedef {import('../lib/types.js').Entry} Entry */
/** @typedef {import('../lib/types.js').Workout} Workout */
/** @typedef {import('../lib/active-finish.js').RoutineSync} RoutineSync */
/** @typedef {import('../lib/active-workout.js').ActiveCommand} ActiveCommand */

const CHANGED = () => t('The workout changed. Try again.')

export function startFlow(routineId) {
  const weighed = latestWeighIn(useStore.getState().S)
  if (weighed && weighed.date === todayISO()) return beginWorkout(routineId, weighed.weight)
  weighInSheet({ required: true, onDone: bw => beginWorkout(routineId, bw) })
}
/**
 * Starts the session for a routine and navigates to the workout view.
 *
 * @param {string} routineId Routine to start, if any.
 * @param {number | null} [bw] Weighed-in body weight, if any.
 */
export function beginWorkout(routineId, bw) {
  actActive({ type: 'begin', routineId, bw })
  nav('/workout')
}
/**
 * In-session exercise note sheet: allows reading, editing, or clearing an exercise's setup/cues.
 *
 * @param {{ entryIdx: number, pin: ReturnType<typeof pinOf>, close: () => void }} props `pin` is the layout pin, taken once when the sheet opened.
 */
export function ExerciseNoteSheet({ entryIdx, pin, close }) {
  const st = useStore(s => s.S)
  const A = st.active
  const entry = A?.entries?.[entryIdx]
  const ex = entry && (catalogueOfProfile(st).get(entry.id) || { name: entry.id })
  const [val, setVal] = useState(entry?.notes || '')
  useEffect(() => { if (!entry) close() }, [!entry, close])

  if (!entry || !ex) return null

  /** @param {string} text */
  const send = text => {
    if (!actActive({ type: 'note', entry: entryIdx, text, pin }).ok && pin) useUI.getState().toast(CHANGED())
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
export const exerciseNoteSheet = entryIdx => {
  const pin = pinOf(useStore.getState().S.active, entryIdx)
  useUI.getState().openSheet(close => <ExerciseNoteSheet entryIdx={entryIdx} pin={pin} close={close} />)
}

function WorkoutComplete({ close }) {
  return <div className="confirm">
    <h3>{t("That's the whole workout!")}</h3>
    <div className="confirm-msg">{t('Every exercise done — great work. Finish up, or keep going and add another exercise.')}</div>
    <Button variant="primary" className="go" icon="flag" onClick={() => { close(); finishWorkout() }}>{t('Finish workout')}</Button>
    <div className="gap8" />
    <Button onClick={() => { close(); useUI.getState().toast(t('Keep going — tap “+ Add exercise” below')) }}>{t('Continue workout')}</Button>
  </div>
}
export const workoutCompleteSheet = () => useUI.getState().openSheet(close => <WorkoutComplete close={close} />, { kind: 'center' })


/**
 * @returns {[(el: HTMLElement | null) => void, boolean]}
 */
function useFigureFit() {
  const [tight, setTight] = useState(false)
  const measureFigure = useCallback(el => {
    if (tight || !el) return
    if ([...el.querySelectorAll('.tile .v')].some(v => v.scrollWidth > v.clientWidth)) setTight(true)
  }, [tight])
  useEffect(() => {
    let width = window.innerWidth
    const onResize = () => { if (window.innerWidth !== width) { width = window.innerWidth; setTight(false) } }
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])
  return [measureFigure, tight]
}

/**
 * The label of each kind of Routine sync change, from the display names of its exercise ids.
 * @type {Record<string, (names: string[], change: { from?: number, to?: number }) => string>}
 */
const SYNC_LABEL = {
  replaced: ([from, to]) => t('⇄ Replaced {0} → {1}', from, to),
  added: ([name]) => t('+ {0}', name),
  removed: ([name]) => t('\u2212 {0}', name),
  reordered: () => t('⇅ Reordered'),
  superset: names => t('Superset: {0}', names.join(' + ')),
  unlinkedSuperset: names => t('Unlinked superset: {0}', names.join(' + ')),
  sets: ([name], { from, to }) => t('{0}: {1} → {2} sets', name, from, to),
  noteUpdated: ([name]) => t('{0}: note updated', name),
  noteRemoved: ([name]) => t('{0}: note removed', name),
}

/**
 * Finish summary; shows duration, volume, Records, and trained muscles.
 *
 * @param {Workout} w Finished workout.
 * @param {Array} prs Exercise ids that made a Record.
 * @param {Array} e1prs New estimated-1RM records.
 * @param {RoutineSync | null} routineSync Routine sync descriptor if originating from a routine with changes.
 * @param {Function} close Closes the sheet.
 */
export function FinishSummary({ w, prs, e1prs = [], routineSync = null, close }) {
  const st = useStore(s => s.S)
  const [syncChecked, setSyncChecked] = useState(false)
  const [selectedMuscle, setSelectedMuscle] = useState(null)
  // ADR 0037: derive progression items from the Prospective Prescription reading of the logged Workout.
  const progressionItems = readProspectivePrescription(w, st).progressionItems()
  const catalogue = useCatalogue()
  const load = loadOfWorkouts([w], catalogue)
  const sum = workoutSummary(st, w)
  const warmUps = sum.warmups
  const [measureFigure, tight] = useFigureFit()
  /** @type {Routine | undefined} */
  const syncRoutine = st.routines?.find((/** @type {Routine} */ r) => r.id === routineSync?.routineId)
  /** @param {string} id @returns {string} */
  const syncName = id => toTitleCase(catalogue.name(w.entries.find((/** @type {Entry} */ e) => e.id === id) ?? syncRoutine?.ex.find(e => e.id === id) ?? { id }))

  const onDismiss = () => {
    if (syncChecked && routineSync?.routineId && routineSync?.syncedEx) {
      useStore.getState().actRoutine({ type: 'syncFromWorkout', routineId: routineSync.routineId, syncedEx: routineSync.syncedEx })
      useUI.getState().toast(t('Routine “{0}” updated', routineSync.routineName))
    }
    close()
    nav('/home')
  }

  return <div className="finish">
    <h3 className="finish-title">{t('Workout logged')}</h3>
    <div className="finish-kicker">{[w.name, fmtDate(w.date, true)].filter(Boolean).join(' · ')}</div>
    <div ref={measureFigure} className={'tiles finish-kpis' + (tight ? ' tight' : '')}>
      <div className="tile"><div className="l">{t('Duration')}</div><div className="v">
        {fmtDurParts(sum.durationMs ?? 0).map(([n, u], i) => <Fragment key={i}>{i > 0 && ' '}{n}<span className="u">{u}</span></Fragment>)}
      </div></div>
      <div className="tile"><div className="l">{t('Volume')}</div><div className="v">{fmtNum(sum.tonnage)}<span className="u"> {st.unit}</span></div></div>
      <div className="tile"><div className="l">{t('Sets')}</div><div className="v">{fmtNum(sum.workSets)}</div>
        {warmUps > 0 && <div className="s">{t(warmUps === 1 ? '{0} warm-up' : '{0} warm-ups', fmtNum(warmUps))}</div>}</div>
      <div className="tile"><div className="l">{t('Records')}</div><div className="v">{fmtNum(prs.length)}</div></div>
    </div>
    {(prs.length > 0 || e1prs.length > 0) && <div className="finish-records">
      {prs.map(id => <div key={id} className="record capitalize row"><Icon name="trophy" />{t('New record:')} {catalogue.name({ id })}</div>)}
      {e1prs.map(p => <div key={p.id} className="record capitalize row"><Icon name="chartLine" />{t('Best estimated 1RM:')} {catalogue.name({ id: p.id })} · {fmtVol(p.est, st.unit)}</div>)}
    </div>}
    {progressionItems.length > 0 && <>
      <h4 className="sec">{t('Progression')}</h4>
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
                <span className="capitalize pi-n">{item.exName}</span>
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
    </>}
    <h4 className="sec">{t('What you just trained')}</h4>
    <div className="finish-map">
      <BodyMap
        className="tappable"
        load={load}
        body={st.body}
        selected={selectedMuscle}
        onMuscle={m => setSelectedMuscle(s => s === m ? null : m)}
        getA11yLabel={slug => {
          const val = load[slug]
          const name = muscleName(slug)
          if (!val) return t('{0}, {1}', name, t('not trained'))
          const setsText = t('{0} effective sets', Number.isInteger(val) ? `${val}.0` : fmtNum(val))
          return t('{0}, {1}', name, setsText)
        }}
      />
      <div className="gap12" />
      <SessionMuscleDistribution
        workout={w}
        selectedMuscle={selectedMuscle}
        onSelectMuscle={m => setSelectedMuscle(s => s === m ? null : m)}
      />
    </div>
    {routineSync?.hasDiff && (
      <div className="card sync-card">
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
    <div className="finish-cta"><Button variant="primary" onClick={onDismiss}>{t('Done')}</Button></div>
  </div>
}
export function finishWorkout() {
  const A = useStore.getState().S.active
  if (!A) return
  const { finishGate, progress: prog } = activeWorkoutView(A)
  if (finishGate === 'empty' || finishGate === 'warmups-only') {
    confirmSheet(finishGate === 'warmups-only'
      ? { title: t('Only warm-ups logged so far'), message: t('Only warm-up sets are ticked — finish the workout anyway?'), confirmText: t('Finish anyway'), onConfirm: doFinishWorkout }
      : { title: t('Nothing logged yet'), message: t('You haven’t checked off any sets. Finish the workout anyway?'), confirmText: t('Finish anyway'), onConfirm: doFinishWorkout })
    return
  }
  if (finishGate === 'early') {
    const sets = t(prog.remaining === 1 ? '{0} set still unchecked' : '{0} sets still unchecked', fmtNum(prog.remaining))
    confirmSheet({ title: t('Finish early?'), message: t('{0} of {1} exercises done, {2}. Finish the workout now?', fmtNum(prog.exDone), fmtNum(prog.exTotal), sets), confirmText: t('Finish workout'), onConfirm: doFinishWorkout })
    return
  }
  doFinishWorkout()
}
function doFinishWorkout() {
  const { ok, result } = actActive({ type: 'finish' })
  if (!ok) return
  const { workout: w, prs, e1prs, routineSync } = result
  useUI.getState().openSheet(close => <FinishSummary w={w} prs={prs} e1prs={e1prs} routineSync={routineSync} close={close} />, { kind: 'full', locked: true })
}

/**
 * Interactive flow to replace an exercise at `idx` in the active workout.
 *
 * Prompts for confirmation when sets have already been performed to avoid
 * accidental data loss, stops any running work timer, then opens the exercise
 * picker and configuration sheet before committing the replacement in store.
 *
 * @param {number} idx - Index of the exercise entry in active workout entries.
 * @param {(command: ActiveCommand) => { ok: boolean } | undefined} send - The view's sender, so the replacement's effects run like any other command's.
 */
export function replaceActiveExerciseFlow(idx, send) {
  if (typeof send !== 'function') throw new TypeError('Replacing an exercise needs the view\'s sender')
  const curS = useStore.getState().S
  const A = curS?.active
  if (!A) return
  const entry = A.entries?.[idx]
  if (!entry) return
  const pin = pinOf(A, idx)

  const proceedToPicker = () => {
    if (useUI.getState().work) useUI.getState().stopWork()
    const picker = exercisePicker(newEx => {
      if (!newEx) return
      const s = useStore.getState().S
      const act = s?.active
      const routine = s?.routines?.find(r => r.id === act?.routineId)
      const plannedCount = workSets(entry).length || (entry.sets || []).length
      const slot = act?.entries ? { entries: act.entries, index: idx } : idx
      const seed = seedForReplacement(s, newEx.id, act?.routineId, plannedCount, slot)
      exConfigSheet(newEx, {
        onSave: cfg => {
          picker.close()
          if (!send({ type: 'replaceExercise', entry: idx, exId: newEx.id, target: cfg, pin })?.ok) useUI.getState().toast(CHANGED())
        },
        routine,
        initial: seed,
        actionLabel: t('Replace'),
      })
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
