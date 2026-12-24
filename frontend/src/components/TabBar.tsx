import { useLocation, useNavigate } from 'react-router-dom'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'
import type { IconName } from './Icon.tsx'
import Mark from './Mark.tsx'

interface TabProps { icon: IconName, to: string, label: string, routes: string[] }

export default function TabBar() {
  const nav = useNavigate()
  const loc = useLocation()
  const cur = loc.pathname.split('/')[1] || 'home'
  const tab = ({ icon, to, label, routes }: TabProps) => {
    const on = routes.includes(cur)
    return <button type="button" className={on ? 'on' : ''} aria-current={on ? 'page' : undefined} onClick={() => { void nav(to) }}>
      <Icon name={icon} /><span>{label}</span>
    </button>
  }
  return (
    <nav id="tabbar" aria-label={t('Main')}>
      <div className="tb-brand" aria-hidden="true"><Mark size={15} /><b>Sky</b></div>
      {tab({ icon: 'bolt', to: '/home', label: t('Today'), routes: ['home', 'workout'] })}
      {tab({ icon: 'calendar', to: '/plan', label: t('Plan'), routes: ['plan', 'history', 'settings'] })}
      {tab({ icon: 'trend', to: '/stats', label: t('Progress'), routes: ['stats'] })}
      {tab({ icon: 'barbell', to: '/library', label: t('Exercises'), routes: ['library'] })}
    </nav>
  )
}
