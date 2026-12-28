import { useState } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { durPart, fmtDur, fmtLoad, fmtNum, fmtVol, sentenceCase, setCount } from '../lib/format.ts'
import { fmtDate, MONTHS_LONG, monthKey, weekKey, isoOf, parseDay, mondayIndexOf, DAYS_MONDAY_FIRST } from '../lib/dates.ts'
import { effortColumn, setReading } from '../lib/set-label.ts'
import { muscleSplit } from '../lib/muscle-load.ts'
import { readSet } from '../lib/units.ts'
import { sessionBodyweight } from '../lib/bodyweight.ts'
import { isBodyweight, isPerformed, isWarmupRow, isWorkSet, loggedMode } from '../lib/set-row.ts'
import { loadRecords } from '../lib/training-log.ts'
import { workoutSummary, summarizeWorkouts } from '../lib/workout-summary.ts'
import { streakReading } from '../lib/schedule.ts'
import { rangeReading } from '../lib/week-reading.ts'
import { DAY_CLASS, DAY_MARK } from '../components/day-status.ts'
import { monthRecap } from '../lib/recap.ts'
import { recapDelta } from '../lib/recap-delta.ts'
import { weekExplanation, markLabel, markIcon } from '../lib/streak-explain.ts'
import { glyphOf, GLYPH_LABELS } from '../lib/glyphs.ts'
import { Thumb } from '../components/Media.tsx'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { useToday } from '../components/use-today.ts'
import { calendarDayProps, MonthHead } from '../components/MonthHead.tsx'
import { Button } from '../components/ui.tsx'
import { Heading } from '../components/PageTabs.tsx'
import { t } from '../lib/i18n.ts'
import { confirmSheet } from './confirm.tsx'
import { correctWorkoutSheet } from './correct-workout.tsx'
import { dayOverrideSheet } from './schedule.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { Entry, Profile, SetRow, Workout } from '../lib/types.ts'

const durOrDash = (ms: number | null): string => (ms ? fmtDur(ms) : '—')

interface WorkoutDetailProps { w: Workout, close: () => void }

interface EntrySetsProps { e: Entry, w: Workout, recordSet: SetRow | null | undefined }

const SET_HEADS = { reps: 'Weight and reps', time: 'Time', cardio: 'Time and speed' }

const setsHead = (e: Entry, catalogue: ReturnType<typeof useCatalogue>) => {
  const mode = loggedMode(e, { metric: true }) ?? 'reps'
  const loadless = mode === 'reps' && isBodyweight({ ...e.target, id: e.id }, catalogue) && !e.sets.some(s => isPerformed(s) && s.weight)
  return loadless ? 'Reps' : SET_HEADS[mode]
}

function EntrySets({ e, w, recordSet }: EntrySetsProps) {
  const unit = useStore(s => s.S.unit)
  const catalogue = useCatalogue()
  const performed = e.sets.filter(isPerformed)
  const effort = effortColumn(performed)
  if (!performed.length) return <p className="para">{t('No sets logged')}</p>
  const line = (set: SetRow, name: string) => <tr key={name}>
    <th scope="row">{name}</th>
    <td>{setReading(e.id, readSet(set, e, w, unit), catalogue, unit, e.target)}
      {set === recordSet && <span className="record"><Icon name="trophy" />{t('Record')}</span>}</td>
    {effort && <td>{effort.cell(set)}</td>}
  </tr>
  return <table className="wd-sets">
    <thead><tr>
      <th scope="col">{t('Set')}</th>
      <th scope="col">{t(setsHead(e, catalogue))}</th>
      {effort && <th scope="col">{effort.head}</th>}
    </tr></thead>
    <tbody>
      {performed.filter(isWarmupRow).map((s, i) => line(s, t('W{0}', i + 1)))}
      {performed.filter(isWorkSet).map((s, i) => line(s, fmtNum(i + 1)))}
    </tbody>
  </table>
}

interface WorkoutEntryProps { e: Entry, w: Workout, record: ReturnType<typeof loadRecords>[number] | undefined }

function WorkoutEntry({ e, w, record }: WorkoutEntryProps) {
  const catalogue = useCatalogue()
  const [noteOpen, setNoteOpen] = useState(false)
  const ex = catalogue.get(e.id)
  const name = sentenceCase(catalogue.name(e))
  const recordSet = e.sets.find(s => s === record?.set)
  return <section className="wd-ex" aria-label={name}>
    <div className="wd-name">
      {ex && <Thumb ex={ex} />}
      <h3>{name}{record && !record.set && <span className="record"><Icon name="trophy" />{t('Record')}</span>}</h3>
      {e.notes && <Button size="xs" variant={noteOpen ? 'primary' : 'tinted'} aria-expanded={noteOpen} aria-label={t('Note for {0}', name)}
        onClick={() => setNoteOpen(v => !v)}>{t('Note')}</Button>}
    </div>
    {noteOpen && <p className="wd-text">{e.notes}</p>}
    <EntrySets e={e} w={w} recordSet={recordSet} />
  </section>
}

