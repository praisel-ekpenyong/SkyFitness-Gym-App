import { useRef } from 'react'
import type { ChangeEvent } from 'react'
import { nav } from '../platform/nav.ts'
import { useStore, hasData } from '../store/useStore.ts'
import { backupJson, DEF } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { DAY_MS, isoOf, parseDay, todayISO, localTZ } from '../lib/dates.ts'
import { fmtSec } from '../lib/format.ts'
import { effortOf } from '../lib/effort.ts'
import { setReminder } from '../lib/reminder-days.ts'
import { REST_CHOICES } from '../lib/target-config.ts'
import { wakeLockSupported } from '../platform/wakelock.ts'
import { t } from '../lib/i18n.ts'
import { installed, MOBILE, syncReminder } from '../platform/mobile.ts'
import { saveJsonFile } from '../platform/json-file.ts'
import { backupDue } from '../platform/storage.ts'
import { resetProfile } from '../store/restore.ts'
import { loadStarterPlan, loadHypertrophyPlan } from '../sheets/plan-tools.tsx'
import { confirmSheet } from '../sheets/confirm.tsx'
import { restoreBackup } from '../sheets/restore-backup.tsx'
import { importFromApp } from '../sheets/import.tsx'
import { sexSheet, birthYearSheet } from '../sheets/profile.tsx'
import Icon from '../components/Icon.tsx'
import { Heading } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import Mark from '../components/Mark.tsx'
import { Button, Section, Row, SelectRow, Switch, Segmented } from '../components/ui.tsx'
import { reportRefusal, reportShareFailure } from '../components/refusal.ts'
import type { FieldChange, ProfileCommand } from '../lib/profile-commands.ts'
import type { Profile, Reminder, Unit } from '../lib/types.ts'

function backupLine(lastExport: number | string | null): string {
  if (!lastExport) return t('No backup yet')
  const day = typeof lastExport === 'number' ? isoOf(new Date(lastExport)) : lastExport
  const days = Math.max(0, Math.round((parseDay(todayISO()).getTime() - parseDay(day).getTime()) / DAY_MS))
  return days === 0 ? t('Last backup today') : t(days === 1 ? 'Last backup {0} day ago' : 'Last backup {0} days ago', days)
}

function resetMessage(S: Profile): string {
  return [
    t('Deletes your plan, workouts and body weight on this device. This cannot be undone.'),
    ...(S.active ? [t('The workout you have running is deleted too.')] : []),
    ...(hasData(S) ? [`${backupLine(S.lastExport)}.`] : []),
  ].join('\n\n')
}

type BackUp = () => Promise<boolean>

function backUpFirst(backUp: BackUp) {
  if (!hasData(useStore.getState().S)) return undefined
  return { text: t('Back up first'), onClick: () => { void backUp().then(saved => { if (saved) resetSheet() }) } }
}

function resetEverything() {
  resetProfile()
  void nav('/home')
  useUI.getState().toast(t('All data reset'))
}

function resetSheet(backUp?: BackUp) {
  return confirmSheet({
    title: t('Reset everything?'), message: resetMessage(useStore.getState().S), confirmText: t('Delete everything'), danger: true,
    first: backUp && backUpFirst(backUp), onConfirm: resetEverything,
  })
}

const isBackupDue = (S: Profile) => hasData(S) && backupDue(S.lastExport, Date.now())

interface BackupProps { S: Profile, copyFailing: boolean, onExport: () => void }

function BackupNotes({ S, copyFailing, onExport }: BackupProps) {
  const due = isBackupDue(S)
  if (!copyFailing && !due) return null
  return <Section>
    {copyFailing && <Row title={t('A saved copy is failing')} accessory="chevron" onClick={onExport}
      subtitle={t('Sky keeps more than one copy of your data on this device, and another is still saving. Export a backup to be safe.')} />}
    {due && <Row title={t('Time for a backup?')} accessory="chevron" onClick={onExport}
      subtitle={t("It's been a while since your last export — take one so a lost phone can't take your log with it.")} />}
  </Section>
}

function BackupButton({ S, copyFailing, onExport }: BackupProps) {
  if (!copyFailing && !isBackupDue(S)) return null
  return <div className="pinned"><Button className="go" onClick={onExport}>{t('Back up now')}</Button></div>
}

function InstallTip() {
  if (MOBILE || installed()) return null
  const IS_ANDROID = /android/i.test(navigator.userAgent)
  return <Section title={t('Tip')}>
    <Row title={IS_ANDROID ? t('In Chrome: ⋮ menu → Add to Home screen') : t('In Safari: Share → Add to Home Screen')}
      subtitle={t('to install Sky as a full-screen app. Your data never leaves this device, so export a backup now and then.')} />
  </Section>
}

