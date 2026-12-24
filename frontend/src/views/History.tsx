import { useMemo, useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { DAYN, MONTHS_LONG, monthKey, parseDay } from '../lib/dates.ts'
import { fmtNum, setCount } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { workoutSummary } from '../lib/workout-summary.ts'
import { calendarSheet, recapSheet, workoutDetailSheet } from '../sheets/history.tsx'
import { Heading, PlanTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import { Button } from '../components/ui.tsx'
import { useToday } from '../components/use-today.ts'
import type { Workout } from '../lib/types.ts'

const PAGE = 60

function monthName(key: string, thisYear: string): string {
  const [year, month] = key.split('-')
  const name = t(MONTHS_LONG[Number(month) - 1])
  return year === thisYear ? name : t('{0} {1}', name, year)
}

interface WorkoutLinesProps { workouts: Workout[] }

function WorkoutLines({ workouts }: WorkoutLinesProps) {
  const S = useStore(s => s.S)
  return <div className="lines">
    {workouts.map(w => {
      const date = parseDay(w.date)
      const sum = workoutSummary(S, w)
      return <button key={w.id} type="button" className="line" onClick={() => workoutDetailSheet(w)}>
        <span className="day">{t(DAYN[date.getDay()]).slice(0, 3)} {date.getDate()}</span>
        <span className="nm">{w.name}</span>
        <span className="sm">{sum.durationMs ? t('{0} min', Math.round(sum.durationMs / 60000)) : setCount(sum.workSets)}</span>
      </button>
    })}
  </div>
}

export default function History() {
  const S = useStore(s => s.S)
  const today = useToday()
  const [shown, setShown] = useState(PAGE)
  const months = useMemo(() => {
    const map = new Map<string, Workout[]>()
    for (const w of [...S.workouts].reverse().slice(0, shown)) {
      const key = monthKey(w.date)
      map.set(key, [...map.get(key) ?? [], w])
    }
    return [...map]
  }, [S.workouts, shown])
  const year = today.slice(0, 4)
  const top = months.at(0)
  const older = months.slice(1)
  const count = (n: number) => t(n === 1 ? '{0} workout' : '{0} workouts', fmtNum(n))
  const total = (key: string) => S.workouts.filter(w => monthKey(w.date) === key).length
  return <div className="pg">
    <Photo name="curl" crop="history" />
    <PlanTabs on="history" />
    <div className="hist-month"><Heading>{top ? monthName(top[0], year) : t('History')}</Heading></div>
    {top ? <>
      <div className="pair page-line">
        <button type="button" className="linekey" onClick={() => recapSheet(top[0] + '-01')}>
          <span><span className="neon semi">{count(total(top[0]))}</span>{top[0] === monthKey(today) && <> {t('so far')}</>}</span>
        </button>
        <button type="button" className="linekey grey" onClick={() => calendarSheet(top[0] + '-01')}>{t('Calendar')}</button>
      </div>
      <WorkoutLines workouts={top[1]} />
      {older.map(([key, workouts]) => <section key={key}>
        <h2 className="subhead"><button type="button" className="linekey" aria-label={t('{0}, {1}', monthName(key, year), count(total(key)))} onClick={() => recapSheet(key + '-01')}>{monthName(key, year)}</button></h2>
        <WorkoutLines workouts={workouts} />
      </section>)}
      {S.workouts.length > shown && <Button className="tall list-head" onClick={() => setShown(n => n + PAGE)}>{t('Show more')}</Button>}
    </> : <p className="page-line">{t('Finish a workout and it shows up here.')}</p>}
  </div>
}
