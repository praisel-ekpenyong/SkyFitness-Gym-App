import { useRef } from 'react'
import type { ChangeEvent } from 'react'
import { nav } from '../platform/nav.ts'
import { useStore, hasData } from '../store/useStore.ts'
import { backupJson, DEF, prepareBackup } from '../lib/profile/index.ts'
import { useUI } from '../store/useUI.ts'
import { ACCENT_KEYS } from '../lib/format.ts'
import { todayISO, localTZ } from '../lib/dates.ts'
import { effortOf } from '../lib/effort.ts'
import { setReminder } from '../lib/reminder-days.ts'
import { REST_CHOICES } from '../lib/target-config.ts'
import { wakeLockSupported } from '../platform/wakelock.ts'
import { t } from '../lib/i18n.ts'
import { MOBILE, syncReminder } from '../platform/mobile.ts'
import { saveJsonFile, readTextFile } from '../platform/json-file.ts'
import { backupDue } from '../platform/storage.ts'
import { commitBackup, resetProfile } from '../store/restore.ts'
import { loadStarterPlan, loadHypertrophyPlan } from '../sheets/plan-tools.tsx'
import { confirmSheet } from '../sheets/confirm.tsx'
import { importFromApp } from '../sheets/import.tsx'
import { displayNameSheet, sexSheet, birthYearSheet } from '../sheets/profile.tsx'
import Icon from '../components/Icon.tsx'
import Mark from '../components/Mark.tsx'
import { Section, Row, SelectRow, Switch, Segmented } from '../components/ui.tsx'
import { reportImportFailure, reportRefusal, reportShareFailure } from '../components/refusal.ts'
import type { FieldChange, ProfileCommand } from '../lib/profile-commands.ts'
import type { Reminder, Unit } from '../lib/types.ts'

