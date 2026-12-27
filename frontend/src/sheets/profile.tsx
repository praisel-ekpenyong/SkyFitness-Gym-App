import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { cleanBirthYear } from '../lib/birth-year.ts'
import { Button } from '../components/ui.tsx'
import { t } from '../lib/i18n.ts'
import { reportRefusal } from '../components/refusal.ts'
import { ChosenTick } from './choice.tsx'
import type { FieldChange } from '../lib/profile-commands.ts'
import type { Profile } from '../lib/types.ts'

interface ProfileSheetProps { close: () => void }

function setProfileField(close: () => void, change: FieldChange, message: string) {
  const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', ...change }))
  if (!ok) return
  close()
  useUI.getState().toastSaved(message)
}

interface ClearFieldButtonProps { show: string | number | null, label: string, onClick: () => void }

function ClearFieldButton({ show, label, onClick }: ClearFieldButtonProps) {
  return !!show && <><div className="gap8" /><Button variant="ghost" onClick={onClick}>{label}</Button></>
}

const SEXES = [{ value: 'male', label: 'Male' }, { value: 'female', label: 'Female' }] as const

function SexSheet({ close }: ProfileSheetProps) {
  const st = useStore(s => s.S)
  const choose = (value: Profile['sex']) => setProfileField(close, { field: 'sex', value }, value ? t('Sex saved') : t('Sex cleared'))
  return (
    <>
      <h3>{t('Sex')}</h3>
      <div className="sheet-sub">{t('Only used to pick the strength standards. Stays on this device.')}</div>
      <div className="lines">
        {SEXES.map(({ value, label }) => <button key={value} type="button" className="line" aria-pressed={st.sex === value} onClick={() => choose(value)}>
          <span className="nm">{t(label)}</span>{st.sex === value && <ChosenTick />}
        </button>)}
      </div>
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
        enterKeyHint="done"
        autoComplete="off"
        placeholder="1990"
        aria-label={t('Birth year')}
        value={v}
        maxLength={4}
        autoFocus
        onChange={e => setV(e.target.value.replace(/\D/g, ''))}
        onKeyDown={e => { if (e.key === 'Enter') save() }}
      />
      <div className="small dim hint-line">{hint && <div role="alert">{hint}</div>}</div>
      <div className="gap16" />
      <Button variant="primary" onClick={save} disabled={clean === null}>{t('Save')}</Button>
      <ClearFieldButton show={st.birthYear} label={t('Clear')} onClick={clear} />
    </>
  )
}
export const birthYearSheet = () => useUI.getState().openSheet(close => <BirthYearSheet close={close} />)