function MuscleSplit({ w }: { w: Workout }) {
  const split = muscleSplit(w, useCatalogue())
  if (!split.length) return null
  return <section>
    <h2 className="subhead">{t('Muscle split')}</h2>
    {split.map(({ region, percent }) => <div key={region} className="wd-split">
      <span>{t(region)}</span>
      <div><i style={{ width: `${percent / split[0].percent * 82}%` }} /><span>{fmtNum(percent)}%</span></div>
    </div>)}
  </section>
}

export function WorkoutDetail({ w: opened, close }: WorkoutDetailProps) {
  const st = useStore(s => s.S)
  const w = st.workouts.find(x => x.id === opened.id) ?? opened
  const records = loadRecords(st, w)
  const sum = workoutSummary(st, w)
  const bwThen = sessionBodyweight(st, w)
  const askDelete = () => confirmSheet({
    title: t('Delete workout?'),
    message: t('This removes it from your history for good.'),
    confirmText: t('Delete'),
    danger: true,
    onConfirm: () => {
      const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'deleteWorkout', id: w.id }))
      close()
      if (ok) useUI.getState().toastSaved(t('Workout deleted'))
    },
  })
  return <div className="pg open wd">
    <div className="ohead"><button type="button" className="iconbtn" aria-label={t('Back')} onClick={close}><Icon name="chevronLeft" /></button></div>
    <div className="wd-top"><Heading size="name" lines={2}>{w.name}</Heading></div>
    <p className="wd-date">{[fmtDate(w.date, true), ...(bwThen ? [t('Body weight {0}', fmtVol(bwThen, st.unit))] : [])].join(' · ')}</p>
    <dl className="wd-stats">
      <div><dt>{t('Time')}</dt><dd>{durOrDash(sum.durationMs)}</dd></div>
      <div><dt>{t('Weight lifted')}</dt><dd>{fmtVol(sum.tonnage, st.unit)}</dd></div>
      <div><dt>{t('Sets')}</dt><dd>{fmtNum(sum.workSets)}</dd></div>
      <div><dt>{t('Records')}</dt><dd className={records.length ? 'record' : undefined}>{records.length > 0 && <Icon name="trophy" />}{fmtNum(records.length)}</dd></div>
    </dl>
    <MuscleSplit w={w} />
    <div className="pair wd-head">
      <h2 className="subhead">{t('Workout')}</h2>
      <button type="button" className="linekey grey" onClick={() => correctWorkoutSheet(w)}>{t('Edit workout')}</button>
    </div>
    {w.entries.map((e, i) => <WorkoutEntry key={e.target?.rowId ?? `${e.id}:${i}`} e={e} w={w} record={records.find(r => r.id === e.id && (!r.set || e.sets.includes(r.set)))} />)}
    <Button variant="danger" icon="trash" onClick={askDelete}>{t('Delete workout')}</Button>
  </div>
}
export const workoutDetailSheet = (w: Workout) => useUI.getState().openSheet(close => <WorkoutDetail w={w} close={close} />, { kind: 'full' })

function DayMark({ status }: { status: string }) {
  const mark = DAY_MARK[status]
  return <><i className={DAY_CLASS[status]} />{mark && <span className="sr-only"> {t(mark)}</span>}</>
}

interface MonthSheetProps { start?: string, close: () => void }