export default function Settings() {
  const S = useStore(s => s.S)
  const actProfile = useStore(s => s.actProfile)
  const setField = (change: FieldChange) => reportRefusal(actProfile({ type: 'setField', ...change }))
  const copyFailing = useStore(s => s.storageHealth === 'degraded')
  const toast = useUI(s => s.toast)
  const fileRef = useRef<HTMLInputElement>(null)
  const importRef = useRef<HTMLInputElement>(null)
  const wakeOK = wakeLockSupported()
  const IS_ANDROID = /android/i.test(navigator.userAgent)

  const stampExported = () => setField({ field: 'lastExport', value: Date.now() })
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
  const doExport = async () => {
    const name = 'sky-backup-' + todayISO() + '.json'
    const saved = await saveJsonFile(name, backupJson(S))
    if (saved === 'failed') reportShareFailure()
    if (saved === 'failed' || saved === 'cancelled') return
    toast(t('Backup exported'))
    stampExported()
  }
  const doImport = (ev: ChangeEvent<HTMLInputElement>) => {
    const f = ev.target.files?.[0]; if (!f) return
    readTextFile(f).then(text => {
      const prepared = prepareBackup(JSON.parse(text), Date.now())
      const message = prepared.skipped > 0
        ? t('This replaces all current data with the backup file. {0} damaged records will be skipped.', prepared.skipped)
        : t('This replaces all current data with the backup file.')
      confirmSheet({ title: t('Import backup?'), message, confirmText: t('Import'), danger: true, onConfirm: () => { const skipped = commitBackup(prepared); toast(skipped > 0 ? t('Backup imported ({0} skipped)', skipped) : t('Backup imported')) } })
    }).catch(reportImportFailure)
  }

  return <div className="narrow settings">
    <div className="hdr hdr-back">
      <button className="iconbtn" onClick={() => nav('/home')} aria-label={t('Home')}><Icon name="chevronLeft" /></button>
      <div className="grow"><h1>{t('Settings')}</h1></div>
    </div>

    <Section title={t('Your data')}>
      <Row icon="lock" title={t('All data stays on this device')}
        subtitle={t('No account, no cloud — back it up anytime with Export below.')} />
      {copyFailing && (
        <Row icon="alert" title={t('A saved copy is failing')}
          subtitle={t('Sky keeps more than one copy of your data on this device, and another is still saving. Export a backup to be safe.')}
          accessory="chevron" onClick={() => { void doExport() }} />
      )}
      {hasData(S) && backupDue(S.lastExport, Date.now()) && (
        <Row icon="shield" title={t('Time for a backup?')}
          subtitle={t("It's been a while since your last export — take one so a lost phone can't take your log with it.")}
          accessory="chevron" onClick={() => { void doExport() }} />
      )}
    </Section>
    <Section title={t('Profile')}>
      <Row icon="person" title={t('Display name')}
        subtitle={S.displayName ? t('Shown in the greeting on Home') : t('Not set — Home says “Hi there”')}
        value={S.displayName || ''} accessory="chevron" onClick={displayNameSheet} />
      <Row icon="person" title={t('Sex')}
        subtitle={S.sex ? t('Used only for strength levels') : t('Not set — strength levels ask for it')}
        value={S.sex === 'male' ? t('Male') : S.sex === 'female' ? t('Female') : ''} accessory="chevron" onClick={sexSheet} />
      <Row icon="person" title={t('Birth year')}
        subtitle={S.birthYear ? t('Used only for strength levels from age 40') : t('Not set — strength levels are not age-adjusted')}
        value={S.birthYear ? String(S.birthYear) : ''} accessory="chevron" onClick={birthYearSheet} />
    </Section>
    <Section title={t('General')} footer={t('Switching converts your routines and goal weight. Logged workouts and weigh-ins keep what you entered and show in the new unit.')}>
      <Row icon="scale" title={t('Weight unit')}>
        <Segmented className="seg-inline" label={t('Weight unit')}
          options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
          value={S.unit} onChange={setUnit} />
      </Row>
    </Section>

    <Section title={t('During a workout')}>
      <SelectRow icon="timer" title={t('Rest duration')}
        value={S.restSec} onChange={v => setField({ field: 'restSec', value: v })}
        options={REST_CHOICES.map(v => ({ value: v, label: v + 's' }))} />
      {(wakeOK || !MOBILE) && (
        <Row icon="sun" title={t('Keep screen awake')}
          subtitle={wakeOK ? t('The screen stays on while a workout is running, so you don’t have to unlock your phone between sets.') : t('Not supported in this browser.')}>
          <Switch checked={wakeOK && S.keepAwake !== false} disabled={!wakeOK} label={t('Keep screen awake')}
            onChange={v => setField({ field: 'keepAwake', value: v })} />
        </Row>
      )}
      <Row icon="bell" title={t('Sounds')}>
        <Switch checked={!!S.sound} label={t('Sounds')} onChange={v => setField({ field: 'sound', value: v })} />
      </Row>
      <Row icon="target" title={t('Effort per set')}>
        <button className="helpbtn" aria-label={t('What are RIR and RPE?')} onClick={effortHelpSheet}><Icon name="info" /></button>
        <Segmented className="seg-inline" label={t('Effort per set')}
          options={[{ value: 'none', label: t('Off') }, { value: 'rir', label: t('RIR') }, { value: 'rpe', label: t('RPE') }]}
          value={effortOf(S)} onChange={v => setField({ field: 'effort', value: v })} />
      </Row>
    </Section>

    {MOBILE && <NotificationsCard reminder={S.reminder} actProfile={actProfile} toast={toast} previewReminder={previewReminder} />}

    <Section title={t('Appearance')}>
      <Row icon="moon" title={t('Theme')}>
        <Segmented
          className="seg-inline" label={t('Theme')}
          options={[{ value: 'dark', icon: 'moon', label: t('Dark') }, { value: 'light', icon: 'sun', label: t('Light') }]}
          value={S.theme === 'light' ? 'light' : 'dark'}
          onChange={v => setField({ field: 'theme', value: v })}
        />
      </Row>
      <Row icon="figureStrength" title={t('Body diagram')}>
        <Segmented
          className="seg-inline" label={t('Body diagram')}
          options={[{ value: 'male', label: t('Male') }, { value: 'female', label: t('Female') }]}
          value={S.body === 'female' ? 'female' : 'male'}
          onChange={v => setField({ field: 'body', value: v })}
        />
      </Row>
      <div className="lrow accent-row">
        <span className="lrow-t" id="accent-label">{t('Accent color')}</span>
        <div className="swatches" role="radiogroup" aria-labelledby="accent-label">
          {ACCENT_KEYS.map(k => {
            const on = (S.accent || 'lime') === k
            return (
              <button key={k} className={'swatch' + (on ? ' on' : '')} data-accent={k}
                onClick={() => setField({ field: 'accent', value: k })}
                role="radio" aria-checked={on}
                aria-label={t('Accent {0}', k)} />
            )
          })}
        </div>
      </div>
    </Section>

    <Section title={t('Data')}>
      <Row icon="calendar" title={t('Load starter plan')} subtitle={t('Push / Pull / Legs, three days a week')} accessory="chevron" onClick={loadStarterPlan} />
      <Row icon="calendar" title={t('Load 5-day hypertrophy plan')} subtitle={t('Upper / Lower / Push / Pull / Legs, five days a week')} accessory="chevron" onClick={loadHypertrophyPlan} />
      <Row icon="shuffle" title={t('Import from another app')}
        subtitle={t('FitNotes, Strong, Hevy — or body weight from Apple Health')}
        accessory="chevron" onClick={() => importRef.current?.click()} />
      <Row icon="upload" title={t('Import backup')} accessory="chevron" onClick={() => fileRef.current?.click()} />
      <Row icon="download" title={t('Export backup (JSON)')} accessory="chevron" onClick={() => { void doExport() }} />
      <Row icon="trash" title={t('Reset everything')} danger onClick={() => confirmSheet({ title: t('Reset everything?'), message: t('Deletes your plan, workouts and body weight on this device. This cannot be undone.'), confirmText: t('Delete everything'), danger: true, onConfirm: () => { resetProfile(); nav('/home'); toast(t('All data reset')) } })} />
    </Section>
    <input ref={fileRef} type="file" accept=".json,application/json" hidden onChange={doImport} />
    <input ref={importRef} type="file" accept=".csv,.xml,text/csv,text/xml" hidden
      onChange={ev => { const f = ev.target.files?.[0]; if (f) void importFromApp(f); ev.target.value = '' }} />

    {!MOBILE && <Section title={t('Tip')}>
      <Row icon="lightbulb"
        title={IS_ANDROID ? t('In Chrome: ⋮ menu → Add to Home screen') : t('In Safari: Share → Add to Home Screen')}
        subtitle={t('to install Sky as a full-screen app. Your data never leaves this device, so export a backup now and then.')} />
    </Section>}

    <div className="dim small settings-about"><Mark size={12} /> Sky · {t('free and open source (MIT)')}</div>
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
      <Row icon="calendar" title={t('Workout day reminder')}>
        <Switch checked={!!reminder?.on} label={t('Workout day reminder')} onChange={() => { void toggle() }} />
      </Row>
      {reminder?.on && (
        <Row icon="clock" title={t('Reminder time')}>
          <input type="time" className="timef" aria-label={t('Reminder time')} value={reminder?.time || DEF.reminder.time}
            onChange={e => saveReminder({ time: e.target.value })} />
        </Row>
      )}
    </Section>
  )
}
