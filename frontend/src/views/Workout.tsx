
import { useEffect, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import { nav } from '../platform/nav.ts'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { useUI } from '../store/useUI.ts'
import { routineReading } from '../lib/schedule.ts'
import { freestyleConfig, defaultConfig } from '../lib/target-config.ts'
import { setLabel } from '../lib/set-label.ts'
import { stepEffort, capEffort, floorEffort } from '../lib/effort.ts'
import { activeWorkoutView, activeEntriesView, pinOf, routineAtStart } from '../lib/active-workout.ts'
import { fmtNum, fmtVol, fmtSec, fmtElapsed, exCount } from '../lib/format.ts'
import { fmtDate, parseDay, DAYN } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { useToday } from '../components/use-today.ts'
import Photo from '../components/Photo.tsx'
import { photoForExercise, photoForRoutine } from '../components/photo-for.ts'
import { startFlow, finishWorkout, workoutCompleteSheet, exerciseNoteSheet, replaceActiveExerciseFlow, toastWorkoutChanged } from '../sheets/session.tsx'
import { exercisePicker } from '../sheets/exercise-picker.tsx'
import { exConfigSheet } from '../sheets/exercise-config.tsx'
import { exerciseDetailSheet } from '../sheets/exercise-detail.tsx'
import { confirmSheet } from '../sheets/confirm.tsx'
import { ReorderExercisesSheet, EditWorkoutSheet, WorkoutListSheet } from '../sheets/edit-workout.tsx'
import { supersetEntryChooser } from '../sheets/superset-chooser.tsx'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import Barbell, { loadsOnBar } from '../components/Barbell.tsx'
import { Button, Check, NumberField, dotted } from '../components/ui.tsx'
import { glyphOf } from '../lib/glyphs.ts'
import { isWarmupRow, isPerSide, sideReps } from '../lib/set-row.ts'
import { prescriptionIcon, progressClass } from '../components/prescription-presentation.ts'
import { fitName, NAME_LAYOUTS } from '../lib/name-fit.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { ActResult } from '../lib/active-act.ts'
import type { Catalogue } from '../lib/catalogue.ts'
import type { ActiveWorkout as ActiveWorkoutRecord, Prescription, SetField, SetRow } from '../lib/types.ts'

type EntryView = ReturnType<typeof activeEntriesView>[number]
type Column = EntryView['columns']['col1']
type Send = (command: ActiveCommand) => ActResult

function StartChooser() {
  const S = useStore(s => s.S)
  const today = useToday()
  const todayReading = routineReading(S, today)
  const todayR = todayReading.routine
  const todayOvr = todayReading.override?.applied ?? false
  const others = S.routines.filter(r => r !== todayR)
  return <div className="narrow">
    <div className="hdr"><div><h1>{t('Start workout')}</h1><div className="sub">{t(DAYN[parseDay(today).getDay()])} · {todayR ? t('today is {0}', todayR.name) : (S.routines.length ? t('rest day on your plan') : t('no plan yet'))}</div></div></div>
    {todayR && <section className="start-today on-photo">
      <Photo name={photoForRoutine(todayR, catalogueOfProfile(S))} />
      <h2>{t("Today's plan")}{todayOvr ? ' · ' + t('rescheduled') : ''}</h2>
      <div className={'start-today-name d ' + fitName(todayR.name, NAME_LAYOUTS.exercise)}>{todayR.name}</div>
      <div className="start-today-meta">{exCount(todayR.ex.length)}</div>
      <Button variant="primary" className="go" icon="play" onClick={() => startFlow(todayR.id)}>{t('Start {0}', todayR.name)}</Button>
    </section>}
    {others.length > 0 && <><h2 className="sec">{t('Other routines')}</h2>
      <div className="list">{others.map(r => <div key={r.id} className="item pad" role="button" tabIndex={0} onClick={() => startFlow(r.id)}
        onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); startFlow(r.id) } }}>
        <span className="lrow-i"><Icon name={glyphOf(r.icon, ICON_NAMES)} /></span>
        <div className="grow"><div className="tt">{r.name}</div><div className="ss">{exCount(r.ex.length)}</div></div>
        <span className="tag">{t('Start')}</span></div>)}</div></>}
    <div className="gap12" />
    <Button icon="shuffle" onClick={() => startFlow(null)}>{t('Freestyle workout (pick as you go)')}</Button>
    {!S.routines.length && <><div className="gap8" /><Button variant="primary" onClick={() => nav('/plan')}>{t('Build a plan first')}</Button></>}
  </div>
}

