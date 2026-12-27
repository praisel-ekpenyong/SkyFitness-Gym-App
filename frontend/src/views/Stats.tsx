import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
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
  const { weightDays, effortDays, muscleDays, hardOnly } = useUI(s => s.progress)
  const choose = useUI(s => s.chooseProgress)
  const now = useNow()
  const asked = params.get('tab')
  const tab = isTab(asked) ? asked : 'lifts'
  useEffect(() => { window.scrollTo(0, 0) }, [tab])
  const overview = useMemo(() => selectStatsOverview(S, {
    now, bodyweightDays: weightDays, muscleDays, effortDays, hardOnly,
  }), [S, now, weightDays, muscleDays, effortDays, hardOnly])

  const tabs = Object.entries(TABS).map(([key, label]) => ({ label: t(label), on: key === tab, onPick: () => setParams(key === 'lifts' ? {} : { tab: key }) }))
  return <div className="pg stats">
    <PageTabs label={t('Progress')} tabs={tabs} />
    {tab === 'lifts' ? <Lifts S={S} overview={overview} now={now} effortWin={effortDays} setEffortWin={days => choose({ effortDays: days })} />
      : tab === 'weight' ? <Weight unit={S.unit} trend={overview.bodyweight} range={weightDays} setRange={days => choose({ weightDays: days })} />
        : <MusclesPage S={S} overview={overview} win={muscleDays} hard={hardOnly} />}
  </div>
}
