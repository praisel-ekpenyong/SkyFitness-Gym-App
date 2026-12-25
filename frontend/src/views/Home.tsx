import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { weekReading } from '../lib/schedule.ts'
import { DAY_CLASS } from '../components/day-status.ts'
import { parseDay, DAYN } from '../lib/dates.ts'
import { t, dateLocale } from '../lib/i18n.ts'
import { todayReading } from '../lib/home.ts'
import { routinePhoto } from '../lib/routine-photo.ts'
import { weekPlan, withoutMoved } from '../lib/week-plan.ts'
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
import type { PhotoName } from '../components/Photo.tsx'
import type { Profile, Routine } from '../lib/types.ts'

type WeekReading = ReturnType<typeof weekReading>

interface WeekStripProps { days: WeekReading['days'], today: string, missed: ReadonlySet<string> }

function dayWords(day: WeekReading['days'][number], missed: boolean): string {
  const workout = day.workouts.at(-1)
  if (workout) return t('{0} done', workout.name || t('Workout'))
  if (!day.routine) return t('Rest day')
  return t(missed ? '{0} missed' : '{0} planned', day.routine.name)
}

function WeekStrip({ days, today, missed }: WeekStripProps) {
  return <div className="week" role="group" aria-label={t('This week')}>
    {days.map(day => {
      const date = parseDay(day.iso)
      const isToday = day.iso === today
      const isMissed = missed.has(day.iso)
      const workout = day.workouts.at(-1)
      return <button key={day.iso} type="button" className={['wday', DAY_CLASS[day.status], isMissed ? 'missed' : '', isToday ? 'today' : ''].filter(Boolean).join(' ')}
        aria-current={isToday ? 'date' : undefined}
        aria-label={t('{0}: {1}', date.toLocaleDateString(dateLocale(), { weekday: 'long', day: 'numeric', month: 'long' }), dayWords(day, isMissed))}
        onClick={() => (workout ? workoutDetailSheet(workout) : dayOverrideSheet(day.iso))}>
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
  if (status === 'done') return <Button className="tall" onClick={choose}>{t('Train again')}</Button>
  return <Button variant="primary" className="tall" onClick={choose}>{t('Train anyway')}</Button>
}

function photoOf(S: Profile, status: HeroStatus, routine: Routine | null): PhotoName {
  if (status === 'rest') return 'rack'
  if (status === 'done') return 'proud'
  return routinePhoto(S, S.active ? S.active.entries.map(entry => ({ id: entry.id, sets: entry.sets.length })) : routine?.ex ?? [])
}

export default function Home() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const todayIso = useToday()
  const week = weekReading(S, parseDay(todayIso).getTime())
  const firstRun = !S.routines.length && !S.active && !S.workouts.length
  const days = withoutMoved(week.days, todayIso)
  const today = days.find(day => day.iso === todayIso) ?? week.today
  const { routine, workouts } = today
  const { status, name, line } = todayReading(S, today)
  const photo = firstRun ? 'push' : photoOf(S, status, routine)
  const cropClass = 'today today-' + photo

  const openLine = () => {
    const last = workouts.at(-1)
    if (status === 'active') { void nav('/workout'); return }
    if (status === 'done' && last) { workoutDetailSheet(last); return }
    if (status === 'scheduled' && routine) void nav('/plan/r/' + routine.id, { state: { from: '/home' } })
    else void nav('/plan')
  }

  return <div className={'pg today-pg today-' + (firstRun ? 'first' : status)}>
    <Photo name={photo} crop={firstRun ? 'today photo-first' : status === 'rest' ? 'rest' : cropClass} />
    <WeekStrip days={days} today={todayIso} missed={weekPlan(S, week.days, todayIso).missed} />
    {firstRun ? <><h1 className="sr-only">{t('Today')}</h1><StarterCard intro onBuild={() => { void nav('/plan/routines') }} /></> : <div className="today-foot">
      <Heading size="hero" lines={name.length > 14 ? 3 : 2}>{name}</Heading>
      <button type="button" className="today-line" onClick={openLine}>{status === 'done' && <span className="neon semi">{t('Done')}</span>}{line}<Icon name="chevronRight" /></button>
      <TodayAction status={status} routineId={routine?.id} />
    </div>}
  </div>
}
