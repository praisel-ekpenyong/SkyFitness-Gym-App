import { useRef } from 'react'
import { t } from '../lib/i18n.ts'
import { loadStarterPlan, loadHypertrophyPlan } from '../sheets/plan-tools.tsx'
import { installFirst } from '../sheets/install.tsx'
import { chooseBackup, restoreBackup } from '../sheets/restore-backup.tsx'
import { Heading } from './PageTabs.tsx'
import { Button } from './ui.tsx'

interface StarterCardProps { onBuild: () => void, intro?: boolean }

export default function StarterCard({ onBuild, intro = false }: StarterCardProps) {
  const file = useRef<HTMLInputElement>(null)
  return <section className="today-foot welcome">
    <Heading as="h2" size="week" lines={2}>{t('First plan')}</Heading>
    <p>{intro ? t('Sky logs your workouts on this device, with no account. Start with push, pull and legs.') : t('Three days a week: push, pull and legs. You can change every part of it.')}</p>
    <Button className="go" onClick={() => installFirst(loadStarterPlan)}>{t('Load starter plan')}</Button>
    <div className="pair">
      <button type="button" className="textkey" onClick={() => installFirst(loadHypertrophyPlan)}>{t('Load 5-day plan')}</button>
      <button type="button" className="textkey" onClick={() => installFirst(onBuild)}>{t('Build my own plan')}</button>
    </div>
    <button type="button" className="textkey" onClick={() => installFirst(() => chooseBackup(file.current))}>{t('Restore a backup')}</button>
    <input ref={file} type="file" accept=".json,application/json" hidden onChange={ev => { restoreBackup(ev.target.files?.[0]); ev.target.value = '' }} />
  </section>
}