export function Calendar({ start, close }: MonthSheetProps) {
  const st = useStore(s => s.S)
  const [cur, setCur] = useState(() => { const d = start ? parseDay(start) : new Date(); d.setDate(1); return d })
  const [sel, setSel] = useState<string | null>(null)
  const goMonth = (d: Date) => { setCur(d); setSel(null) }
  const today = useToday()
  const streak = streakReading(st, parseDay(today).getTime())
  const y = cur.getFullYear(), mo = cur.getMonth()
  const reading = rangeReading(st, isoOf(new Date(y, mo, 1)), isoOf(new Date(y, mo + 1, 0)), today)
  const dayAt = new Map(reading.map(day => [day.iso, day]))
  const marks = new Map(streak.weeks.map(w => [w.key, w]))
  const startOffset = mondayIndexOf(new Date(y, mo, 1))
  const daysIn = new Date(y, mo + 1, 0).getDate()
  const monthWs = reading.flatMap(day => day.logged)
  const month = summarizeWorkouts(st, monthWs)
  const cells = []
  for (let i = 0; i < startOffset; i++) cells.push(<div key={'e' + i} />)
  for (let d = 1; d <= daysIn; d++) {
    const iso = isoOf(new Date(y, mo, d))
    const day = dayAt.get(iso)
    const ws = day?.logged ?? []
    const status = day?.status ?? 'none'
    cells.push(
      <button
        key={d}
        {...calendarDayProps(status === 'trained', iso === today)}
        onClick={() => {
          if (!ws.length) { close(); dayOverrideSheet(iso); return }
          if (ws.length === 1) { close(); workoutDetailSheet(ws[0]); return }
          close()
          useUI.getState().openSheet(c2 => (
            <>
              <h3>{fmtDate(iso, true)}</h3>
              <div className="lines">
                {ws.map(w => <WorkoutRow key={w.id} data={workoutRowData(st, w)} onClick={() => { c2(); workoutDetailSheet(w) }} />)}
              </div>
            </>
          ))
        }}
      >
        <span>{d}</span><DayMark status={status} />
      </button>
    )
  }
  const padded = [...cells]
  while (padded.length % 7) padded.push(<div key={'p' + padded.length} />)
  const rows = []
  for (let r = 0; r < padded.length / 7; r++) {
    const monday = new Date(y, mo, 1 - startOffset + r * 7, 12)
    const mondayIso = isoOf(monday)
    const wk = weekKey(mondayIso)
    const rec = marks.get(wk)
    const icon = rec ? markIcon(rec.state) : null
    rows.push(
      ...padded.slice(r * 7, r * 7 + 7),
      rec
        ? (
          <button
            key={'m' + r}
            type="button"
            className={'cal-mark ' + rec.state + (sel === wk ? ' on' : '')}
            aria-label={markLabel(fmtDate(mondayIso), rec.state)}
            aria-pressed={sel === wk}
            onClick={() => setSel(wk)}
          >
            {icon && <Icon name={icon} />}
          </button>
        )
        : <span key={'m' + r} className="cal-mark-gap" />
    )
  }
  const selected = sel ? marks.get(sel) : null
  return (
    <>
      <MonthHead month={cur} onMonth={goMonth} />
      <p className="para cal-sum">
        {monthWs.length
          ? t('{0}, {1}, {2}', t(monthWs.length === 1 ? '{0} workout' : '{0} workouts', fmtNum(monthWs.length)), durOrDash(month.durationMs), fmtVol(month.tonnage, st.unit))
          : t('No workouts this month')}
      </p>
      <div className="cal-grid">
        {DAYS_MONDAY_FIRST.map(l => <div key={l} className="cal-h">{t(l)}</div>)}
        <div className="cal-h" aria-hidden="true" />
        {rows}
      </div>
      <p className="small cal-explain" aria-live="polite">{selected ? weekExplanation(selected) : ''}</p>
      <div className="cal-legend">
        <span><i className="done" />{t('Trained')}</span>
        <span><i className="plan" />{t('Planned')}</span>
        <span><i className="ovr" />{t('Rescheduled')}</span>
      </div>
      <div className="lines">
        <div className="line"><span className="nm">{t('Streak')}</span><span className="sm">{t(streak.current === 1 ? '{0} week' : '{0} weeks', fmtNum(streak.current))}</span></div>
        <div className="line"><span className="nm">{t('Best streak')}</span><span className="sm">{t(streak.best === 1 ? '{0} week' : '{0} weeks', fmtNum(streak.best))}</span></div>
      </div>
      <p className="para">{t('Tap a yellow day to see the workout, or any other day to log or plan one.')}</p>
    </>
  )
}
export const calendarSheet = (start?: string) => useUI.getState().openSheet(close => <Calendar start={start} close={close} />)

const DELTA_COLORS = { ahead: 'var(--acc)', behind: 'var(--red-text)', level: 'var(--label-2)' }

type DeltaKey = Parameters<typeof recapDelta>[1]
interface MetricRowProps { label: ReactNode, value: ReactNode, deltaKey: DeltaKey }

