import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { exCount, fmtNum } from '../lib/format.ts'
import { DAYN, parseDay } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { weekReading } from '../lib/schedule.ts'
import { dayAssignSheet, weekSheet } from '../sheets/schedule.tsx'
import { workoutDetailSheet } from '../sheets/history.tsx'
import Icon from '../components/Icon.tsx'
import { Heading, PlanTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import StarterCard from '../components/StarterCard.tsx'
import { useToday } from '../components/use-today.ts'

type Day = ReturnType<typeof weekReading>['days'][number]

interface DayLineProps { day: Day, today: boolean }

function DayLine({ day, today }: DayLineProps) {
  const weekday = parseDay(day.iso).getDay()
  const workout = day.workouts.at(-1)
  const name = workout?.name || day.routine?.name || t('Rest')
  return <button type="button" className="line" aria-current={today ? 'date' : undefined}
    onClick={() => (workout ? workoutDetailSheet(workout) : dayAssignSheet(weekday))}>
    <span className="day" aria-label={t(DAYN[weekday])}>{t(DAYN[weekday]).slice(0, 3)}</span>
    <span className="nm">{name}</span>
    {workout ? <span className="tick"><Icon name="check" aria-label={t('Done')} aria-hidden={false} /></span>
      : today ? <span className="neon semi">{t('Today')}</span>
        : <span className="sm">{day.routine && exCount(day.routine.ex.length)}</span>}
  </button>
}

export default function Plan() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const today = useToday()
  const { days } = weekReading(S, parseDay(today).getTime())
  const shown = days.filter(day => day.routine || day.workouts.length)
  const free = days.filter(day => !day.routine && !day.workouts.length)
  const done = shown.filter(day => day.workouts.length).length

  if (!S.routines.length) return <div className="pg today-pg">
    <Photo name="bench" crop="week" />
    <PlanTabs on="week" />
    <h1 className="sr-only">{t('Plan')}</h1>
    <StarterCard onBuild={() => { void nav('/plan/routines') }} />
  </div>

  return <div className="pg">
    <Photo name="bench" crop="week" />
    <PlanTabs on="week" />
    <div className="week-head"><Heading size="week" lines={2}>{t('This week')}</Heading></div>
    <p className="page-line">{shown.length ? <><span className="neon semi">{t('{0} of {1}', fmtNum(done), fmtNum(shown.length))}</span> {t(shown.length === 1 ? 'workout done' : 'workouts done')}</> : t('Nothing planned yet')}</p>
    <div className="lines">
      {shown.map(day => <DayLine key={day.iso} day={day} today={day.iso === today} />)}
      <button type="button" className="line off" onClick={weekSheet}>
        <span className="day">{t('Rest')}</span>
        <span className="nm">{free.map(day => t(DAYN[parseDay(day.iso).getDay()]).slice(0, 3)).join(', ') || t('No rest days')}</span>
        <span className="sm">{t('Change')}</span>
      </button>
    </div>
  </div>
}
