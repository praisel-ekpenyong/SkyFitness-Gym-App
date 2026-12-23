import { useEffect, useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { tonnage, lastWorkoutInRoutine } from '../lib/training-log.ts'
import { rangeReading, weekReading } from '../lib/schedule.ts'
import { DAY_CLASS } from '../components/day-status.ts'
import { goalDeltaColor } from '../components/goal-delta-color.ts'
import { latestWeighIn, prevWeighIn, deltaTowardGoal, weighIns } from '../lib/bodyweight.ts'
import { fmtNum, fmtSigned, fmtVol, NBSP } from '../lib/format.ts'
import { fmtDate, todayISO, parseDay, DAYS, workoutTimestamp } from '../lib/dates.ts'
import { exLine } from '../lib/format.ts'
import { t, dateLocale } from '../lib/i18n.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { heroReading, muscleNames, daySummary, weekSpan, weekLabel, weekProgressText, weekBlocks, goalProgressText } from '../lib/home.ts'
import { selectFatigue } from '../lib/stats-selectors.ts'
import { FATIGUE_LEVELS } from '../lib/recovery.ts'
import { weighInSheet, goalSheet } from '../sheets/bodyweight.tsx'
import { dayOverrideSheet } from '../sheets/schedule.tsx'
import { calendarSheet } from '../sheets/history.tsx'
import { startFlow } from '../sheets/session.tsx'
import { exerciseDetailSheet } from '../sheets/exercise-detail.tsx'
import LineChart from '../components/LineChart.tsx'
import BodyMap from '../components/BodyMap.tsx'
import Icon from '../components/Icon.tsx'
import { useToday } from '../components/use-today.ts'
import { Thumb } from '../components/Media.tsx'
import { Button } from '../components/ui.tsx'
import StarterCard from '../components/StarterCard.tsx'
import { fitName, stackClasses, NAME_LAYOUTS } from '../lib/name-fit.ts'
import type { Catalogue } from '../lib/catalogue.ts'
import type { HeroStatus } from '../lib/home.ts'
import type { Profile, Routine, Unit } from '../lib/types.ts'

type RangeReading = ReturnType<typeof rangeReading>
type WeekReading = ReturnType<typeof weekReading>

interface RecoveryMapProps { S: Profile }

function RecoveryMap({ S }: RecoveryMapProps) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const refresh = () => setNow(Date.now())
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') refresh()
    }
    const interval = setInterval(refresh, 60_000)
    document.addEventListener('visibilitychange', onVisibilityChange)
    return () => {
      clearInterval(interval)
      document.removeEventListener('visibilitychange', onVisibilityChange)
    }
  }, [])
  const fatigue = useMemo(() => selectFatigue(S, now), [S, now])
  const tired = Object.keys(fatigue.states).filter(m => fatigue.states[m] !== 'ready')
  return <>
    <div className="home-hero-map"><BodyMap className="hm-fatigue" load={fatigue.values} thresholds={FATIGUE_LEVELS} body={S.body} /></div>
    <div className="home-hero-note">{tired.length
      ? t('Still recovering: {0}', muscleNames(tired))
      : t('Every muscle is recovered.')}</div>
  </>
}

interface HeroBadgeProps { status: HeroStatus, rescheduled: boolean }

function HeroBadge({ status, rescheduled }: HeroBadgeProps) {
  if (status === 'active') return <span className="home-badge active"><span className="home-badge-dot" />{t('In progress')}</span>
  if (status === 'done') return <span className="home-badge done"><Icon name="check" />{t('Completed today')}</span>
  if (status === 'scheduled') return <span className="home-badge scheduled">{rescheduled ? t('Rescheduled today') : t('Scheduled today')}</span>
  return <span className="home-badge rest">{t('Rest day')}</span>
}

interface HeroActionProps { status: HeroStatus, routineId: string | undefined }

function HeroAction({ status, routineId }: HeroActionProps) {
  const nav = useNavigate()
  if (status === 'active') return <Button variant="primary" className="live" icon="timer" onClick={() => { void nav('/workout') }}>
    {t('Resume workout')}
  </Button>
  if (status === 'done') return <Button variant="tinted" icon="plus" onClick={() => startFlow(routineId)}>
    {t('Start another session')}
  </Button>
  if (status === 'scheduled') return <Button variant="primary" className="go" icon="play" onClick={() => startFlow(routineId)}>
    {t('Start workout')}
  </Button>
  return <Button variant="tinted" icon="plus" onClick={() => dayOverrideSheet(todayISO())}>
    {t('Pick a workout for today')}
  </Button>
}

interface HeroCardProps { S: Profile, today: WeekReading['today'], catalogue: Catalogue }