interface ElapsedProps { start: number }

function Elapsed({ start }: ElapsedProps) {
  const [t, setT] = useState('0:00')
  useEffect(() => {
    const tick = () => setT(fmtElapsed((Date.now() - start) / 1000))
    tick(); const iv = setInterval(tick, 1000); return () => clearInterval(iv)
  }, [start])
  return <span>{t}</span>
}

const barWeight = (eq: string | undefined, s: SetRow) => (loadsOnBar(eq) && s.weight != null && s.weight > 0 ? s.weight : null)

interface ExerciseBlockProps {
  entryIdx: number
  entryView: EntryView
  catalogue: Catalogue
  compact?: boolean
  isCurrent?: boolean
  arrived?: boolean
  restKey?: ReactNode
  send: Send
}

function ExerciseBlock({ entryIdx, entryView, catalogue, compact, isCurrent = true, arrived = false, restKey = null, send }: ExerciseBlockProps) {
  const working = useUI(s => s.work)
  const holding = useUI(s => !!s.work)
  const { entry, ex, mode, columns, last, best, milestone, unit } = entryView
  const cardio = mode === 'cardio'
  const timed = mode === 'time'
  const prescription = entry?.plan ?? null
  const { why }: Partial<Prescription> = prescription ?? {}
  const cfg = { ...(entry.target || {}), id: entry.id }
  const { col1, col2, col3 } = columns

  const firstOpen = entry.sets.findIndex(s => !s.done)
  const place = entry.id + ':' + firstOpen
  const [picked, setPicked] = useState<number | null>(null)
  const [pickedAt, setPickedAt] = useState(place)
  if (place !== pickedAt) { setPickedAt(place); setPicked(null) }
  const openRow = picked ?? (isCurrent ? firstOpen : -1)
  const openRef = useRef<HTMLDivElement>(null)
  const anchor = entry.id + ':' + openRow
  const anchorAt = useRef(arrived && !compact ? null : anchor)
  useEffect(() => {
    if (anchorAt.current === anchor || typeof requestAnimationFrame !== 'function') return
    const newExercise = !anchorAt.current?.startsWith(entry.id + ':')
    anchorAt.current = anchor
    const raf = requestAnimationFrame(() => {
      if (newExercise && !compact) window.scrollTo(0, 0)
      const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
      openRef.current?.scrollIntoView?.({ block: 'nearest', behavior: still ? 'auto' : 'smooth' })
    })
    return () => cancelAnimationFrame(raf)
  }, [anchor, entry.id, compact])
  const workTotal = entry.sets.filter(s => !isWarmupRow(s)).length

  const setField = (i: number, field: SetField, value: number | null) => tapped({ type: 'editSet', entry: entryIdx, set: i, field, value })
  const bump = (s: SetRow, i: number, col: Column, dir: -1 | 1) => {
    if (col.eff) return setField(i, col.f, stepEffort(col.eff, s[col.f], dir))
    setField(i, col.f, Math.max(0, Math.round(((s[col.f] || 0) + dir * col.step) * 100) / 100))
  }
  const settleEffort = (s: SetRow, i: number, col: Column) => {
    if (!col.eff) return
    const v = floorEffort(col.eff, s[col.f])
    if (v != null && v !== s[col.f]) setField(i, col.f, v)
  }
  const cell = (s: SetRow, i: number, col: Column, cls: string, phaseNum: number, warm: boolean) => {
    const phasePrefix = warm ? t('Warm-up set {0}', phaseNum) : t('Set {0}', phaseNum)
    const fieldLabel = t('{0} {1}', phasePrefix, col.hd)
    return (
      <div className={'stp ' + cls + ' ' + fitName(String(s[col.f] ?? ''), cls === 'w' ? NAME_LAYOUTS.load : NAME_LAYOUTS.reps)}>
        <button className="stp-dec" aria-label={t('Decrease {0}', fieldLabel)} onClick={() => bump(s, i, col, -1)}><Icon name="minus" /></button>
        <span className="val"><NumberField decimal={col.dec} nullable={col.opt} value={s[col.f] ?? ''}
          aria-label={fieldLabel} placeholder={col.opt ? '—' : undefined}
          onChange={(v: number | null) => setField(i, col.f, col.eff ? capEffort(col.eff, v) : v)}
          onBlur={col.eff ? () => settleEffort(s, i, col) : undefined} /><i>{col.unit}</i></span>
        <button className="stp-inc" aria-label={t('Increase {0}', fieldLabel)} onClick={() => bump(s, i, col, 1)}><Icon name="plus" /></button>
      </div>
    )
  }
  return <section className={'exblock' + (compact ? ' compact' : '')}>
    <div className="exhead on-photo">
      <Photo name={photoForExercise(ex)} />
      <button className="explay" aria-label={t('Details')} onClick={() => exerciseDetailSheet(ex)}><Icon name="play" /></button>
      <h2 className={'d ' + fitName(ex.name, compact ? NAME_LAYOUTS.card : NAME_LAYOUTS.exercise)}>{ex.name}</h2>
      <div className="extags">{dotted([
        cardio && <span>{t('Cardio')}</span>,
        !cardio && !timed && isPerSide(cfg) && <span>{t('{0} per side', fmtNum(sideReps(entry.sets.find(s => !s.done)?.r ?? entry.sets[0]?.r)))}</span>,
        best > 0 && <span className="ex-best">{t('Best')} {fmtVol(best, unit)}</span>,
      ])}</div>
    </div>
    {last && <div className="small dim ex-last">{last.otherRoutineName ? t('Last time in {0}', last.otherRoutineName) : t('Last time')} {fmtDate(last.date)} · {last.sets.map(s => setLabel(entry.id, s, catalogue, last.target)).join(', ')}</div>}
    {prescription && prescription.kind !== 'off' && why && <div className={'progline' + progressClass(prescription)}>
      <Icon name={prescriptionIcon(prescription, { workoutView: true })} />
      <span>{t(...why)}</span>
    </div>}
    {entry.notes && (
      <div className="exnote" role="button" tabIndex={0} aria-label={t('Edit note')} onClick={() => exerciseNoteSheet(entryIdx)} onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') exerciseNoteSheet(entryIdx) }}>
        <Icon name="clipboard" size={16} />
        <div className="grow">{entry.notes}</div>
        <Icon name="pencil" size={13} />
      </div>
    )}
    <div className="ladder">
      {entry.sets.map((s, i) => {
        const warm = isWarmupRow(s)
        const warmBefore = i > 0 && isWarmupRow(entry.sets[i - 1])
        const isFirstWarmup = warm && !warmBefore
        const phaseNum = entry.sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
        const setMilestone = milestone(i)
        const open = i === openRow
        const onBar = barWeight(ex.eq, s)
        const rowName = warm ? t('Warm-up set {0}', phaseNum) : t('Set {0} of {1}', phaseNum, workTotal)
        return <div key={s.id}>
          {isFirstWarmup && <div className="setph">{t('Warm-up')}</div>}
          {!warm && warmBefore && <div className="setph">{t('Working sets')}</div>}
          <div ref={open ? openRef : undefined} className={'setrow' + (s.done ? ' done' : '') + (open ? ' cur' : '') + (warm ? ' warm' : '') + (col2 ? '' : ' solo') + (col3 ? ' eff3' : '') + (timed ? ' timed' : '')}>
            <button className="n" aria-label={rowName} aria-expanded={open} onClick={() => setPicked(open ? -1 : i)}>
              <b>{phaseNum}</b><span className="n-l">{rowName}</span><Icon name="chevronDown" />
            </button>
            {cell(s, i, col1, 'w', phaseNum, warm)}
            {col2 && cell(s, i, col2, 'r', phaseNum, warm)}
            {col3 && cell(s, i, col3, 'eff', phaseNum, warm)}
            {open && !cardio && onBar !== null && <Barbell weight={onBar} unit={unit} />}
            {timed && <button className="setgo" aria-label={t('Start set')} disabled={s.done || !!working}
              onClick={() => tapped({ type: 'startHold', entry: entryIdx, set: i })}><Icon name="play" /><span className="setgo-l">{t('Start set')}</span></button>}
            {warm && <button className="iconbtn bare set-x" aria-label={t('Remove set')}
              disabled={entry.sets.length <= 1 || !!working} onClick={() => tapped({ type: 'removeSet', entry: entryIdx, set: i })}><Icon name="xmark" /></button>}
            <Check checked={s.done} aria-label={t('Complete {0}', warm ? t('warm-up set {0}', phaseNum) : t('set {0}', phaseNum))} onChange={() => tapped({ type: 'toggle', entry: entryIdx, set: i })}>
              {open && <span className="chk-l">{s.done ? t('Logged') : t('Log set')}</span>}
            </Check>
            {setMilestone && (
              <span className="milestone-badge" role="status" aria-label={t('Milestone: {0}', setMilestone.label)}>
                {setMilestone.label}
              </span>
            )}
          </div>
        </div>
      })}
      <div className="ladder-tools">
        <Button size="sm" variant="ghost" icon="flame" onClick={() => tapped({ type: 'addWarmup', entry: entryIdx })}>{t('Add warm-up set')}</Button>
        <Button size="sm" variant="ghost" icon="minus" disabled={entry.sets.length <= 1} onClick={() => tapped({ type: 'removeSet', entry: entryIdx })}>{t('Remove set')}</Button>
        <Button size="sm" variant="ghost" icon="plus" onClick={() => tapped({ type: 'addSet', entry: entryIdx })}>{t('Add set')}</Button>
      </div>
    </div>
    <div className="extools">
      {!entry.notes && (
        <Button size="xs" icon="clipboard" aria-label={t('Add note')} onClick={() => exerciseNoteSheet(entryIdx)}>{t('Note')}</Button>
      )}
      <Button size="xs" icon="shuffle" aria-label={t('Replace exercise')} disabled={holding} onClick={() => replaceActiveExerciseFlow(entryIdx, send)}>{t('Replace')}</Button>
      {restKey}
    </div>
  </section>
}

