import { Fragment } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { exCount, fmtNum } from '../lib/format.ts'
import { DAYN, parseDay } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { weekReading } from '../lib/schedule.ts'
import { weekPlan } from '../lib/week-plan.ts'
import { dayOverrideSheet, weekSheet } from '../sheets/schedule.tsx'
import { workoutDetailSheet } from '../sheets/history.tsx'
import Icon from '../components/Icon.tsx'
import { Heading, PlanTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import StarterCard from '../components/StarterCard.tsx'
import { useToday } from '../components/use-today.ts'

type Week = ReturnType<typeof weekPlan>

interface DayLineProps { line: Week['lines'][number], today: boolean, missed: boolean }

function DayLine({ line: { day, workout, insteadOf }, today, missed }: DayLineProps) {
  const weekday = parseDay(day.iso).getDay()
  const name = workout ? workout.name || t('Workout') : day.routine?.name
  return <button type="button" className="line" aria-current={today ? 'date' : undefined}
    onClick={() => (workout ? workoutDetailSheet(workout) : dayOverrideSheet(day.iso))}>
    <span className="day" aria-label={t(DAYN[weekday])}>{t(DAYN[weekday]).slice(0, 3)}</span>
    <span className="nm">{name}{insteadOf && <span className="sub">{t('instead of {0}', insteadOf)}</span>}</span>
    {workout ? <span className="tick"><Icon name="check" aria-label={t('Done')} aria-hidden={false} /></span>
      : today ? <span className="neon semi">{t('Today')}</span>
        : missed ? <span className="sm red">{t('Missed')}</span>
          : <span className="sm">{day.routine && exCount(day.routine.ex.length)}</span>}
  </button>
}

interface WeekCountProps { week: Week }

function WeekCount({ week: { done, target, extra } }: WeekCountProps) {
  if (!target && !extra) return t('Nothing planned yet')
  if (!target) return <><span className="neon semi">{fmtNum(extra)}</span> {t(extra === 1 ? 'workout done' : 'workouts done')}</>
  return <><span className="neon semi">{t('{0} of {1}', fmtNum(done), fmtNum(target))}</span> {t(target === 1 ? 'workout done' : 'workouts done')}{extra > 0 && t(', plus {0} extra', fmtNum(extra))}</>
}

interface RestDaysProps { days: string[], today: string }

function RestDays({ days, today }: RestDaysProps) {
  if (!days.length) return t('No rest days')
  return days.map((iso, i) => <Fragment key={iso}>
    {i > 0 && ', '}
    {iso === today ? <span className="neon semi">{t('Today')}</span> : t(DAYN[parseDay(iso).getDay()]).slice(0, 3)}
  </Fragment>)
}

export default function Plan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = useToday()
  const week = weekPlan(S, weekReading(S, parseDay(today).getTime()).days, today)
  const starter = !S.routines.length && <StarterCard onBuild={() => { void nav('/plan/routines') }} />

  if (starter && !week.lines.length) return <div className="pg today-pg">
    <Photo name="bench" crop="week" />
    <PlanTabs on="week" />
    <h1 className="sr-only">{t('Plan')}</h1>
    {starter}
  </div>

  return <div className="pg">
    <Photo name="bench" crop="week" />
    <PlanTabs on="week" />
    <div className="week-head"><Heading size="week" lines={2}>{t('This week')}</Heading></div>
    <p className="page-line"><WeekCount week={week} /></p>
    <div className="lines">
      {week.lines.map(line => <DayLine key={line.workout?.id ?? line.day.iso} line={line} today={line.day.iso === today} missed={week.missed.has(line.day.iso)} />)}
      {!starter && <button type="button" className="line off fold" onClick={weekSheet}>
        <span className="day">{t('Rest')}</span>
        <span className="nm"><RestDays days={week.rest} today={today} /></span>
        <span className="sm">{t('Edit week schedule')}</span>
      </button>}
    </div>
    {starter}
  </div>
}
