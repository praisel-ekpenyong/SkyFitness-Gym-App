import { useMemo } from 'react'
import { useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { t } from '../lib/i18n.ts'
import { fmtNum } from '../lib/format.ts'
import { WorkoutRow, workoutDetailSheet, workoutRowData } from '../sheets/history.tsx'
import Icon from '../components/Icon.tsx'

export default function History() {
  const nav = useNavigate()
  const S = useStore(s => s.S)
  const reversed = useMemo(() => [...S.workouts].reverse(), [S.workouts])
  return <div className="narrow">
    <div className="hdr hdr-back">
      <button className="iconbtn" onClick={() => nav('/stats')} aria-label={t('Stats')}><Icon name="chevronLeft" /></button>
      <div className="grow"><h1>{t('History')}</h1><div className="sub">{t(reversed.length === 1 ? '{0} workout' : '{0} workouts', fmtNum(reversed.length))}</div></div>
    </div>
    {reversed.length ? <div className="list">{reversed.map(w => <WorkoutRow key={w.id} data={workoutRowData(S, w)} onClick={() => workoutDetailSheet(w)} />)}</div>
      : <div className="empty"><div className="ico"><Icon name="history" /></div>{t('No workouts yet.')}</div>}
  </div>
}
