import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { sanitizeDisplayName } from '../lib/profile/display-name.ts'
import { cleanBirthYear } from '../lib/birth-year.ts'
import { Button } from '../components/ui.tsx'
import { t } from '../lib/i18n.ts'
import { reportRefusal } from '../components/refusal.ts'
import type { FieldChange } from '../lib/profile-commands.ts'
import type { Profile } from '../lib/types.ts'

interface ProfileSheetProps { close: () => void }

function DisplayNameSheet({ close }: ProfileSheetProps) {
  const st = useStore(s => s.S)
  const [v, setV] = useState(st.displayName || '')
  const clean = sanitizeDisplayName(v)
  const canSave = clean !== null
  const canClear = !!st.displayName
  const save = () => {
    if (!clean) { useUI.getState().toast(t('Enter a name')); return }
    const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', field: 'displayName', value: clean }))
    if (!ok) return
    close()
    useUI.getState().toast(t('Name saved'))
  }
  const clear = () => {
    const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', field: 'displayName', value: null }))
    if (!ok) return
    close()
    useUI.getState().toast(t('Name cleared'))
  }
  return (
    <>
      <h3>{t('Your name')}</h3>
      <div className="sheet-sub">{t('Shown as “Hi, {0}” on Home. Only on this device.', clean || 'there')}</div>
      <input
        className="input"
        placeholder={t('Enter your name')}
        aria-label={t('Your name')}
        value={v}
        maxLength={24}
        autoFocus
        onChange={e => setV(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') save() }}
      />
      <div className="small dim char-count">{v.trim().length}/24</div>
      <div className="gap16" />
      <Button variant="primary" onClick={save} disabled={!canSave}>{t('Save')}</Button>
      {canClear && <><div className="gap8" /><Button variant="ghost" onClick={clear}>{t('Clear')}</Button></>}
    </>
  )
}
export const displayNameSheet = () => useUI.getState().openSheet(close => <DisplayNameSheet close={close} />)

function setProfileField(close: () => void, change: FieldChange, message: string) {
  const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', ...change }))
  if (!ok) return
  close()
  useUI.getState().toast(message)
}

interface ClearFieldButtonProps { show: string | number | null, label: string, onClick: () => void }

function ClearFieldButton({ show, label, onClick }: ClearFieldButtonProps) {
  return !!show && <><div className="gap8" /><Button variant="ghost" onClick={onClick}>{label}</Button></>
}

function SexSheet({ close }: ProfileSheetProps) {
  const st = useStore(s => s.S)
  const choose = (value: Profile['sex']) => setProfileField(close, { field: 'sex', value }, value ? t('Sex saved') : t('Sex cleared'))
  return (
    <>
      <h3>{t('Sex')}</h3>
      <div className="sheet-sub">{t('Only used to pick the strength standards. Stays on this device.')}</div>
      <div className="gap16" />
      <Button variant="primary" onClick={() => choose('male')}>{t('Male')}</Button>
      <div className="gap8" />
      <Button variant="primary" onClick={() => choose('female')}>{t('Female')}</Button>
      <ClearFieldButton show={st.sex} label={t('Clear')} onClick={() => choose(null)} />
    </>
  )
}
export const sexSheet = () => useUI.getState().openSheet(close => <SexSheet close={close} />)

function BirthYearSheet({ close }: ProfileSheetProps) {
  const st = useStore(s => s.S)
  const [v, setV] = useState(st.birthYear ? String(st.birthYear) : '')
  const clean = /^\d{4}$/.test(v) ? cleanBirthYear(Number(v), Date.now()) : null
  const future = /^\d{4}$/.test(v) && Number(v) > new Date(Date.now()).getFullYear()
  const hint = future ? t("Birth year can't be in the future") : (v && clean === null ? t('Enter a four-digit year') : null)
  const save = () => {
    if (clean === null) { useUI.getState().toast(t('Enter a four-digit year')); return }
    setProfileField(close, { field: 'birthYear', value: clean }, t('Birth year saved'))
  }
  const clear = () => setProfileField(close, { field: 'birthYear', value: null }, t('Birth year cleared'))
  return (
    <>
      <h3>{t('Birth year')}</h3>
      <div className="sheet-sub">{t('Adjusts strength levels from age 40. Stays on this device.')}</div>
      <input
        className="input"
        inputMode="numeric"
        placeholder="1990"
        aria-label={t('Birth year')}
        value={v}
        maxLength={4}
        autoFocus
        onChange={e => setV(e.target.value.replace(/\D/g, ''))}
        onKeyDown={e => { if (e.key === 'Enter') save() }}
      />
      {hint && <div className="small dim" role="alert">{hint}</div>}
      <div className="gap16" />
      <Button variant="primary" onClick={save} disabled={clean === null}>{t('Save')}</Button>
      <ClearFieldButton show={st.birthYear} label={t('Clear')} onClick={clear} />
    </>
  )
}
export const birthYearSheet = () => useUI.getState().openSheet(close => <BirthYearSheet close={close} />)
