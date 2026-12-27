import { useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { buildPlanBundle, parsePlan } from '../lib/plan-share.ts'
import { printPlan } from '../platform/print-plan.ts'
import { MOBILE } from '../platform/mobile.ts'
import { saveJsonFile, readTextFile } from '../platform/json-file.ts'
import { exCount } from '../lib/format.ts'
import { todayISO } from '../lib/dates.ts'
import { nav } from '../platform/nav.ts'
import { Button, SheetName, Switch } from '../components/ui.tsx'
import { t } from '../lib/i18n.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { reportImportFailure, reportRefusal, reportShareFailure } from '../components/refusal.ts'
import { confirmSheet } from './confirm.tsx'
import { starterPlanMissing } from '../lib/starter.ts'
import { hypertrophyPlanMissing } from '../lib/plans/hypertrophy-5day.ts'
import type { Profile } from '../lib/types.ts'

interface BuiltInPlan { plan: 'starter' | 'hypertrophy', title: string, missing: (S: Profile) => number, count: number, all: string, some: string, none: string, loaded: string }

function loadBuiltInPlan({ plan, title, missing, count, all, some, none, loaded }: BuiltInPlan) {
  const load = () => {
    const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'loadPlan', plan }))
    if (ok) useUI.getState().toastSaved(loaded)
  }
  const { S } = useStore.getState()
  if (S.routines.length === 0) { load(); return }
  const toAdd = missing(S)
  const message = toAdd === count ? all : toAdd ? some : none
  confirmSheet({ title, message, confirmText: t('Load plan'), onConfirm: load })
}

export const loadStarterPlan = () => loadBuiltInPlan({
  plan: 'starter',
  title: t('Load the starter plan?'),
  missing: starterPlanMissing,
  count: 3,
  all: t('This adds Push Day, Pull Day and Leg Day, and puts them on Monday, Wednesday and Friday every week, in place of what is on those days now. The routines you have are kept.'),
  some: t('You already have some of these routines. This adds the ones you don’t have, and puts all three on Monday, Wednesday and Friday every week, in place of what is on those days now.'),
  none: t('You already have these routines, so nothing is added. This puts them back on Monday, Wednesday and Friday every week, in place of what is on those days now.'),
  loaded: t('Starter plan loaded: Mon Push · Wed Pull · Fri Legs'),
})

export const loadHypertrophyPlan = () => loadBuiltInPlan({
  plan: 'hypertrophy',
  title: t('Load the 5-day plan?'),
  missing: hypertrophyPlanMissing,
  count: 5,
  all: t('This adds Upper, Lower, Push, Pull and Legs, and puts them on Monday, Tuesday, Thursday, Friday and Saturday every week, in place of what is on those days now. The routines you have are kept.'),
  some: t('You already have some of these routines. This adds the ones you don’t have, and puts all five on Monday, Tuesday, Thursday, Friday and Saturday every week, in place of what is on those days now.'),
  none: t('You already have these routines, so nothing is added. This puts them back on Monday, Tuesday, Thursday, Friday and Saturday every week, in place of what is on those days now.'),
  loaded: t('5-day plan loaded: Mon Upper · Tue Lower · Thu Push · Fri Pull · Sat Legs'),
})

export const planToolsSheet = () => useUI.getState().openSheet(close => <PlanTools close={close} />)

interface PlanToolsProps { close: () => void }

