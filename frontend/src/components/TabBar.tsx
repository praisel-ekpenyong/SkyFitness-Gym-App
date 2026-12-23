import { useLocation, useNavigate } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { routineReading } from '../lib/schedule.ts'
import { todayISO } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'
import type { IconName } from './Icon.tsx'
import Mark from './Mark.tsx'

interface TabBarProps { onStart: (routineId: string) => void }
interface TabProps { k: string, icon: IconName, to: string, label: string, className?: string }

export default function TabBar({ onStart }: TabBarProps) {
  const nav = useNavigate()
  const loc = useLocation()
  const S = useStore(s => s.S)
  const cur = loc.pathname.split('/')[1] || 'home'
  const via = (k: string) => (cur === 'history' && k === 'stats') || (cur === 'settings' && k === 'home')
  const on = (k: string) => cur === k || via(k)

  const startWorkout = () => {
    if (!S.active) {
      const r = routineReading(S, todayISO()).routine
      if (r && r.ex.length) { onStart(r.id); return }
    }
    nav('/workout')
  }
  const Tab = ({ k, icon, to, label, className = '' }: TabProps) => (
    <button type="button" className={(on(k) ? 'on ' : '') + (k === 'home' && via(k) ? 'via ' : '') + className} aria-current={on(k) ? 'page' : undefined} onClick={() => nav(to)}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  )

  return (
    <nav id="tabbar" aria-label={t('Main')}>
      <div className="tb-brand" aria-hidden="true"><Mark size={15} /><b>Sky</b></div>
      <Tab k="home" icon="house" to="/home" label={t('Home')} />
      <Tab k="plan" icon="calendar" to="/plan" label={t('Plan')} />
      <button type="button" className={(on('workout') ? 'on ' : '') + 'start' + (S.active ? ' rec' : '')} aria-current={on('workout') ? 'page' : undefined} onClick={startWorkout}>
        <Icon name={S.active ? 'play' : 'barbell'} /><span>{S.active ? t('Resume') : t('Start')}</span>
      </button>
      <Tab k="stats" icon="chart" to="/stats" label={t('Stats')} />
      <Tab k="library" icon="list" to="/library" label={t('Exercises')} />
      <Tab k="settings" icon="gear" to="/settings" label={t('Settings')} className="tb-desk" />
    </nav>
  )
}
