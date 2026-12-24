import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { weekReading } from '../lib/schedule.ts'
import { DAY_CLASS } from '../components/day-status.ts'
import { parseDay, DAYN } from '../lib/dates.ts'
import { t, dateLocale } from '../lib/i18n.ts'
import { todayReading } from '../lib/home.ts'
import { dayOverrideSheet } from '../sheets/schedule.tsx'
import { workoutDetailSheet } from '../sheets/history.tsx'
import { startFlow } from '../sheets/session.tsx'
import Icon from '../components/Icon.tsx'
import Photo from '../components/Photo.tsx'
import { Heading } from '../components/PageTabs.tsx'
import { useToday } from '../components/use-today.ts'
import { Button } from '../components/ui.tsx'
import StarterCard from '../components/StarterCard.tsx'
import type { HeroStatus } from '../lib/home.ts'

type WeekReading = ReturnType<typeof weekReading>

interface WeekStripProps { days: WeekReading['days'], today: string }

function WeekStrip({ days, today }: WeekStripProps) {
  return <div className="week" role="group" aria-label={t('This week')}>
    {days.map(day => {
      const date = parseDay(day.iso)
      const isToday = day.iso === today
      return <button key={day.iso} type="button" className={['wday', DAY_CLASS[day.status], isToday ? 'today' : ''].filter(Boolean).join(' ')}
        aria-current={isToday ? 'date' : undefined}
        aria-label={date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' })}
        onClick={() => dayOverrideSheet(day.iso)}>
        <span>{t(DAYN[date.getDay()]).charAt(0)}</span><i />
      </button>
    })}
  </div>
}

interface TodayActionProps { status: HeroStatus, routineId: string | undefined }

function TodayAction({ status, routineId }: TodayActionProps) {
  const nav = useNavigate()
  const choose = () => { void nav('/workout') }
  if (status === 'active') return <Button className="go" onClick={choose}>{t('Resume workout')}</Button>
  if (status === 'scheduled') return <Button className="go" onClick={() => startFlow(routineId)}>{t('Start workout')}</Button>
  return <Button variant="primary" className="tall" onClick={choose}>{status === 'done' ? t('Train again') : t('Train anyway')}</Button>
}

export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const todayIso = useToday()
  const week = weekReading(S, parseDay(todayIso).getTime())
  const firstRun = !S.routines.length && !S.active && !S.workouts.length
  const { routine, workouts } = week.today
  const { status, name, line } = todayReading(S, week.today)

  const openLine = () => {
    const last = workouts.at(-1)
    if (status === 'active') { void nav('/workout'); return }
    if (status === 'done' && last) { workoutDetailSheet(last); return }
    void nav(status === 'scheduled' && routine ? '/plan/r/' + routine.id : '/plan')
  }

  return <div className={'pg today-pg today-' + (firstRun ? 'first' : status)}>
    <Photo name={status === 'rest' && !firstRun ? 'rack' : 'push'} crop={status === 'rest' && !firstRun ? 'rest' : 'today'} />
    <WeekStrip days={week.days} today={todayIso} />
    {firstRun ? <><h1 className="sr-only">{t('Today')}</h1><StarterCard onBuild={() => { void nav('/plan/routines') }} /></> : <div className="today-foot">
      <Heading size="hero" lines={name.length > 14 ? 3 : 2}>{name}</Heading>
      <button type="button" className="today-line" onClick={openLine}>{line}<Icon name="chevronRight" /></button>
      <TodayAction status={status} routineId={routine?.id} />
    </div>}
  </div>
}