export function RecapSheet({ start, close }: MonthSheetProps) {
  const st = useStore(s => s.S)
  const catalogue = useCatalogue()
  const [cur, setCur] = useState(() => {
    const d = start ? new Date(monthKey(start) + '-01T12:00:00') : new Date()
    d.setDate(1)
    return d
  })
  const y = cur.getFullYear(), mo = cur.getMonth()
  const ym = monthKey(isoOf(cur))
  const isCurrent = ym === monthKey(useToday())
  const rec = monthRecap(st, ym)
  const viewedEmpty = rec.workouts === 0

  const MetricRow = ({ label, value, deltaKey }: MetricRowProps) => {
    const delta = recapDelta(rec, deltaKey, st.unit, isCurrent)
    return <div className="line fold">
      <span className="nm">{label}</span>
      {delta && <span className="delta-pill" style={{ color: DELTA_COLORS[delta.tone] }}>{delta.label}</span>}
      <span className="amt">{value}</span>
    </div>
  }

  return (
    <>
      <MonthHead month={cur} onMonth={setCur} />
      {isCurrent && <p className="para cal-sum">{t('So far')}</p>}
      {viewedEmpty && <p className="para cal-sum">{t('No workouts in {0}', `${t(MONTHS_LONG[mo])} ${y}`)}</p>}
      <div className="lines short list-top">
        <MetricRow label={t('Workouts')} value={fmtNum(rec.workouts)} deltaKey="workouts" />
        <MetricRow label={t('Time trained')} value={durOrDash(rec.durationMs)} deltaKey="durationMs" />
        <MetricRow label={t('Weight lifted')} value={fmtVol(rec.vol, st.unit)} deltaKey="vol" />
        <MetricRow label={t('Sets')} value={fmtNum(rec.sets)} deltaKey="sets" />
      </div>
      {(rec.prs.length > 0 || rec.e1prs.length > 0) && (
        <div>
          {rec.prs.length > 0 && (
            <>
              <h4 className="sec"><Icon name="trophy" />{t('Records')}</h4>
              <div className="lines short">
                {rec.prs.map(id => <div key={id} className="line"><span className="nm">{sentenceCase(catalogue.name({ id }))}</span></div>)}
              </div>
            </>
          )}
          {rec.e1prs.length > 0 && (
            <>
              <h4 className="sec"><Icon name="chartLine" />{t('Estimated 1RM records')}</h4>
              <div className="lines">
                {rec.e1prs.map((p, i) => <div key={p.id + '-' + i} className="line">
                  <span className="nm">{sentenceCase(catalogue.name({ id: p.id }))}<span className="sub">{fmtVol(p.est, st.unit)} · {fmtLoad(p.weight)} × {p.r}</span></span>
                  <span className="sm">{fmtDate(p.date, true)}</span>
                </div>)}
              </div>
            </>
          )}
        </div>
      )}
      {rec.prs.length === 0 && rec.e1prs.length === 0 && !viewedEmpty && (
        <div className="small muted cal-sum note">{t('No records this month')}</div>
      )}
      <div className="more-row">
        <Button variant="ghost" size="sm" trailingIcon="calendar" onClick={() => { close(); calendarSheet(ym + '-01') }}>{t('View calendar')}</Button>
      </div>
    </>
  )
}
export const recapSheet = (start: string) => useUI.getState().openSheet(close => <RecapSheet start={start} close={close} />)

export function workoutRowData(S: Profile, w: Workout) {
  return {
    w,
    glyph: glyphOf((S.routines.find(r => r.id === w.routineId) || {}).icon, ICON_NAMES),
    recordCount: loadRecords(S, w).length,
    sum: workoutSummary(S, w),
    unit: S.unit,
  }
}

interface WorkoutRowProps { data: ReturnType<typeof workoutRowData>, onClick?: () => void }

export function WorkoutRow({ data, onClick }: WorkoutRowProps) {
  const { w, glyph, recordCount, sum, unit } = data
  return (
    <div
      className="line"
      role="button"
      tabIndex={0}
      aria-label={t('{0}, {1}, {2}', w.name, fmtDate(w.date, true), setCount(sum.workSets))}
      onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onClick) onClick() } }}
    >
      <span className="lrow-i"><Icon name={glyph} aria-label={t(GLYPH_LABELS[glyph] || glyph)} aria-hidden={false} /></span>
      <span className="nm">{w.name}
        <span className="sub">{[fmtDate(w.date, true), ...durPart(sum.durationMs ?? 0), setCount(sum.workSets), fmtVol(sum.tonnage, unit)].join(' · ')}</span>
      </span>
      {recordCount > 0 && <span className="pr"><Icon name="trophy" />{t(recordCount === 1 ? '{0} record' : '{0} records', fmtNum(recordCount))}</span>}
      <Icon name="chevronRight" className="chev" />
    </div>
  )
}