function PlanTools({ close }: PlanToolsProps) {
  const st = useStore(s => s.S)
  const fileRef = useRef<HTMLInputElement>(null)
  const hasRoutines = (st.routines || []).some(r => r.ex && r.ex.length)

  const exportFile = async () => {
    const bundle = buildPlanBundle(st, '')
    const json = JSON.stringify(bundle, null, 2)
    const name = 'sky-plan-' + todayISO() + '.json'
    const saved = await saveJsonFile(name, json)
    if (saved === 'failed') { reportShareFailure(); return }
    close()
    if (saved === 'downloaded') useUI.getState().toast(t('Plan file saved. You can send it to a friend.'), 'done')
  }
  const pickFile = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0]; ev.target.value = ''; if (!f) return
    useUI.getState().closeToast()
    readTextFile(f).then(text => { const bundle = parsePlan(text, catalogueOfProfile(useStore.getState().S)); close(); planImportSheet(bundle) })
      .catch(reason => { reportImportFailure(reason, t('this isn’t a Sky plan file')) })
  }

  return (
    <>
      <h3>{t('Share your plan')}</h3>
      <div className="sheet-sub">{t('Send your routines to a friend, or put your week on paper.')}</div>
      <Button variant="primary" icon="upload" onClick={() => { void exportFile() }} disabled={!hasRoutines}>{t('Export plan file')}</Button>
      <div className="sheet-note">{t('A small file a friend can import into their own Sky. It holds your routines, not your workouts or weigh-ins.')}</div>
      {!MOBILE && (
        <>
          <div className="gap12" />
          <Button variant="tinted" icon="download" onClick={() => { close(); printPlan(st, '') }} disabled={!hasRoutines}>{t('Print / Save as PDF')}</Button>
          <div className="sheet-note">{t('A printout that never splits an exercise across two pages.')}</div>
        </>
      )}
      {!hasRoutines && <div className="sheet-note">{t('Add an exercise to a routine first. An empty plan has nothing to share.')}</div>}
      <h4 className="sec">{t('Got a plan from a friend?')}</h4>
      <Button variant="ghost" icon="folder" onClick={() => fileRef.current?.click()}>{t('Import a plan file')}</Button>
      <input ref={fileRef} type="file" accept="application/json,.json" onChange={pickFile} hidden />
    </>
  )
}

type PlanBundle = ReturnType<typeof parsePlan>
interface PlanImportProps { bundle: PlanBundle, close: () => void }

export const planImportSheet = (bundle: PlanBundle) => useUI.getState().openSheet(close => <PlanImport bundle={bundle} close={close} />)

function PlanImport({ bundle, close }: PlanImportProps) {
  const [schedule, setSchedule] = useState(false)
  const apply = () => {
    const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'importPlan', bundle, schedule }))
    if (!ok) return
    close()
    useUI.getState().toastSaved(t(bundle.routineCount === 1 ? 'Added {0} routine to your plan' : 'Added {0} routines to your plan', bundle.routineCount))
    nav('/plan')
  }
  return (
    <>
      <SheetName>{bundle.name ? t('Import “{0}”', bundle.name) : t('Import this plan')}</SheetName>
      <div className="sheet-sub">
        {t(bundle.routineCount === 1 ? '{0} routine' : '{0} routines', bundle.routineCount)}
        {' · ' + exCount(bundle.exerciseCount)}
        {bundle.scheduledDays > 0
          ? ' · ' + t(bundle.scheduledDays === 1 ? 'scheduled on {0} day' : 'scheduled on {0} days', bundle.scheduledDays)
          : ''}
      </div>
      <div className="dim-note small dim">{t('These are added as new routines. Nothing you already have is changed.')}</div>
      {bundle.dropped > 0 && (
        <div className="warn-note">
          {t(bundle.dropped === 1
            ? '{0} item in the file couldn’t be used and was left out.'
            : '{0} items in the file couldn’t be used and were left out.', bundle.dropped)}
        </div>
      )}
      {bundle.scheduledDays > 0 && (
        <div className="sheet-toggle">
          <div><div className="tt">{t('Use this week schedule')}</div><div className="small dim">{t('Replaces your current week schedule.')}</div></div>
          <Switch checked={schedule} label={t('Use this week schedule')} onChange={setSchedule} />
        </div>
      )}
      <Button variant="primary" onClick={apply}>{t('Add to my plan')}</Button>
      <div className="gap8" />
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </>
  )
}
