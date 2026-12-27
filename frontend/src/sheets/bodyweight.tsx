import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { fmtNum, fmtSigned, fmtVol } from '../lib/format.ts'
import { fmtDate, parseDay, todayISO } from '../lib/dates.ts'
import { latestWeighIn, startingWeight, weighInOn, weighInsNewestFirst } from '../lib/bodyweight.ts'
import { round1 } from '../lib/units.ts'
import { t } from '../lib/i18n.ts'
import { nav } from '../platform/nav.ts'
import Icon from '../components/Icon.tsx'
import { Button, NumberField } from '../components/ui.tsx'
import { useToday } from '../components/use-today.ts'
import { confirmSheet } from './confirm.tsx'
import { weighInCalendarSheet } from './weigh-in-calendar.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { Unit } from '../lib/types.ts'

const W_LO = 1
const W_STEP = 0.1
const wHi = (unit: Unit) => (unit === 'lb' ? 660 : 300)
const clampW = (x: number | null, unit: Unit) => Math.max(W_LO, Math.min(wHi(unit), round1(x || 0)))

interface WeightInputProps { value: number | null, setValue: (value: number | null) => void, unit: Unit, label: string }

function WeightInput({ value, setValue, unit, label }: WeightInputProps) {
  const by = (dir: number) => setValue(clampW((value ?? 0) + dir * W_STEP, unit))
  return (
    <div className="bwstep">
      <button className="bw-pm" disabled={!value} onClick={() => by(-1)} aria-label={t('Decrease by {0} {1}', fmtNum(W_STEP), unit)}>
        {fmtSigned(-W_STEP)}
      </button>
      <label className="bw-read">
        <NumberField nullable className="bw-num" placeholder={t('—')} value={value ?? ''} onChange={setValue} onBlur={() => { if (value) setValue(clampW(value, unit)) }} aria-label={t('{0} ({1})', label, unit)} />
        <span className="u">{unit}</span>
      </label>
      <button className="bw-pm" disabled={!value} onClick={() => by(1)} aria-label={t('Increase by {0} {1}', fmtNum(W_STEP), unit)}>
        {fmtSigned(W_STEP)}
      </button>
    </div>
  )
}

const isThisYear = (iso: string) => iso.slice(0, 4) === todayISO().slice(0, 4)
const dayName = (iso: string) => (isThisYear(iso) ? fmtDate(iso, true) : t('{0} {1}', fmtDate(iso, true), iso.slice(0, 4)))

function saveWeighIn(date: string, value: number | null): number | null {
  const { S, actProfile } = useStore.getState()
  if (!round1(value || 0)) { useUI.getState().toast(t('Enter a valid weight')); return null }
  const weight = clampW(value, S.unit)
  const logged = weighInOn(S, date)
  if (logged && round1(logged.weight) === weight) return weight
  const at = date === todayISO() ? Date.now() : logged?.t ?? parseDay(date).getTime()
  return reportRefusal(actProfile({ type: 'recordWeighIn', date, weight, t: at })).ok ? weight : null
}

const confirmDelete = (date: string, onDeleted?: () => void) => confirmSheet({
  title: t('Delete weigh-in for {0}?', dayName(date)),
  confirmText: t('Delete'),
  danger: true,
  onConfirm: () => { if (reportRefusal(useStore.getState().actProfile({ type: 'deleteWeighIn', date })).ok) onDeleted?.() },
})

function RecentWeighIns() {
  const st = useStore(s => s.S)
  const recent = weighInsNewestFirst(st).slice(0, 3)
  if (!recent.length) return null
  return (
    <>
      <h4 className="sec">{t('Recent weigh-ins')}</h4>
      <div className="lines short">
        {recent.map(b => (
          <div key={b.date} className="line">
            <span className="nm">{dayName(b.date)}</span>
            <span className="amt">{fmtNum(b.weight)} <span className="u">{st.unit}</span></span>
            <button className="iconbtn bare" aria-label={t('Delete weigh-in for {0}', dayName(b.date))} onClick={() => confirmDelete(b.date)}>
              <Icon name="trash" />
            </button>
          </div>
        ))}
      </div>
    </>
  )
}

interface WeighInOptions { required?: boolean, onDone?: (w: number | null) => void }
interface WeighInSheetProps extends WeighInOptions { close: () => void }

