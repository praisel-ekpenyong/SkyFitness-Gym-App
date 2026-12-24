import { useState } from 'react'
import type { ReactNode } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { fmtNum, fmtVol, fmtDur, durPart, setCount } from '../lib/format.ts'
import { fmtDate, MONTHS_LONG, monthKey, weekKey, isoOf, parseDay, mondayIndexOf, DAYS_MONDAY_FIRST } from '../lib/dates.ts'
import { setLabel } from '../lib/set-label.ts'
import { readSet } from '../lib/units.ts'
import { sessionBodyweight } from '../lib/bodyweight.ts'
import { isWarmupRow, isWorkSet } from '../lib/set-row.ts'
import { loadRecords } from '../lib/training-log.ts'
import { workoutSummary, summarizeWorkouts } from '../lib/workout-summary.ts'
import { rangeReading, streakReading } from '../lib/schedule.ts'
import { DAY_CLASS } from '../components/day-status.ts'
import { monthRecap } from '../lib/recap.ts'
import { recapDelta } from '../lib/recap-delta.ts'
import { weekExplanation, markLabel, markIcon } from '../lib/streak-explain.ts'
import { glyphOf, GLYPH_LABELS } from '../lib/glyphs.ts'
import { Thumb } from '../components/Media.tsx'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { useToday } from '../components/use-today.ts'
import { Button } from '../components/ui.tsx'
import { SessionMuscleDistribution } from '../components/SessionMuscleDistribution.tsx'
import { t } from '../lib/i18n.ts'
import { confirmSheet } from './confirm.tsx'
import { correctWorkoutSheet } from './correct-workout.tsx'
import { dayOverrideSheet } from './schedule.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { Profile, SetRow, Workout } from '../lib/types.ts'

interface WorkoutDetailProps { w: Workout, close: () => void }

export function WorkoutDetail({ w: opened, close }: WorkoutDetailProps) {
  const st = useStore(s => s.S)
  const w = st.workouts.find(x => x.id === opened.id) ?? opened
  const catalogue = useCatalogue()
  const recordIds = loadRecords(st, w).map(r => r.id)
  const sum = workoutSummary(st, w)
  const bwThen = sessionBodyweight(st, w)
  return (
    <>
      <h3>{w.name}</h3>
      <div className="sheet-sub">
        {[fmtDate(w.date, true), ...durPart(sum.durationMs ?? 0), fmtVol(sum.tonnage, st.unit), ...(bwThen ? [fmtVol(bwThen, st.unit)] : [])].join(' · ')}
      </div>
      {w.entries.map((e, i) => {
        const ex = catalogue.get(e.id)
        const doneSets = (e.sets || []).filter(s => s.done)
        const warmups = doneSets.filter(isWarmupRow)
        const workSets = doneSets.filter(isWorkSet)
        const formatSets = (sets: SetRow[]) => sets.map(s => setLabel(e.id, readSet(s, e, w, st.unit), catalogue, e.target)).join('  ·  ')
        return (
          <div key={i} className="row ex-entry">
            {ex && <Thumb ex={ex} />}
            <div className="grow">
              <div className="tt capitalize">
                {catalogue.name(e)} {recordIds.includes(e.id) && <span className="pr"><Icon name="trophy" />{t('Record')}</span>}
              </div>
              {warmups.length > 0 && (
                <div className="ss-warm">
                  {t('Warm-up: {0}', formatSets(warmups))}
                </div>
              )}
              {workSets.length > 0 && (
                <div className="ss">
                  {formatSets(workSets)}
                </div>
              )}
              {!doneSets.length && (
                <div className="ss">
                  {t('no sets')}
                </div>
              )}
              {e.notes && <div className="exnote">{e.notes}</div>}
            </div>
          </div>
        )
      })}
      <div className="workout-detail-distribution detail-map">
        <SessionMuscleDistribution workout={w} body={st.body} compact />
      </div>
      <Button icon="pencil" onClick={() => correctWorkoutSheet(w)}>{t('Correct sets')}</Button>
      <div className="gap8" />
      <Button
        variant="danger"
        onClick={() => confirmSheet({
          title: t('Delete workout?'),
          message: t('This removes it from your history for good.'),
          confirmText: t('Delete'),
          danger: true,
          onConfirm: () => {
            const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'deleteWorkout', id: w.id }))
            close()
            if (ok) useUI.getState().toast(t('Workout deleted'))
          },
        })}
      >
        {t('Delete')}
      </Button>
    </>
  )
}
export const workoutDetailSheet = (w: Workout) => useUI.getState().openSheet(close => <WorkoutDetail w={w} close={close} />)

