import type { CSSProperties, ReactNode } from 'react'
import { useNavigate } from 'react-router-dom'
import { lineEm } from '../lib/name-fit.ts'
import { t } from '../lib/i18n.ts'
import Icon from './Icon.tsx'

export interface PageTab { label: string, on: boolean, onPick: () => void }
interface PageTabsProps { label: string, tabs: PageTab[], children?: ReactNode }

export function PageTabs({ label, tabs, children }: PageTabsProps) {
  return <nav className="ptabs" aria-label={label}>
    {tabs.map(tab => <button key={tab.label} type="button" className={tab.on ? 'on' : ''} aria-current={tab.on ? 'page' : undefined} onClick={tab.onPick}>{tab.label}</button>)}
    {children}
  </nav>
}

export type PlanTab = 'week' | 'routines' | 'history'

export function PlanTabs({ on }: { on: PlanTab }) {
  const nav = useNavigate()
  const tab = (key: PlanTab, label: string, to: string) => ({ label, on: on === key, onPick: () => { void nav(to) } })
  return <PageTabs label={t('Plan')} tabs={[
    tab('week', t('Week'), '/plan'), tab('routines', t('Routines'), '/plan/routines'), tab('history', t('History'), '/history'),
  ]}>
    <button type="button" className="ptabs-key" onClick={() => { void nav('/settings') }} aria-label={t('Settings')}><Icon name="gear" /></button>
  </PageTabs>
}

interface HeadingProps { children: string, lines?: number, size?: 'hero' | 'week' | 'page' | 'name' | 'open', as?: 'h1' | 'h2' }

export function Heading({ children, lines = 1, size = 'page', as: Tag = 'h1' }: HeadingProps) {
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(children, lines) }
  return <Tag className={'big big-' + size} style={fit}>{children}</Tag>
}