function WeighInSheet({ required, onDone, close }: WeighInSheetProps) {
  const st = useStore(s => s.S)
  const today = useToday()
  const [picked, setPicked] = useState<string | null>(null)
  const [typed, setTyped] = useState<number | null | undefined>(undefined)
  const date = picked ?? today
  const value = typed === undefined ? startingWeight(st, date) : typed
  const pick = (day: string) => {
    setPicked(day === today ? null : day)
    if (weighInOn(useStore.getState().S, day)) setTyped(undefined)
  }
  const save = () => {
    const saved = saveWeighIn(picked ?? todayISO(), value)
    if (saved === null) return
    close()
    if (onDone) onDone(saved); else useUI.getState().toastSaved(t('Weight saved'))
  }
  return (
    <>
      {required
        ? <div className="sheet-top"><h3>{t('Weigh-in')}</h3><button type="button" className="iconbtn bare sheet-x" aria-label={t('Close')} onClick={close}><Icon name="xmark" /></button></div>
        : <h3>{t('Log body weight')}</h3>}
      <div className="sheet-sub">
        {required
          ? t('Asked once a day, before your first workout, so the curve has a point for every training day. You can turn this off in Settings.')
          : (
            <button type="button" className="linekey" aria-haspopup="dialog" onClick={() => weighInCalendarSheet(date, pick)}>
              {date === today ? t('{0}, {1}', t('Today'), dayName(date)) : dayName(date)}<Icon name="chevronDown" />
            </button>
          )}
      </div>
      <WeightInput value={value} setValue={setTyped} unit={st.unit} label={t('Body weight')} />
      <div className="gap16" />
      <Button variant="primary" className={required ? 'go' : undefined} onClick={save}>
        {required ? t('Save and start') : t('Save')}
      </Button>
      {required
        ? (
          <>
            <div className="gap8" />
            <Button variant="ghost" className="dim" onClick={() => { close(); if (onDone) onDone(null) }}>
              {t('Start without weighing in')}
            </Button>
            <Button variant="ghost" className="dim" icon="reset" onClick={() => { close(); nav('/workout') }}>
              {t('Choose a different workout')}
            </Button>
          </>
        )
        : <RecentWeighIns />}
    </>
  )
}

export function weighInSheet(opts: WeighInOptions = {}) {
  return useUI.getState().openSheet(close => <WeighInSheet {...opts} close={close} />)
}

interface ChangeWeighInProps { date: string, close: () => void }

function ChangeWeighInSheet({ date, close }: ChangeWeighInProps) {
  const st = useStore(s => s.S)
  const [value, setValue] = useState(() => startingWeight(st, date))
  const done = (message: string) => { close(); useUI.getState().toastSaved(message) }
  return (
    <>
      <h3>{dayName(date)}</h3>
      <WeightInput value={value} setValue={setValue} unit={st.unit} label={t('Body weight')} />
      <div className="gap16" />
      <Button variant="primary" onClick={() => { if (saveWeighIn(date, value) !== null) done(t('Weight saved')) }}>{t('Save')}</Button>
      <div className="gap8" />
      <Button variant="danger" onClick={() => confirmDelete(date, () => done(t('Weigh-in deleted')))}>{t('Delete weigh-in')}</Button>
    </>
  )
}

export const changeWeighInSheet = (date: string) => useUI.getState().openSheet(close => <ChangeWeighInSheet date={date} close={close} />)

interface GoalSheetProps { close: () => void }

function GoalSheet({ close }: GoalSheetProps) {
  const st = useStore(s => s.S)
  const latest = latestWeighIn(st)
  const [v, setV] = useState<number | null>(st.targetW || latest?.weight || null)
  return (
    <>
      <h3>{t('Goal weight')}</h3>
      <div className="sheet-sub">
        {t('Your goal shows as a line on the weight chart once you are close to it, and a change toward it turns yellow.')}
      </div>
      <WeightInput value={v} setValue={setV} unit={st.unit} label={t('Goal weight')} />
      <div className="gap16" />
      <Button variant="primary" onClick={() => {
        if (!round1(v || 0)) { useUI.getState().toast(t('Enter a valid weight')); return }
        const n = clampW(v, st.unit)
        const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: n }))
        if (!ok) return
        close()
        const b = latestWeighIn(useStore.getState().S)
        useUI.getState().toastSaved(b ? t('Goal set: {0} ({1})', fmtVol(n, st.unit), t('{0} to go', fmtNum(Math.abs(n - b.weight)))) : t('Goal set: {0}', fmtVol(n, st.unit)))
      }}>
        {t('Save goal')}
      </Button>
      {st.targetW && (
        <>
          <div className="gap8" />
          <Button variant="danger" onClick={() => confirmSheet({
            title: t('Delete goal?'),
            confirmText: t('Delete'),
            danger: true,
            onConfirm: () => {
              const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: null }))
              if (!ok) return
              close()
              useUI.getState().toastSaved(t('Goal deleted'))
            },
          })}>
            {t('Delete goal')}
          </Button>
        </>
      )}
    </>
  )
}

export const goalSheet = () => useUI.getState().openSheet(close => <GoalSheet close={close} />)
