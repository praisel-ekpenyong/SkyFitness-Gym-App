import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { selectStatsOverview } from '../lib/stats-selectors.ts'
import { t } from '../lib/i18n.ts'
import { PageTabs } from '../components/PageTabs.tsx'
import Lifts from './stats/Lifts.tsx'
import MusclesPage from './stats/Muscles.tsx'
import Weight from './stats/Weight.tsx'

const TABS = { lifts: 'Lifts', weight: 'Body weight', muscles: 'Muscles' }
type Tab = keyof typeof TABS
const isTab = (key: string | null): key is Tab => !!key && key in TABS

function useNow() {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 60000)
    return () => clearInterval(iv)
  }, [])
  return now
}

export default function Stats() {
  const S = useStore(s => s.S)
  const [params, setParams] = useSearchParams()
  const [range, setRange] = useState(90)
  const [muscleWin, setMuscleWin] = useState(30)
  const [hard, setHard] = useState(false)
  const [effortWin, setEffortWin] = useState(90)
  const now = useNow()
  const asked = params.get('tab')
  const tab = isTab(asked) ? asked : 'lifts'
  useEffect(() => { window.scrollTo(0, 0) }, [tab])
  const overview = useMemo(() => selectStatsOverview(S, {
    now, bodyweightDays: range, muscleDays: muscleWin, effortDays: effortWin, hardOnly: hard,
  }), [S, now, range, muscleWin, effortWin, hard])

  const tabs = Object.entries(TABS).map(([key, label]) => ({ label: t(label), on: key === tab, onPick: () => setParams(key === 'lifts' ? {} : { tab: key }) }))
  return <div className="pg stats">
    <PageTabs label={t('Progress')} tabs={tabs} />
    {tab === 'lifts' ? <Lifts S={S} overview={overview} now={now} effortWin={effortWin} setEffortWin={setEffortWin} />
      : tab === 'weight' ? <Weight unit={S.unit} trend={overview.bodyweight} range={range} setRange={setRange} />
        : <MusclesPage S={S} overview={overview} win={muscleWin} setWin={setMuscleWin} hard={hard} setHard={setHard} />}
  </div>
}