interface MonthSheetProps { start?: string, close: () => void }

const calendarDayProps = (trained: boolean, isToday: boolean) => ({
  className: 'cal-d' + (trained ? ' trained' : '') + (isToday ? ' today' : ''),
  'aria-current': isToday ? 'date' as const : undefined,
})

export function Calendar({ start, close }: MonthSheetProps) {
  const st = useStore(s => s.S)
  const [cur, setCur] = useState(() => { const d = start ? parseDay(start) : new Date(); d.setDate(1); return d })
  const [sel, setSel] = useState<string | null>(null)
  const goMonth = (d: Date) => { setCur(d); setSel(null) }
  const today = useToday()
  const streak = streakReading(st, parseDay(today).getTime())
  const y = cur.getFullYear(), mo = cur.getMonth()
  const reading = rangeReading(st, isoOf(new Date(y, mo, 1)), isoOf(new Date(y, mo + 1, 0)))
  const dayAt = new Map(reading.days.map(day => [day.iso, day]))
  const marks = new Map(streak.weeks.map(w => [w.key, w]))
  const startOffset = mondayIndexOf(new Date(y, mo, 1))
  const daysIn = new Date(y, mo + 1, 0).getDate()
  const monthWs = reading.days.flatMap(day => day.workouts)
  const month = summarizeWorkouts(st, monthWs)
  const cells = []
  for (let i = 0; i < startOffset; i++) cells.push(<div key={'e' + i} />)
  for (let d = 1; d <= daysIn; d++) {
    const iso = isoOf(new Date(y, mo, d))
    const day = dayAt.get(iso)
    const ws = day?.workouts ?? []
    const dotCls = DAY_CLASS[day?.status ?? 'none']
    cells.push(
      <button
        key={d}
        {...calendarDayProps(day?.status === 'trained', iso === today)}
        onClick={() => {
          if (!ws.length) { close(); dayOverrideSheet(iso); return }
          if (ws.length === 1) { close(); workoutDetailSheet(ws[0]); return }
          close()
          useUI.getState().openSheet(c2 => (
            <>
              <h3>{fmtDate(iso, true)}</h3>
              <div className="list">
                {ws.map(w => <WorkoutRow key={w.id} data={workoutRowData(st, w)} onClick={() => { c2(); workoutDetailSheet(w) }} />)}
              </div>
            </>
          ))
        }}
      >
        <span>{d}</span><i className={dotCls} />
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
      <div className="cal-top">
        <h3>{t(MONTHS_LONG[mo])} <span>{y}</span></h3>
        <button className="iconbtn" onClick={() => goMonth(new Date(y, mo - 1, 1))} aria-label={t('Previous month')}><Icon name="chevronLeft" /></button>
        <button className="iconbtn" onClick={() => goMonth(new Date(y, mo + 1, 1))} aria-label={t('Next month')}><Icon name="chevronRight" /></button>
      </div>
      <p className="para cal-sum">
        {monthWs.length
          ? t('{0}, {1}, {2}', t(monthWs.length === 1 ? '{0} workout' : '{0} workouts', fmtNum(monthWs.length)), fmtDur(month.durationMs), fmtVol(month.tonnage, st.unit))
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
      <p className="para">{t('Tap a yellow day to see the workout, or any other day to plan one.')}</p>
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

  const deltaBadge = (key: DeltaKey) => {
    const delta = recapDelta(rec, key, st.unit, isCurrent)
    return delta ? <span className="delta-pill" style={{ color: DELTA_COLORS[delta.tone] }}>{delta.label}</span> : null
  }

  const MetricRow = ({ label, value, deltaKey }: MetricRowProps) => (
    <div className="lrow">
      <div className="lrow-m"><div className="lrow-t">{label}</div></div>
      <div className="recap-v">
        <span className="recap-n">{value}</span>
        {deltaBadge(deltaKey)}
      </div>
    </div>
  )

  return (
    <>
      <div className="row between sheet-head">
        <button className="iconbtn" onClick={() => setCur(new Date(y, mo - 1, 1))} aria-label={t('Previous month')}><Icon name="chevronLeft" /></button>
        <div className="recap-title"><h3>{t('{0} {1}', t(MONTHS_LONG[mo]), y)}</h3>{isCurrent && <div className="recap-sofar">{t('So far')}</div>}</div>
        <button className="iconbtn" onClick={() => setCur(new Date(y, mo + 1, 1))} aria-label={t('Next month')}><Icon name="chevronRight" /></button>
      </div>
      {viewedEmpty && (
        <div className="small muted cal-sum recap-empty">{t('No workouts in {0}', `${t(MONTHS_LONG[mo])} ${y}`)}</div>
      )}
      <div className="sect-b">
        <MetricRow label={t('Workouts')} value={fmtNum(rec.workouts)} deltaKey="workouts" />
        <MetricRow label={t('Time trained')} value={rec.durationMs ? fmtDur(rec.durationMs) : '—'} deltaKey="durationMs" />
        <MetricRow label={t('Volume')} value={fmtVol(rec.vol, st.unit)} deltaKey="vol" />
        <MetricRow label={t('Sets')} value={fmtNum(rec.sets)} deltaKey="sets" />
      </div>
      {(rec.prs.length > 0 || rec.e1prs.length > 0) && (
        <div>
          {rec.prs.length > 0 && (
            <>
              <h4 className="sec"><Icon name="trophy" />{t('Records')}</h4>
              <div className="sect-b">
                {rec.prs.map(id => {
                  const name = catalogue.name({ id })
                  return <div key={id} className="lrow"><div className="lrow-m"><div className="lrow-t capitalize">{name}</div></div></div>
                })}
              </div>
            </>
          )}
          {rec.e1prs.length > 0 && (
            <>
              <h4 className="sec"><Icon name="chartLine" />{t('Estimated 1RM records')}</h4>
              <div className="sect-b">
                {rec.e1prs.map((p, i) => {
                  const name = catalogue.name({ id: p.id })
                  return (
                    <div key={p.id + '-' + i} className="lrow">
                      <div className="lrow-m"><div className="lrow-t capitalize">{name}</div><div className="lrow-s nocap">{fmtVol(p.est, st.unit)} · {fmtNum(p.weight)} × {p.r}</div></div>
                      <div className="lrow-v nocap">{fmtDate(p.date, true)}</div>
                    </div>
                  )
                })}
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
      className="item"
      role="button"
      tabIndex={0}
      aria-label={t('{0}, {1}, {2}', w.name, fmtDate(w.date, true), setCount(sum.workSets))}
      onClick={onClick}
      onKeyDown={e => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); if (onClick) onClick() } }}
    >
      <span className="lrow-i"><Icon name={glyph} aria-label={t(GLYPH_LABELS[glyph] || glyph)} aria-hidden={false} /></span>
      <div className="grow">
        <div className="tt">{w.name}</div>
        <div className="ss">
          {[fmtDate(w.date, true), ...durPart(sum.durationMs ?? 0), setCount(sum.workSets), fmtVol(sum.tonnage, unit)].join(' · ')}
        </div>
      </div>
      {recordCount > 0 && <span className="pr"><Icon name="trophy" />{t(recordCount === 1 ? '{0} record' : '{0} records', fmtNum(recordCount))}</span>}
      <Icon name="chevronRight" className="chev" />
    </div>
  )
}
