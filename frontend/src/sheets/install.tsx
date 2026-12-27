import type { ReactNode } from 'react'
import { hasData, useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { browserToInstallFrom, canPromptInstall, promptInstall } from '../platform/install.ts'
import type { PhoneBrowser } from '../platform/install.ts'
import { installAsked, keepInstallAsked } from '../platform/storage.ts'
import { t } from '../lib/i18n.ts'
import Icon from '../components/Icon.tsx'
import type { IconName } from '../components/Icon.tsx'
import { useTapGuard } from '../components/use-tap-guard.ts'
import { Button, SheetTop } from '../components/ui.tsx'
import { whenClosed } from './when-closed.ts'

const Step = ({ icon, sub, children }: { icon: IconName, sub?: string, children: ReactNode }) => (
  <li className={sub ? 'line tall-line' : 'line'}>
    <span className="lrow-i"><Icon name={icon} /></span>
    <span className="nm">{children}{sub && <span className="sub">{sub}</span>}</span>
  </li>
)

interface InstallFirstProps { from: PhoneBrowser, onStay: () => void, close: () => void }

function InstallFirst({ from, onStay, close }: InstallFirstProps) {
  const safari = from === 'safari'
  return <>
    <SheetTop title={t('Add Sky to your Home Screen')} close={close} />
    <div className="sheet-sub">{safari
      ? t('Do this before you start. Safari and the Home Screen keep separate logs, and what you log in Safari does not move over.')
      : t('Do this before you start. This browser and the Home Screen keep separate logs, and what you log here does not move over.')}</div>
    <ol className="lines">
      <Step icon="share" sub={t('No Share button? Tap the three dots first.')}>{t('Tap Share')}</Step>
      <Step icon="plusSquare">{t('Tap Add to Home Screen')}</Step>
      <Step icon="bolt">{t('Open Sky from its new icon')}</Step>
    </ol>
    <div className="gap16" />
    <Button variant="ghost" className="dim" onClick={() => { keepInstallAsked(); close(); onStay() }}>{safari ? t('Keep using Safari') : t('Keep using this browser')}</Button>
  </>
}

export function installFirst(start: () => void) {
  const from = browserToInstallFrom()
  if (!from || from === 'android' || installAsked() || hasData(useStore.getState().S)) { start(); return }
  useUI.getState().openSheet(close => <InstallFirst from={from} onStay={start} close={close} />)
}

function InstallAndroid({ close }: { close: () => void }) {
  const prompts = canPromptInstall()
  const guard = useTapGuard('ask', { fromStart: true })
  return <>
    <SheetTop title={t('Add Sky to your Home Screen')} close={close} />
    <div className="sheet-sub">{t('Sky opens full screen, like your other apps. Your log comes with it.')}</div>
    {prompts
      ? <><div className="gap16" /><Button className="go" aria-disabled={guard.paused} onClick={guard.tap(() => { close(); void promptInstall() })}>{t('Add to Home Screen')}</Button><div className="gap8" /></>
      : <><ol className="lines"><Step icon="dots">{t('Tap the browser menu')}</Step><Step icon="plusSquare">{t('Tap Add to Home screen')}</Step></ol><div className="gap16" /></>}
    <Button variant="ghost" className="dim" aria-disabled={guard.paused} onClick={guard.tap(close)}>{t('Not now')}</Button>
  </>
}

export function offerInstall(): boolean {
  if (browserToInstallFrom() !== 'android' || installAsked()) return false
  const sheet = useUI.getState().openSheet(close => <InstallAndroid close={close} />)
  whenClosed(sheet, keepInstallAsked)
  return true
}