function HeroCard({ S, today, catalogue }: HeroCardProps) {
  const { routine, overridden, workouts } = today
  const doneToday = today.status === 'trained'
  const { status, name, meta, load, muscles } = heroReading(S.active, routine, doneToday, catalogue)
  const fit = fitName(name, NAME_LAYOUTS.hero)
  const lastSame = routine && !doneToday && !S.active ? lastWorkoutInRoutine(S, routine.id) : null

  return <section className={`home-hero hero-${status}`}>
    <div className="home-hero-head">
      <HeroBadge status={status} rescheduled={overridden} />
      <button className="home-edit" onClick={() => dayOverrideSheet(todayISO())}>{t('Edit schedule')}</button>
    </div>

    <div className={'home-hero-body' + stackClasses(fit)}>
      <div className="home-hero-text">
        <h2 className={'home-hero-title d' + (fit.step === 'poster' ? '' : ' ' + fit.step)}>{name}</h2>
        <div className="home-hero-meta">{meta}</div>
        {muscles && <div className="home-hero-note">{muscles}</div>}
        {doneToday && !S.active && <div className="home-hero-note">{daySummary(S, workouts)}</div>}
        {lastSame && <div className="home-hero-note dim">{t('Last time')} {fmtDate(lastSame.date)} · {fmtVol(tonnage(S, lastSame), S.unit)}</div>}
      </div>
      {load
        ? <div className="home-hero-map"><BodyMap load={load} body={S.body} /></div>
        : S.workouts.length > 0 && <div className="home-hero-recovery"><RecoveryMap S={S} /></div>}
    </div>

    <HeroAction status={status} routineId={routine?.id} />
  </section>
}

interface TodayExercisesProps { routine: Routine, unit: Unit, catalogue: Catalogue }

function TodayExercises({ routine, unit, catalogue }: TodayExercisesProps) {
  const nav = useNavigate()
  return <section>
    <h2 className="sec">{t("Today's exercises")}</h2>
    <div className="list">
      {routine.ex.slice(0, 4).map((e, i) => {
        const ex = catalogue.getOrUnknown(e.id ?? '')
        return <div key={i} className="item" role="button" tabIndex={0} aria-label={ex.name}
          onClick={() => exerciseDetailSheet(ex)}
          onKeyDown={ev => { if (ev.key === 'Enter' || ev.key === ' ') { ev.preventDefault(); exerciseDetailSheet(ex) } }}>
          <Thumb ex={ex} />
          <div className="grow"><div className="tt capitalize">{ex.name}</div><div className="ss">{exLine(e, unit, catalogue)}</div></div>
        </div>
      })}
    </div>
    {routine.ex.length > 4 && <Button variant="ghost" size="sm" trailingIcon="chevronRight" className="home-more" onClick={() => { void nav('/plan/r/' + routine.id) }}>
      {t('{0} more', routine.ex.length - 4)}
    </Button>}
  </section>
}

interface WeekDayProps { reading: RangeReading['days'][number], isToday: boolean }

function WeekDay({ reading, isToday }: WeekDayProps) {
  const d = parseDay(reading.iso)
  const done = reading.status === 'trained'
  const dotCls = DAY_CLASS[reading.status]
  const dot = dotCls ? ' ' + dotCls : ''
  return (
    <button className={'wday' + (isToday ? ' today' : '') + (done ? ' trained' : '')} aria-current={isToday ? 'date' : undefined} onClick={() => dayOverrideSheet(reading.iso)} aria-label={d.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}>
      <div className="lbl">{t(DAYS[d.getDay()])}</div>
      <div className="num">{d.getDate()}</div>
      <div className={'dot' + dot} />
    </button>
  )
}

interface WeekCardProps {
  days: RangeReading['days']
  label: string
  todayIso: string
  offset: number
  onOffset: Dispatch<SetStateAction<number>>
}

function WeekCard({ days, label, todayIso, offset, onOffset }: WeekCardProps) {
  return <section className="card week-card">
    <div className="week-nav">
      <button className="iconbtn bare" onClick={() => onOffset(w => w - 1)} aria-label={t('Previous week')}><Icon name="chevronLeft" /></button>
      <div className="row week-title">
        <div className="week-lbl">{label}</div>
        {offset !== 0 && <button className="week-reset-btn" onClick={() => onOffset(0)}>{t('Today')}</button>}
      </div>
      <button className="iconbtn bare" onClick={() => onOffset(w => w + 1)} aria-label={t('Next week')}><Icon name="chevronRight" /></button>
    </div>
    <div className="week">{days.map(reading => <WeekDay key={reading.iso} reading={reading} isToday={reading.iso === todayIso} />)}</div>
  </section>
}

interface WeekProgressProps { shown: RangeReading, thisWeek: boolean, streak: WeekReading['streak'], total: number }

