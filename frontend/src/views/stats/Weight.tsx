import { useMemo, useState } from 'react'
import type { Dispatch, SetStateAction } from 'react'
import { useStore } from '../../store/useStore.ts'
import { deltaTowardGoal, weighInsNewestFirst } from '../../lib/bodyweight.ts'
import { byMonth, DAYN, MONTHS, monthName, parseDay, sinceMonth } from '../../lib/dates.ts'
import { fmtNum, fmtSigned, fmtVol } from '../../lib/format.ts'
import { t } from '../../lib/i18n.ts'
import { round1 } from '../../lib/units.ts'
import { changeWeighInSheet, goalSheet, weighInSheet } from '../../sheets/bodyweight.tsx'
import { choiceSheet } from '../../sheets/choice.tsx'
import { BigReading } from '../../components/BigReading.tsx'
import { goalDeltaColor } from '../../components/goal-delta-color.ts'
import Icon from '../../components/Icon.tsx'
import LineChart from '../../components/LineChart.tsx'
import Photo from '../../components/Photo.tsx'
import { Button } from '../../components/ui.tsx'
import { useToday } from '../../components/use-today.ts'
import type { selectStatsOverview } from '../../lib/stats-selectors.ts'
import type { Unit } from '../../lib/types.ts'

const RANGES = [{ value: 30, label: '1 month' }, { value: 90, label: '3 months' }, { value: 365, label: '1 year' }, { value: 0, label: 'All time' }]

const PAGE = 60

interface WeightProps {
  unit: Unit
  trend: ReturnType<typeof selectStatsOverview>['bodyweight']
  range: number
  setRange: Dispatch<SetStateAction<number>>
}

function WeightChange({ trend, unit, range }: Pick<WeightProps, 'trend' | 'unit' | 'range'>) {
  const { points, goal, latest } = trend
  if (!latest) return <span>{t('No weigh-ins yet')}</span>
  if (points.length < 2) return <span>{t(RANGES.find(r => r.value === range)?.label ?? 'All time')}</span>
  const last = points[points.length - 1]
  const delta = round1(last.y - points[0].y)
  return <span><span className="semi" style={{ color: goalDeltaColor(deltaTowardGoal(goal, last.y, delta), delta) }}>{fmtSigned(delta)} {unit}</span> {sinceMonth(points[0].date)}</span>
}

function WeighInMonths() {
  const S = useStore(s => s.S)
  const year = useToday().slice(0, 4)
  const [shown, setShown] = useState(PAGE)
  const log = useMemo(() => weighInsNewestFirst(S), [S])
  return <>
    {byMonth(log.slice(0, shown)).map(([key, days]) => <section key={key}>
      <h2 className="subhead">{monthName(key, year)}</h2>
      <div className="lines">
        {days.map(b => {
          const day = parseDay(b.date)
          return <button key={b.date} type="button" className="line" onClick={() => changeWeighInSheet(b.date)}>
            <span className="nm">{t(DAYN[day.getDay()]).slice(0, 3)} {day.getDate()}</span>
            <span className="amt">{fmtNum(b.weight)} <span className="u">{S.unit}</span></span>
          </button>
        })}
      </div>
    </section>)}
    {log.length > shown && <Button className="tall list-head" onClick={() => setShown(n => n + PAGE)}>{t('Show more')}</Button>}
  </>
}

export default function Weight({ unit, trend, range, setRange }: WeightProps) {
  const { points, latest, goal } = trend
  const day = latest ? parseDay(latest.date) : null
  const pickRange = () => choiceSheet(t('Show'), RANGES.map(r => ({ ...r, label: t(r.label) })), range, setRange)
  return <>
    <Photo name="back" crop="weight" />
    <BigReading value={latest?.weight ?? null} unit={unit}>
      <h1 className={day ? 'lift-name lift-day' : 'lift-name'}>{day ? <>{t(DAYN[day.getDay()])}<br />{day.getDate()} {t(MONTHS[day.getMonth()])}</> : t('Body weight')}</h1>
    </BigReading>
    <div className="pair lift-line">
      <button type="button" className="linekey" aria-haspopup="dialog" onClick={pickRange}>
        <WeightChange trend={trend} unit={unit} range={range} /><Icon name="chevronDown" />
      </button>
      <button type="button" className="linekey grey" onClick={goalSheet}>{goal ? t('Goal {0}', fmtVol(goal, unit)) : t('Set a goal')}</button>
    </div>
    {latest && !points.length ? <div className="chart-nodata">{t('No weigh-ins in this period')}</div> : <LineChart points={points} h={168} unit={unit} goal={goal} />}
    <Button className="go chart-go" onClick={() => weighInSheet()}>{t('Log weight')}</Button>
    <WeighInMonths />
  </>
}
