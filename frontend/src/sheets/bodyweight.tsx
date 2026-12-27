import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { fmtNum } from '../lib/format.ts'
import { fmtDate, parseDay, todayISO } from '../lib/dates.ts'
import { latestWeighIn, startingWeight, weighInOn, weighInsNewestFirst } from '../lib/bodyweight.ts'
import { round1 } from '../lib/units.ts'
import { t } from '../lib/i18n.ts'
import { nav } from '../platform/nav.ts'
import Icon from '../components/Icon.tsx'
import { Button } from '../components/ui.tsx'
import { useToday } from '../components/use-today.ts'
import { confirmSheet } from './confirm.tsx'
import { weighInCalendarSheet } from './weigh-in-calendar.tsx'
import { WeightInput, clampW, useWeightCheck } from './weight-input.tsx'
import { reportRefusal } from '../components/refusal.ts'

const isThisYear = (iso: string) => iso.slice(0, 4) === todayISO().slice(0, 4)
const dayName = (iso: string) => (isThisYear(iso) ? fmtDate(iso, true) : t('{0} {1}', fmtDate(iso, true), iso.slice(0, 4)))

function saveWeighIn(date: string, value: number | null): number | null {
  const { S, actProfile } = useStore.getState()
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
  const { box, invalid, check } = useWeightCheck(value)
  const save = () => {
    if (!check()) return
    const saved = saveWeighIn(picked ?? todayISO(), value)
    if (saved === null) return
    close()
    onDone?.(saved)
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
      <WeightInput value={value} setValue={setTyped} unit={st.unit} label={t('Body weight')} box={box} invalid={invalid} />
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
  const { box, invalid, check } = useWeightCheck(value)
  return (
    <>
      <h3>{dayName(date)}</h3>
      <WeightInput value={value} setValue={setValue} unit={st.unit} label={t('Body weight')} box={box} invalid={invalid} />
      <div className="gap16" />
      <Button variant="primary" onClick={() => { if (check() && saveWeighIn(date, value) !== null) close() }}>{t('Save')}</Button>
      <div className="gap8" />
      <Button variant="danger" onClick={() => confirmDelete(date, close)}>{t('Delete weigh-in')}</Button>
    </>
  )
}

export const changeWeighInSheet = (date: string) => useUI.getState().openSheet(close => <ChangeWeighInSheet date={date} close={close} />)

interface GoalSheetProps { close: () => void }

function GoalSheet({ close }: GoalSheetProps) {
  const st = useStore(s => s.S)
  const latest = latestWeighIn(st)
  const [v, setV] = useState<number | null>(st.targetW || latest?.weight || null)
  const { box, invalid, check } = useWeightCheck(v)
  return (
    <>
      <h3>{t('Goal weight')}</h3>
      <div className="sheet-sub">
        {t('Your goal shows as a line on the weight chart once you are close to it, and a change toward it turns yellow.')}
      </div>
      <WeightInput value={v} setValue={setV} unit={st.unit} label={t('Goal weight')} box={box} invalid={invalid} />
      <div className="gap16" />
      <Button variant="primary" onClick={() => {
        if (!check()) return
        const n = clampW(v, st.unit)
        const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'setField', field: 'targetW', value: n }))
        if (!ok) return
        close()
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