const send: Send = command => {
  const res = useStore.getState().act(command, send)
  if (res.effects.some(e => e.type === 'open-finish')) workoutCompleteSheet()
  return res
}

const tapped: Send = command => {
  const res = send(command)
  if (!res.ok) toastWorkoutChanged()
  return res
}

interface NextLabelProps { name: string }

function NextLabel({ name }: NextLabelProps) {
  const [before, after = ''] = t('Next: {0}').split('{0}')
  return <span>{before}<span className="capitalize">{name}</span>{after}</span>
}

interface WhereButtonProps { index: number; count: number; onOpen: () => void }

function WhereButton({ index, count, onOpen }: WhereButtonProps) {
  if (!count) return null
  return <button className="wk-where" aria-haspopup="dialog" onClick={onOpen}>{t('Exercise {0} of {1}', index + 1, count)}<Icon name="chevronDown" /></button>
}

interface ActiveWorkoutProps { A: ActiveWorkoutRecord }

function ActiveWorkout({ A }: ActiveWorkoutProps) {
  const S = useStore(s => s.S)
  const catalogue = useCatalogue()
  const startRest = useUI(s => s.startRest)
  const resting = useUI(s => !!s.timer)
  const holding = useUI(s => !!s.work)
  const view = activeWorkoutView(A)
  const entryViews = activeEntriesView(S)
  const { cur, steps, stepIdx, progress: prog } = view
  const step = view.step?.entries ?? []
  const isSuperset = step.length > 1
  const stepKey = step.map(i => i + ':' + A.entries[i].id).join('+')
  const [shown, setShown] = useState({ key: stepKey, moved: false })
  if (shown.key !== stepKey) setShown({ key: stepKey, moved: true })
  const exRefs = useRef<Record<number, HTMLDivElement | null>>({})
  const pairShown = useRef<string | null>(null)
  useEffect(() => {
    if (!isSuperset) { pairShown.current = null; return }
    const arrived = pairShown.current !== stepKey
    pairShown.current = stepKey
    if (arrived) { if (typeof window.scrollTo === 'function') window.scrollTo(0, 0); return }
    const el = exRefs.current[cur]
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ behavior: 'smooth', block: 'nearest' })
  }, [cur, isSuperset, stepKey, A.entries.length])

  const nextIdx = view.nextStep?.entries[0] ?? null

  const pin = pinOf(A, cur)
  const pairAt = (first: number, second: number) => tapped({ type: 'pair', first, second, pin })
  const unpairAt = (idx: number) => tapped({ type: 'unpair', entry: idx })
  const goTo = (idx: number) => tapped({ type: 'goTo', entry: idx })
  const onPairPrev = !isSuperset && cur > 0 ? () => pairAt(cur - 1, cur) : null
  const onPairNext = !isSuperset && cur < A.entries.length - 1 ? () => pairAt(cur, cur + 1) : null

  const confirmRemoveExercise = (idx: number) => {
    const e = A.entries[idx]
    if (!e) return
    confirmSheet({
      title: t('Remove {0}?', catalogue.name(e.id)),
      message: view.hasPerformed[idx]
        ? t('The sets you logged for this exercise in this session will be lost.')
        : t('This removes the exercise from your current session.'),
      confirmText: t('Remove'), danger: true, onConfirm: () => tapped({ type: 'removeExercise', entry: idx, pin })
    })
  }
  const removeExerciseSheet = () => {
    if (step.length > 1) {
      supersetEntryChooser({
        title: t('Remove exercise'),
        prompt: t('Which exercise in this superset do you want to remove?'),
        entryIndices: step, catalogue, onPick: confirmRemoveExercise,
      })
    } else confirmRemoveExercise(cur)
  }

  const replaceExerciseSheet = () => {
    if (step.length > 1) {
      supersetEntryChooser({
        title: t('Replace exercise'),
        prompt: t('Which exercise in this superset do you want to replace?'),
        entryIndices: step, catalogue, onPick: idx => replaceActiveExerciseFlow(idx, send, pin),
      })
    } else replaceActiveExerciseFlow(cur, send, pin)
  }

  const reorderExerciseSheet = () => {
    useUI.getState().openSheet(close => <ReorderExercisesSheet close={close} send={tapped} />)
  }

  const listSheet = () => {
    useUI.getState().openSheet(close => <WorkoutListSheet close={close} send={tapped} />)
  }

  const editWorkoutSheet = () => {
    const name = step.map(i => catalogue.name(A.entries[i].id)).join(' + ')
    useUI.getState().openSheet(close => <EditWorkoutSheet close={close} name={name} count={A.entries.length}
      onReorder={reorderExerciseSheet} onReplace={replaceExerciseSheet} onPairPrev={onPairPrev} onPairNext={onPairNext}
      onRemove={removeExerciseSheet} />)
  }

  const restKey = <Button size="xs" icon="timer" className="ex-rest" aria-label={t('Rest {0}', fmtSec(S.restSec))} disabled={resting || holding} onClick={() => startRest(S.restSec, () => useStore.getState().S.sound)}>
    {fmtSec(S.restSec)}
  </Button>

  const discard = () => confirmSheet({ title: t('Discard workout?'), message: t('The sets you logged in this session will be lost.'), confirmText: t('Discard'), danger: true, onConfirm: () => { tapped({ type: 'discard' }); nav('/home') } })

  return <div className="workout">
    <header className="hdr wk-hdr">
      <button className="iconbtn bare wk-min" aria-label={t('Minimize workout')} onClick={() => nav('/home')}><Icon name="chevronDown" /></button>
      <div className="wk-title">
        <h1 className="sr-only">{A.name}</h1>
        <WhereButton index={stepIdx} count={steps.length} onOpen={listSheet} />
        <div className="sub"><Elapsed start={A.start} /> · {t('{0} sets', prog.done + '/' + prog.total)}</div>
      </div>
      <button className={'btn sm wk-finish ' + (prog.allDone ? 'done' : 'plain')} aria-label={t('Finish')} onClick={finishWorkout}>{t('Finish')}</button>
      {steps.length > 0 && <div className="lad" role="group" aria-label={t('Exercises in this workout')}>
        {steps.map(({ entries: stepEntries, done, total }, k) => {
          return <button key={stepEntries[0]} className={'lad-s' + (k === stepIdx ? ' on' : '')} aria-current={k === stepIdx ? 'step' : undefined}
            aria-label={t('Go to {0}', stepEntries.map(i => catalogue.name(A.entries[i].id)).join(' + '))}
            onClick={() => goTo(stepEntries[0])}>
            <span className="lad-b"><i style={{ transform: `scaleX(${total ? done / total : 0})` }} /></span>
          </button>
        })}
      </div>}
    </header>

    {A.entries.length ? <>
      {isSuperset ? (
        <div className="ss-card">
          <div className="ss-hd">
            <span className="row"><Icon name="link" />{t('Superset · do these back-to-back, rest when done')}</span>
            <Button size="xs" variant="ghost" icon="link" title={t('Unpair')} onClick={() => unpairAt(cur)}>{t('Unpair')}</Button>
          </div>
          {step.map((idx, k) => <div key={idx} ref={el => { exRefs.current[idx] = el }} className="ss-ex" data-exidx={idx}>
            {k > 0 && <div className="ss-amp"><Icon name="plus" /></div>}
            <ExerciseBlock entryIdx={idx} entryView={entryViews[idx]} catalogue={catalogue} compact isCurrent={idx === cur} restKey={k === 0 ? restKey : null} send={send} />
          </div>)}
        </div>
      ) : (
        <ExerciseBlock entryIdx={cur} entryView={entryViews[cur]} catalogue={catalogue} arrived={shown.moved} restKey={restKey} send={send} />
      )}
      {nextIdx != null && <button className="btn go wk-next" onClick={() => goTo(nextIdx)}>
        <NextLabel name={catalogue.name(A.entries[nextIdx].id)} /><Icon name="chevronRight" />
      </button>}
    </> : <div className="empty"><div className="ico"><Icon name="shuffle" /></div>{t('Freestyle workout — add your first exercise.')}</div>}

    <div className="wk-nav">
      <Button icon="chevronLeft" disabled={!view.canPrev} onClick={() => tapped({ type: 'prev' })}>{t('Prev')}</Button>
      <Button trailingIcon="chevronRight" disabled={!view.canNext} onClick={() => tapped({ type: 'next' })}>{t('Next')}</Button>
    </div>
    <div className="wk-nav">
      <Button onClick={() => exercisePicker(ex => {
        const routine = routineAtStart(A, S.routines)
        const freestyle = !A.routineId
        const seed = freestyle ? freestyleConfig(S, { id: ex.id, ...defaultConfig(ex.id, catalogue) }) : null
        exConfigSheet(ex, {
          onSave: cfg => tapped({ type: 'addExercise', exId: ex.id, target: cfg }),
          routine,
          initial: seed,
        })
      })} icon="plus">{t('Add exercise')}</Button>
      {A.entries.length > 0 && <Button icon="pencil" onClick={editWorkoutSheet}>{t('Edit workout')}</Button>}
    </div>
    <button className="btn ghost wk-discard" onClick={discard}>{t('Discard workout')}</button>
  </div>
}

export default function Workout() {
  const active = useStore(s => s.S.active)
  return active ? <ActiveWorkout A={active} /> : <StartChooser />
}
