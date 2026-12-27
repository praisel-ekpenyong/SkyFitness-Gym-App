import { useEffect, useState } from 'react'
import { nav } from '../platform/nav.ts'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { isTrainedWorkout, weekReading } from '../lib/schedule.ts'
import { withoutMoved } from '../lib/week-plan.ts'
import { freestyleConfig, defaultConfig } from '../lib/target-config.ts'
import { activeWorkoutView, activeEntriesView, pinOf, routineAtStart } from '../lib/active-workout.ts'
import { fmtLoad, fmtNum, fmtSec, fmtSigned, fmtVol, exCount, countUnit } from '../lib/format.ts'
import { parseDay, DAYN } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { exercisePhoto } from '../lib/exercise-photo.ts'
import { lineEm } from '../lib/name-fit.ts'
import { isWorkSet, isPerSide, sideReps } from '../lib/set-row.ts'
import { useToday } from '../components/use-today.ts'
import { startFlow, finishWorkout, discardWorkout, sendActive, exerciseNoteSheet, replaceActiveExerciseFlow, toastWorkoutChanged } from '../sheets/session.tsx'
import { SetsSheet, OverviewSheet, beyondTarget } from '../sheets/workout-sheets.tsx'
import { exercisePicker } from '../sheets/exercise-picker.tsx'
import { exConfigSheet } from '../sheets/exercise-config.tsx'
import { howToSheet } from '../sheets/exercise-detail.tsx'
import { logChecked } from '../sheets/weight-check.tsx'
import { confirmSheet } from '../sheets/confirm.tsx'
import { ReorderExercisesSheet, ExerciseMenuSheet } from '../sheets/edit-workout.tsx'
import { supersetEntryChooser } from '../sheets/superset-chooser.tsx'
import Barbell, { loadsOnBar } from '../components/Barbell.tsx'
import Icon from '../components/Icon.tsx'
import { Heading, PageTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import { TimerPanel } from '../components/RestTimer.tsx'
import { RestOver } from '../components/RestOver.tsx'
import { StorageTag } from '../components/StorageWarning.tsx'
import { BigField, setPlace } from '../components/set-fields.tsx'
import { Button } from '../components/ui.tsx'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { ActResult } from '../lib/active-act.ts'
import type { Column, EntryView } from '../components/set-fields.tsx'
import type { ActiveWorkout as ActiveWorkoutRecord, Routine, SetRow } from '../lib/types.ts'

type Send = (command: ActiveCommand) => ActResult

function StartChooser() {
  const S = useStore(s => s.S)
  const today = useToday()
  const day = withoutMoved(weekReading(S, parseDay(today).getTime()).days, today).find(d => d.iso === today)
  const routine = day?.routine ?? null
  const trained = !!routine && !!day?.workouts.some(w => w.routineId === routine.id && isTrainedWorkout(w))
  const planned = trained ? null : routine
  const others = S.routines.filter(r => r !== planned)
  const row = (r: Routine) => <button key={r.id} type="button" className="line" onClick={() => startFlow(r.id)}>
    <span className="nm">{r.name}</span><span className="sm">{exCount(r.ex.length)}</span>
  </button>
  const why = trained ? t('{0} is done', routine.name) : planned ? t('today is {0}', planned.name) : S.routines.length ? t('rest day on your plan') : t('no plan yet')
  return <div className="pg">
    <Photo name="bench" crop="week" />
    <PageTabs label={t('Start workout')} tabs={[{ label: t('Today'), on: false, onPick: () => nav('/home') }]} />
    <div className="week-head"><Heading size="week" lines={2}>{t('Start workout')}</Heading></div>
    <p className="page-line">{t('{0}, {1}', t(DAYN[parseDay(today).getDay()]), why)}</p>
    {planned && <section>
      <h2 className="subhead">{t("Today's plan")}</h2>
      <div className="lines"><div className="line"><span className="nm">{planned.name}{day?.overridden && <span className="sub">{t('Rescheduled')}</span>}</span><span className="sm">{exCount(planned.ex.length)}</span></div></div>
      <Button className="go" onClick={() => startFlow(planned.id)}>{t('Start {0}', planned.name)}</Button>
    </section>}
    {others.length > 0 && <section><h2 className="subhead">{trained ? t('Your routines') : t('Other routines')}</h2><div className="lines">{others.map(row)}</div></section>}
    <section>
      <h2 className="subhead">{t('No plan')}</h2>
      <Button className="tall" onClick={() => startFlow(null)}>{t('Freestyle workout')}</Button>
      <p className="para">{t('Pick exercises as you go.')}</p>
      {!S.routines.length && <Button variant="primary" className="tall" onClick={() => nav('/plan/routines')}>{t('Build a plan first')}</Button>}
    </section>
  </div>
}

const tapped: Send = command => {
  const res = sendActive(command)
  if (!res.ok) toastWorkoutChanged()
  return res
}

const GUARD_MS = 1000

function useTapGuard(place: string) {
  const [ready, setReady] = useState(place)
  useEffect(() => {
    const wake = setTimeout(() => setReady(place), GUARD_MS)
    return () => clearTimeout(wake)
  }, [place])
  const paused = ready !== place
  return { paused, tap: (fn: () => void) => () => { if (!paused) fn() } }
}

const barWeight = (eq: string | undefined, s: SetRow) => (loadsOnBar(eq) && s.weight != null && s.weight > 0 ? s.weight : null)

function SinceLast({ view, i }: { view: EntryView, i: number }) {
  const { entry, last, columns } = view
  const { warm, n } = setPlace(entry.sets, i)
  if (warm) return <span className="grey">{t('Warm-up')}</span>
  if (!last) return <span className="grey">{t('First time')}</span>
  const before = last.sets.filter(isWorkSet)
  const then = before[n - 1] ?? before.at(-1)
  if (!then) return null
  const now = entry.sets[i]
  const gap = (col: Column | null) => (col ? Math.round(((now[col.f] ?? 0) - (then[col.f] ?? 0)) * 100) / 100 : 0)
  const col = gap(columns.col1) ? columns.col1 : gap(columns.col2) ? columns.col2 : null
  if (!col) return <span className="grey">{t('Same as last time')}</span>
  const d = gap(col)
  const unit = countUnit(d, col.unit)
  return <span className="grey"><span className={d > 0 ? 'neon semi' : 'semi'}>{fmtSigned(d, fmtLoad)} {unit}</span> {t('since last time')}</span>
}

function targetLine(view: EntryView): string {
  const { entry, columns } = view
  const sets = entry.sets.filter(isWorkSet)
  const first = sets.at(0)
  if (!first) return ''
  const { col1, col2 } = columns
  const count = t(sets.length === 1 ? '{0} set' : '{0} sets', fmtNum(sets.length))
  const part = (col: Column) => t('{0} {1}', fmtLoad(first[col.f] ?? 0), countUnit(first[col.f] ?? 0, col.unit))
  return [count, part(col1), ...(col2 ? [part(col2)] : [])].join(', ')
}

function nextTime(view: EntryView): string | null {
  const reading = view.reading
  if (!reading || view.entry.plan?.kind === 'off') return null
  const { kind, weight, reps, sec } = reading.prescription
  if (kind !== 'up') return null
  const goal = view.mode === 'time' && sec ? t('{0} sec', fmtNum(sec)) : weight ? fmtVol(weight, view.unit) : reps ? t('{0} reps', fmtNum(reps)) : null
  return goal && t('Every rep done: {0} next time', goal)
}

interface ActiveWorkoutProps { A: ActiveWorkoutRecord }

function useWorkoutMenus(A: ActiveWorkoutRecord) {
  const S = useStore(s => s.S)
  const catalogue = useCatalogue()
  const resting = useUI(s => !!s.timer)
  const openSheet = useUI(s => s.openSheet)
  const startRest = useUI(s => s.startRest)
  const view = activeWorkoutView(A)
  const { cur } = view
  const step = view.step?.entries ?? []
  const pin = pinOf(A, cur)
  const pair = step.length > 1

  const choose = (title: string, prompt: string, onPick: (idx: number) => void) => {
    if (pair) supersetEntryChooser({ title, prompt, entryIndices: step, catalogue, onPick })
    else onPick(cur)
  }
  const confirmRemove = (idx: number) => confirmSheet({
    title: t('Remove {0}?', catalogue.name(A.entries[idx].id)),
    message: view.hasPerformed[idx]
      ? t('The sets you logged for this exercise in this workout will be lost.')
      : t('This removes the exercise from this workout.'),
    confirmText: t('Remove'), danger: true, onConfirm: () => tapped({ type: 'removeExercise', entry: idx, pin }),
  })
  const add = () => exercisePicker(ex => {
    const seed = A.routineId ? null : freestyleConfig(S, { id: ex.id, ...defaultConfig(ex.id, catalogue) })
    exConfigSheet(ex, {
      onSave: cfg => tapped({ type: 'addExercise', exId: ex.id, target: cfg }),
      routine: routineAtStart(A, S.routines),
      initial: seed,
    })
  })
  const reorder = () => openSheet(close => <ReorderExercisesSheet close={close} send={tapped} />)
  const discard = () => confirmSheet({
    title: t('Discard workout?'), message: t('The sets you logged in this workout will be lost.'), confirmText: t('Discard'), danger: true,
    onConfirm: discardWorkout,
  })
  const overview = () => openSheet(close => <OverviewSheet close={close} send={tapped} onAdd={add} onReorder={reorder} onFinish={finishWorkout} onDiscard={discard} />)
  const menu = () => openSheet(close => <ExerciseMenuSheet close={close}
    name={step.map(i => catalogue.name(A.entries[i].id)).join(' + ')}
    restTime={fmtSec(S.restSec)} resting={resting} hasNote={!!A.entries[cur]?.notes}
    onNote={() => exerciseNoteSheet(cur)}
    onRest={() => startRest(S.restSec, () => useStore.getState().S.sound)}
    onReplace={() => choose(t('Replace exercise'), t('Which exercise in this superset do you want to replace?'), idx => replaceActiveExerciseFlow(idx, sendActive, pin))}
    onPairPrev={!pair && cur > 0 ? () => tapped({ type: 'pair', first: cur - 1, second: cur, pin }) : null}
    onPairNext={!pair && cur < A.entries.length - 1 ? () => tapped({ type: 'pair', first: cur, second: cur + 1, pin }) : null}
    onUnpair={pair ? () => tapped({ type: 'unpair', entry: cur, pin }) : null}
    onRemove={() => choose(t('Remove exercise'), t('Which exercise in this superset do you want to remove?'), confirmRemove)} />)
  return { add, overview, menu }
}

interface HeaderProps { A: ActiveWorkoutRecord, onOverview: () => void, onMenu: (() => void) | null }

function WorkoutHeader({ A, onOverview, onMenu }: HeaderProps) {
  const catalogue = useCatalogue()
  const { steps, stepIdx, cur } = activeWorkoutView(A)
  return <header className="wk-head">
    <div className="ohead">
      <button type="button" className="iconbtn" aria-label={t('Minimize workout')} onClick={() => nav('/home')}><Icon name="chevronDown" /></button>
      <button type="button" className="linekey" aria-haspopup="dialog" onClick={onOverview}>
        {steps.length ? t('Exercise {0} of {1}', fmtNum(cur + 1), fmtNum(A.entries.length)) : A.name}<Icon name="chevronDown" />
      </button>
      {onMenu ? <button type="button" className="iconbtn" aria-label={t('Edit exercise')} aria-haspopup="dialog" onClick={onMenu}><Icon name="dots" /></button> : <span />}
    </div>
    {steps.length > 0 && <div className="lad" role="group" aria-label={t('Exercises in this workout')}>
      {steps.map(({ entries, done, total }, k) => <button key={entries[0]} type="button" className="lad-s" aria-current={k === stepIdx ? 'step' : undefined}
        aria-label={t('Go to {0}', entries.map(i => catalogue.name(A.entries[i].id)).join(' + '))}
        onClick={() => tapped({ type: 'goTo', entry: entries[0] })}>
        <span className="lad-b"><i style={{ transform: `scaleX(${total ? done / total : 0})` }} /></span>
      </button>)}
    </div>}
    <StorageTag />
  </header>
}

function nameLines(name: string): number {
  if (lineEm(name) <= 11) return 1
  if (lineEm(name, 2) <= 13.5) return 2
  return 3
}

type LogState = 'next' | 'hold' | 'rest' | 'edit' | 'log'
type Logged = { entry: number, id: string | undefined } | null

function logState(done: boolean | undefined, holding: boolean, resting: boolean): LogState {
  if (done === undefined) return 'next'
  if (holding) return 'hold'
  if (resting) return 'rest'
  return done ? 'edit' : 'log'
}

function useCurrentSet(view: EntryView, cur: number) {
  const { entry } = view
  const open = entry.sets.findIndex(s => !s.done)
  const place = entry.id + ':' + cur + ':' + open
  const [pick, setPick] = useState<{ place: string, id: string | undefined } | null>(null)
  const picked = pick?.place === place ? entry.sets.findIndex(s => s.id === pick.id) : -1
  const workDone = entry.sets.some(isWorkSet) && entry.sets.every(s => s.done || !isWorkSet(s))
  const at = picked >= 0 ? picked : workDone ? -1 : open
  return { at, picked: picked >= 0, choose: (i: number) => setPick({ place, id: entry.sets[i]?.id }), release: () => setPick(null) }
}

function undoTarget(A: ActiveWorkoutRecord, views: EntryView[], cur: number, logged: Logged) {
  const near = activeWorkoutView(A).step?.entries.includes(logged?.entry ?? -1)
  const fromLog = logged && near ? A.entries[logged.entry]?.sets.findIndex(s => s.id === logged.id && s.done) ?? -1 : -1
  const entry = logged && fromLog >= 0 ? logged.entry : cur
  const set = fromLog >= 0 ? fromLog : A.entries[cur].sets.findLastIndex(s => s.done)
  if (set < 0) return null
  const { warm, n } = setPlace(A.entries[entry].sets, set)
  return { entry, set, label: warm ? t('Undo warm-up') : t('Undo set {0}', n), badge: beyondTarget(views[entry].milestone(set)) }
}

interface LogTopProps {
  view: EntryView
  cur: number
  at: number
  undo: ReturnType<typeof undoTarget>
  undoNow: boolean
  onSets: () => void
  onUndo: () => void
}

function LogTop({ view, cur, at, undo, undoNow, onSets, onUndo }: LogTopProps) {
  const { entry, ex, mode } = view
  const photo = exercisePhoto(ex, mode)
  const cropClass = 'log log-' + photo
  const badge = undoNow ? undo?.badge : null
  const badgeLine = badge ? <output className="log-note neon semi" aria-label={t('Milestone: {0}', badge.label)}><span>{badge.label}</span></output> : null
  const undoKey = undo && <button type="button" className="linekey semi" onClick={onUndo}><Icon name="undo" />{undo.label}</button>
  const note = entry.notes && <button type="button" className="log-note" aria-label={t('Edit note')} onClick={() => exerciseNoteSheet(cur)}><Icon name="note" /><span>{entry.notes}</span></button>
  return <div className="log-top">
    <Photo name={photo} crop={cropClass} />
    <button type="button" className="playkey" aria-label={t('How to do it')} onClick={() => howToSheet(ex)}><Icon name="play" /></button>
    <Heading as="h2" size="name" lines={nameLines(ex.name)}>{ex.name}</Heading>
    <div className="pair setpair">
      <button type="button" className="linekey semi" aria-haspopup="dialog" onClick={onSets}>
        {at < 0 ? t(entry.sets.length === 1 ? 'Set done' : 'All sets done') : setPlace(entry.sets, at).name}<Icon name="chevronDown" />
      </button>
      {at >= 0 ? <SinceLast view={view} i={at} /> : undoKey}
    </div>
    {undoKey && at >= 0 ? <div className="pair log-more">{badgeLine ?? note}{undoKey}</div> : badgeLine ?? note}
  </div>
}

interface SetEntryProps { view: EntryView, cur: number, at: number, partner: EntryView | null }

function SetEntry({ view, cur, at, partner }: SetEntryProps) {
  const { entry, ex, mode, columns, unit } = view
  const { col1, col2, col3 } = columns
  const row = entry.sets[at]
  const field = { entryIdx: cur, sets: entry.sets, i: at, tap: tapped }
  const onBar = mode === 'cardio' || partner ? null : barWeight(ex.eq, row)
  const perSide = mode === 'reps' && isPerSide({ ...(entry.target || {}), id: entry.id })
  return <>
    <div className={'bigfs' + (col2 ? '' : ' one')} key={row.id}>
      <BigField {...field} col={col1} />
      {col2 && <BigField {...field} col={col2} />}
      {col3 && <BigField {...field} col={col3} slim />}
    </div>
    {perSide && <p className="log-cap">{t('{0} per side', fmtNum(sideReps(row.r)))}</p>}
    {onBar !== null && <Barbell weight={onBar} unit={unit} />}
    {partner && <div className="log-then"><span className="grey">{t('Then, with no rest')}</span><b>{partner.ex.name}</b></div>}
  </>
}

interface UpNextProps { view: EntryView, nextView: EntryView | null, told: boolean }

function UpNext({ view, nextView, told }: UpNextProps) {
  const goal = told ? null : nextTime(view)
  return <>
    {goal && <p className="neon semi">{goal}</p>}
    {nextView ? <div className="log-then"><span className="grey">{t('Up next')}</span><b>{nextView.ex.name}</b><span className="grey">{targetLine(nextView)}</span></div>
      : <p className="grey">{t('That was the last exercise.')}</p>}
  </>
}

type Guard = ReturnType<typeof useTapGuard>
interface NextFootProps { next: number | null, resting: boolean, grow: string, guard: Guard }

function NextFoot({ next, resting, grow, guard }: NextFootProps) {
  const go = guard.tap(() => {
    if (next == null) { finishWorkout(); return }
    tapped({ type: 'goTo', entry: next })
  })
  if (resting) return <TimerPanel action={<Button className="go fit" aria-disabled={guard.paused} onClick={go}>{next == null ? t('Finish') : t('Next')}</Button>} />
  return <Button className={'go' + grow} aria-disabled={guard.paused} onClick={go}>{next == null ? t('Finish workout') : t('Next exercise')}</Button>
}

interface LogFootProps extends NextFootProps { state: LogState, timed: boolean, onLog: () => void, onHold: () => void, onBack: () => void }

function LogFoot({ state, timed, onLog, onHold, onBack, ...next }: LogFootProps) {
  const { guard, grow } = next
  if (state === 'next') return <NextFoot {...next} />
  if (state === 'hold') return <TimerPanel />
  if (state === 'edit') return <Button variant="primary" className="tall" onClick={onBack}>{t('Back to the workout')}</Button>
  if (state === 'rest') return <TimerPanel action={<Button variant="primary" className="fit skip" aria-disabled={guard.paused} onClick={guard.tap(() => useUI.getState().stopRest())}>{t('Skip rest')}</Button>} />
  return <Button className={'go' + grow} aria-disabled={guard.paused} onClick={guard.tap(timed ? onHold : onLog)}>{timed ? t('Start set') : t('Log set')}</Button>
}

function useRestJustEnded(state: LogState, resting: boolean): boolean {
  const place = `${state}:${resting}`
  const [seen, setSeen] = useState({ place, resting, ended: false })
  if (seen.place !== place) setSeen({ place, resting, ended: seen.resting && !resting })
  return seen.ended
}

function partnerOf(A: ActiveWorkoutRecord, cur: number): number {
  const { step } = activeWorkoutView(A)
  return step?.entries.find(i => i > cur && A.entries[i].sets.some(s => !s.done)) ?? -1
}

function ActiveExercise({ A }: ActiveWorkoutProps) {
  const S = useStore(s => s.S)
  const resting = useUI(s => !!s.timer)
  const holding = useUI(s => !!s.work)
  const [logged, setLogged] = useState<Logged>(null)
  const views = activeEntriesView(S)
  const { cur, nextEntry: next } = activeWorkoutView(A)
  const view = views[cur]
  const { entry } = view
  const { at, picked, choose, release } = useCurrentSet(view, cur)
  const state = logState(entry.sets[at]?.done ?? (at < 0 ? undefined : false), holding, resting)
  const guard = useTapGuard([state, entry.id, cur, at].join(':'))
  const over = useUI(s => s.restOver !== null)
  const justEnded = useRestJustEnded(state, resting)
  const undo = picked ? null : undoTarget(A, views, cur, logged)
  const undoNow = at < 0 || resting
  useEffect(() => { window.scrollTo(0, 0) }, [cur])

  const openSets = () => useUI.getState().openSheet(close => <SetsSheet close={close} entryIdx={cur} send={tapped} onPick={choose} />)
  const checked = (onLog: () => void) => () => logChecked({
    view, set: at, onLog, onWeight: value => tapped({ type: 'editSet', entry: cur, set: at, field: 'weight', value }),
  })
  const log = checked(() => {
    if (tapped({ type: 'toggle', entry: cur, set: at }).ok) setLogged({ entry: cur, id: entry.sets[at].id })
    release()
  })
  const takeBack = () => {
    if (!undo) return
    tapped({ type: 'toggle', entry: undo.entry, set: undo.set, undo: true })
    useUI.getState().stopRest()
    setLogged(null)
    if (undo.entry !== cur) tapped({ type: 'goTo', entry: undo.entry })
  }

  return <>
    <LogTop view={view} cur={cur} at={at} undo={undo} undoNow={undoNow} onSets={openSets} onUndo={takeBack} />
    <div className="log-mid">
      {at < 0 ? <UpNext view={view} told={!!undo?.badge} nextView={next == null ? null : views[next]} /> : <SetEntry view={view} cur={cur} at={at} partner={views[partnerOf(A, cur)] ?? null} />}
    </div>
    <div className={'log-foot' + (justEnded ? ' just-ended' : '')}>
      {over && state !== 'hold' && <RestOver />}
      <LogFoot state={state} timed={view.mode === 'time'} next={next} resting={resting} grow={justEnded ? ' grow' : ''} guard={guard} onLog={log} onBack={release}
        onHold={checked(() => tapped({ type: 'startHold', entry: cur, set: at }))} />
    </div>
  </>
}

function ActiveWorkout({ A }: ActiveWorkoutProps) {
  useEffect(() => { window.scrollTo(0, 0) }, [])
  const { add, overview, menu } = useWorkoutMenus(A)
  return <div className="pg open log">
    <WorkoutHeader A={A} onOverview={overview} onMenu={A.entries.length ? menu : null} />
    {A.entries.length ? <ActiveExercise A={A} /> : <>
      <div className="log-top">
        <Photo name="dumbbell" crop="log log-dumbbell" />
        <Heading as="h2" size="name" lines={2}>{t('Add your first exercise')}</Heading>
        <p className="setpair grey">{t('Pick exercises as you go.')}</p>
      </div>
      <div className="log-foot"><Button className="go" onClick={add}>{t('Add exercise')}</Button></div>
    </>}
  </div>
}

export default function Workout() {
  const active = useStore(s => s.S.active)
  return active ? <ActiveWorkout A={active} /> : <StartChooser />
}