export default function Settings({ back = '/plan' }: { back?: string }) {
  const S = useStore(s => s.S)
  const actProfile = useStore(s => s.actProfile)
  const setField = (change: FieldChange) => reportRefusal(actProfile({ type: 'setField', ...change }))
  const copyFailing = useStore(s => s.storageHealth === 'degraded')
  const toast = useUI(s => s.toast)
  const fileRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const wakeOK = wakeLockSupported()

  const stampExported = (at: number) => setField({ field: 'lastExport', value: at })
  const previewReminder = () => {
    const candidate = { ...S }
    setReminder(candidate, { on: true }, localTZ())
    return syncReminder(candidate, true)
  }
  const setUnit = (v: Unit) => {
    if (v === S.unit) return
    if (S.active) { toast(t('Finish or discard the workout in progress to switch units.')); return }
    reportRefusal(actProfile({ type: 'switchUnit', unit: v }))
  }
  const doExport = async (): Promise<boolean> => {
    const at = Date.now()
    const name = 'sky-backup-' + todayISO() + '.json'
    const saved = await saveJsonFile(name, backupJson({ ...S, lastExport: at }))
    if (saved === 'failed') { reportShareFailure(); return false }
    if (saved === 'cancelled') return false
    toast(t('Backup exported'))
    stampExported(at)
    return true
  }
  const doImport = (ev: ChangeEvent<HTMLInputElement>) => { restoreBackup(ev.target.files?.[0]); ev.target.value = '' }

  return <div className="pg open settings">
    <Photo name="dumbbell" crop="settings" />
    <div className="ohead"><button type="button" className="iconbtn" onClick={() => nav(back)} aria-label={t('Back')}><Icon name="chevronDown" /></button></div>
    <div className="open-head"><Heading size="open">{t('Settings')}</Heading></div>
    <p className="open-line">{backupLine(S.lastExport)}</p>
    <BackupNotes S={S} copyFailing={copyFailing} onExport={() => { void doExport() }} />
    <Section footer={t('Switching converts your routines and goal weight, and rounds routine weights to ones you can load. Logged workouts and weigh-ins keep what you entered and show in the new unit.')}>
      <Row title={t('Units')}>
        <Segmented className="seg-inline" label={t('Weight unit')}
          options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
          value={S.unit} onChange={setUnit} />
      </Row>
    </Section>

    <Section title={t('During a workout')}>
      <SelectRow title={t('Rest between sets')}
        value={S.restSec} onChange={v => setField({ field: 'restSec', value: v })}
        options={REST_CHOICES.map(v => ({ value: v, label: fmtSec(v) }))} />
      {(wakeOK || !MOBILE) && (
        <Row title={t('Keep screen on')}
          subtitle={wakeOK ? t('The screen stays on while a workout is running, so you don’t have to unlock your phone between sets.') : t('Not supported in this browser.')}>
          <Switch checked={wakeOK && S.keepAwake !== false} disabled={!wakeOK} label={t('Keep screen awake')}
            onChange={v => setField({ field: 'keepAwake', value: v })} />
        </Row>
      )}
      <Row title={t('Sounds')}>
        <Switch checked={!!S.sound} label={t('Sounds')} onChange={v => setField({ field: 'sound', value: v })} />
      </Row>
      <Row title={t('Ask for body weight')} subtitle={t('Once a day, before your first workout.')}>
        <Switch checked={S.askWeighIn !== false} label={t('Ask for body weight')} onChange={v => setField({ field: 'askWeighIn', value: v })} />
      </Row>
      <Row title={t('Effort per set')}>
        <button className="helpbtn" aria-label={t('What are RIR and RPE?')} onClick={effortHelpSheet}><Icon name="info" /></button>
        <Segmented className="seg-inline" label={t('Effort per set')}
          options={[{ value: 'none', label: t('Off') }, { value: 'rir', label: t('RIR') }, { value: 'rpe', label: t('RPE') }]}
          value={effortOf(S)} onChange={v => setField({ field: 'effort', value: v })} />
      </Row>
    </Section>

    {MOBILE && <NotificationsCard reminder={S.reminder} actProfile={actProfile} toast={toast} previewReminder={previewReminder} />}

    <Section title={t('Profile')}>
      <Row title={t('Sex')}
        subtitle={S.sex ? t('Used only for strength levels') : t('Not set — strength levels ask for it')}
        value={S.sex === 'male' ? t('Male') : S.sex === 'female' ? t('Female') : ''} accessory="chevron" onClick={sexSheet} />
      <Row title={t('Birth year')}
        subtitle={S.birthYear ? t('Used only for strength levels from age 40') : t('Not set — strength levels are not age-adjusted')}
        value={S.birthYear ? String(S.birthYear) : ''} accessory="chevron" onClick={birthYearSheet} />
    </Section>
    <Section title={t('Appearance')}>
      <Row title={t('Body diagram')}>
        <Segmented
          className="seg-inline" label={t('Body diagram')}
          options={[{ value: 'male', label: t('Male') }, { value: 'female', label: t('Female') }]}
          value={S.body === 'female' ? 'female' : 'male'}
          onChange={v => setField({ field: 'body', value: v })}
        />
      </Row>
    </Section>

    <Section title={t('Plans')}>
      <Row title={t('Load starter plan')} subtitle={t('Push / Pull / Legs, three days a week')} accessory="chevron" onClick={loadStarterPlan} />
      <Row title={t('Load 5-day hypertrophy plan')} subtitle={t('Upper / Lower / Push / Pull / Legs, five days a week')} accessory="chevron" onClick={loadHypertrophyPlan} />
    </Section>

    <Section title={t('Your data')}>
      <Row title={t('All data stays on this device')}
        subtitle={t('No account, no cloud. A backup is your only other copy.')} />
      <Row title={t('Back up now')} accessory="chevron" onClick={() => { void doExport() }} />
      <Row title={t('Import from another app')}
        subtitle={t('FitNotes, Strong, Hevy — or body weight from Apple Health')}
        accessory="chevron" onClick={() => importRef.current?.click()} />
      <Row title={t('Import backup')} accessory="chevron" onClick={() => fileRef.current?.click()} />
      <Row title={t('Reset everything')} danger onClick={() => resetSheet(doExport)} />
    </Section>
    <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={doImport} />
    <input ref={importRef} type="file" accept=".csv,.xml,text/csv,text/xml" hidden
      onChange={ev => { const f = ev.target.files?.[0]; if (f) void importFromApp(f); ev.target.value = '' }} />

    <InstallTip />

    <div className="dim small settings-about"><Mark size={12} /> Sky · {t('free and open source (MIT)')}</div>
    <BackupButton S={S} copyFailing={copyFailing} onExport={() => { void doExport() }} />
  </div>
}