function WeekProgress({ shown: { planned, trained }, thisWeek, streak, total }: WeekProgressProps) {
  const blocks = weekBlocks(planned, trained)
  return <button type="button" className="card tappable week-progress" onClick={() => calendarSheet()} aria-label={t('Weekly progress and calendar')}>
    <div className="row between">
      <div className="grow">
        <div className="wp-t">{weekProgressText(planned, trained, thisWeek)}</div>
        {streak.current > 0 && <div className="muted small wp-streak">
          {t('{0}-week streak', fmtNum(streak.current))}
        </div>}
        <div className="muted small">
          {t(total === 1 ? '{0} workout total' : '{0} workouts total', fmtNum(total))} · {t('View calendar')}
        </div>
      </div>
      <Icon name="chevronRight" className="chev" />
    </div>
    {blocks.length > 0 && <div className="wp-blocks" aria-hidden="true">
      {blocks.map(({ nth, filled }) => <i key={nth} className={filled ? 'on' : ''} />)}
    </div>}
  </button>
}

interface BodyWeightCardProps { S: Profile }

function BodyWeightCard({ S }: BodyWeightCardProps) {
  const latestEntry = latestWeighIn(S)
  const prevEntry = prevWeighIn(S)
  const delta = latestEntry && prevEntry ? latestEntry.weight - prevEntry.weight : null
  const points = weighIns(S).slice(-30).map(b => ({ t: workoutTimestamp(b), y: b.weight, date: b.date }))

  return <section className="card bw-card">
    <div className="card-head">
      <h2>{t('Body weight')}</h2>
      <div className="row bw-tools">
        <Button size="sm" icon="target" aria-label={S.targetW ? t('Goal weight: {0} {1}', fmtNum(S.targetW), S.unit) : t('Set goal weight')} onClick={goalSheet}>
          {S.targetW ? fmtNum(S.targetW) : t('Goal')}
        </Button>
        <Button size="sm" icon="plus" onClick={() => weighInSheet()}>{t('Log')}</Button>
      </div>
    </div>
    {latestEntry ? <>
      <div className="bw-read-row">
        <div className="fig bw-fig">{fmtNum(latestEntry.weight)}<span className="u"> {S.unit}</span></div>
        {!!delta && (
          <span className="delta-pill" style={{ color: goalDeltaColor(deltaTowardGoal(S.targetW, latestEntry.weight, delta), delta) }}>
            {fmtSigned(delta)}{NBSP}{S.unit}
          </span>
        )}
        <span className="dim small bw-when">{fmtDate(latestEntry.date, true)}</span>
      </div>
      {S.targetW && (
        <div className="goal-row">
          {t('Goal')} {fmtVol(S.targetW, S.unit)} · {goalProgressText(S.targetW, latestEntry.weight, S.unit)}
        </div>
      )}
      <div className="chart bw-chart"><LineChart points={points} h={120} unit={S.unit} goal={S.targetW} /></div>
    </> : <div className="muted small">{t('No entries yet — log your weight to start the curve. Sky also asks once a day, before your first workout.')}</div>}
  </section>
}

export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const [weekOffset, setWeekOffset] = useState(0)

  const todayIso = useToday()
  const today = parseDay(todayIso)
  const week = weekReading(S, today.getTime())
  const span = weekSpan(today, weekOffset)
  const shown = weekOffset === 0 ? week : rangeReading(S, span.from, span.to)

  const displayName = (S.displayName || '').trim()
  const firstRun = !S.routines.length && !S.active && !S.workouts.length
  const catalogue = catalogueOfProfile(S)
  const plannedRoutine = !S.active && week.today.status !== 'trained' ? week.today.routine : null

  return <div className="page home">
    <div className="hdr home-hdr">
      <div>
        <div className="home-date">{today.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}</div>
        <h1>{displayName ? t('Hi {0}', displayName) : t('Hi there')}</h1>
      </div>
      <button className="iconbtn" onClick={() => nav('/settings')} aria-label={t('Settings')}><Icon name="gear" /></button>
    </div>

    <div className="home-grid">
      <div className="home-main">
        {firstRun && <StarterCard onBuild={() => { void nav('/plan') }} />}
        {!firstRun && <HeroCard S={S} today={week.today} catalogue={catalogue} />}
        {plannedRoutine && plannedRoutine.ex.length > 0 && <TodayExercises routine={plannedRoutine} unit={S.unit} catalogue={catalogue} />}
      </div>

      <div className="home-side">
        <WeekCard days={shown.days} label={weekLabel(span, weekOffset)} todayIso={todayIso} offset={weekOffset} onOffset={setWeekOffset} />
        <WeekProgress shown={shown} thisWeek={weekOffset === 0} streak={week.streak} total={S.workouts.length} />
        <BodyWeightCard S={S} />
      </div>
    </div>
  </div>
}
