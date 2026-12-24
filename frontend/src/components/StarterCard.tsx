import { t } from '../lib/i18n.ts'
import { loadStarterPlan, loadHypertrophyPlan } from '../sheets/plan-tools.tsx'
import Photo from './Photo.tsx'
import { Button } from './ui.tsx'

interface StarterCardProps { onBuild: () => void }

export default function StarterCard({ onBuild }: StarterCardProps) {
  return <section className="home-hero on-photo welcome">
    <Photo name="bar" />
    <div className="welcome-t d">{t('Start with a plan')}</div>
    <div className="welcome-b">{t('Build your own week, or load a plan you can edit later: three-day Push / Pull / Legs, or five-day hypertrophy.')}</div>
    <Button variant="primary" className="go" icon="calendar" onClick={loadStarterPlan}>{t('Load starter plan')}</Button>
    <div className="gap8" /><Button icon="calendar" onClick={loadHypertrophyPlan}>{t('Load 5-day hypertrophy plan')}</Button>
    <div className="gap8" /><Button onClick={onBuild}>{t('Build my own plan')}</Button>
  </section>
}