const EFFORT_ROWS = [
  ['0', '10', 'Nothing left — went to failure'],
  ['1', '9', 'One more rep in the tank'],
  ['2', '8', 'Two more reps'],
  ['3', '7', 'Three more reps'],
  ['4+', '≤6', 'Easy — warm-up territory'],
]
const EFFORT_TYPICAL = 2

function effortHelpSheet() {
  useUI.getState().openSheet(close => <>
    <h3>{t('Effort per set')}</h3>
    <div className="sheet-sub">
      {t('How hard a set was, logged next to weight and reps. Two scales for the same judgement, counted from opposite ends.')}
    </div>
    <div className="efftbl">
      <div className="r hd"><span className="n">{t('RIR')}</span><span className="n">{t('RPE')}</span><span className="f">{t('How it felt')}</span></div>
      {EFFORT_ROWS.map(([rir, rpe, feel], i) => (
        <div key={rir} className={'r' + (i === EFFORT_TYPICAL ? ' on' : '')}>
          <span className="n">{rir}</span><span className="n">{rpe}</span><span className="f">{t(feel)}</span>
        </div>
      ))}
    </div>
    <div className="dim small eff-notes">
      <div>{t('RIR counts the reps you left; RPE reads the same effort off a 10-point scale — so RPE ≈ 10 − RIR. Pick the one you already think in.')}</div>
      <div>{t('The highlighted row is where most working sets land. Sets you have already logged keep their own scale, and nothing else reads the value — progression and estimated 1RM are unaffected.')}</div>
    </div>
    <div className="gap8" />
  </>)
}

interface NotificationsCardProps {
  reminder: Reminder | null
  actProfile: (command: ProfileCommand) => { ok: boolean }
  toast: (msg: string) => void
  previewReminder: () => Promise<boolean>
}

function NotificationsCard({ reminder, actProfile, toast, previewReminder }: NotificationsCardProps) {
  const saveReminder = (patch: Partial<Reminder>) => reportRefusal(actProfile({ type: 'setReminder', patch, tz: localTZ() }))
  const toggle = async () => {
    const on = !reminder?.on
    if (on) {
      const ok = await previewReminder()
      if (!ok) { toast(t('Could not change notification settings')); return }
    }
    saveReminder({ on })
  }
  return (
    <Section title={t('Notifications')}
      footer={reminder?.on ? t('Reminds you at this time on days that have a routine planned.') : null}>
      <Row title={t('Reminders')}>
        <Switch checked={!!reminder?.on} label={t('Workout day reminder')} onChange={() => { void toggle() }} />
      </Row>
      {reminder?.on && (
        <Row title={t('Reminder time')}>
          <input type="time" className="timef" aria-label={t('Reminder time')} value={reminder?.time || DEF.reminder.time}
            onChange={e => saveReminder({ time: e.target.value })} />
        </Row>
      )}
    </Section>
  )
}
