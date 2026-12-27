import { useState, useSyncExternalStore } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { importPreview, sameStartCount } from '../lib/import-csv.ts'
import { effortOf } from '../lib/effort.ts'
import { fmtNum, sentenceCase } from '../lib/format.ts'
import { fmtDate } from '../lib/dates.ts'
import { Button, Segmented } from '../components/ui.tsx'
import { t } from '../lib/i18n.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { importFile } from '../platform/import-file.ts'
import { reportRefusal } from '../components/refusal.ts'
import type { DateOrder, DateOrderQuestion, ImportReading, ParsedBodyweightImport, ParsedWorkoutsImport } from '../lib/import-csv.ts'
import type { Unit } from '../lib/types.ts'

type ParsedImport = ParsedWorkoutsImport | ParsedBodyweightImport
interface ReadProgress { loaded: number, total: number }

const conversionNote = (parsed: ParsedImport, unit: Unit): string => {
  if (!parsed.mixedUnits) return t('The file is in {0} and your profile is in {1}, so weights will be converted.', parsed.fileUnit, unit)
  return parsed.kind === 'bodyweight'
    ? t('The file mixes kg and lb. Each weigh-in is converted to {0}.', unit)
    : t('The file mixes kg and lb. Each set is converted to {0}.', unit)
}

const effortNote = ({ rirSets, rpeSets }: ParsedWorkoutsImport, hidden: boolean): string => {
  const count = rirSets || rpeSets
  const scale = rirSets ? 'RIR' : 'RPE'
  if (count === 1) {
    return t(hidden
      ? '{0} set has an {1}. Turn on Effort per set in Settings to see it.'
      : '{0} set brings an {1} with it.', count, scale)
  }
  return t(hidden
    ? '{0} sets have an {1}. Turn on Effort per set in Settings to see it.'
    : '{0} sets bring an {1} with them.', count, scale)
}

const leftOutNote = ({ kind, skipped }: ParsedImport): string => {
  if (kind === 'bodyweight') {
    return skipped === 1
      ? t('1 row will be left out: no usable date or weight.')
      : t('{0} rows will be left out: no usable date or weight.', fmtNum(skipped))
  }
  return skipped === 1
    ? t('1 row will be left out: no usable date, exercise or numbers, or a row type Sky does not know.')
    : t('{0} rows will be left out: no usable date, exercise or numbers, or a row type Sky does not know.', fmtNum(skipped))
}

interface LeftOutNotesProps { parsed: ParsedImport & { unreadable?: number } }

function LeftOutNotes({ parsed }: LeftOutNotesProps) {
  const { skipped, unreadable = 0 } = parsed
  return <>
    {skipped > 0 && <div className="warn-note">{leftOutNote(parsed)}</div>}
    {unreadable > 0 && (
      <div className="warn-note">{t(unreadable === 1 ? '{0} value could not be read and was left blank.' : '{0} values could not be read and were left blank.', fmtNum(unreadable))}</div>
    )}
  </>
}

const dateRange = ({ from, to }: ParsedImport): string => {
  if (!from || !to) return ''
  return from === to ? fmtDate(from, true) : t('{0} – {1}', fmtDate(from, true), fmtDate(to, true))
}

function UnitChoice({ unit, choose }: { unit: Unit, choose: (unit: Unit) => void }) {
  return (
    <>
      <div className="warn-note">{t('The file does not say which unit its weights are in. Choose the one you logged them in.')}</div>
      <div className="sheet-toggle">
        <span className="tt">{t('Weights in the file')}</span>
        <Segmented className="seg-inline" label={t('Weights in the file')}
          options={[{ value: 'kg', label: 'kg' }, { value: 'lb', label: 'lb' }]}
          value={unit} onChange={choose} />
      </div>
    </>
  )
}

function SameStartNote({ count }: { count: number }) {
  if (!count) return null
  return (
    <div className="warn-note">
      {t(count === 1
        ? '{0} workout starts at the same time as one you already have, but differs from it. Importing keeps both.'
        : '{0} workouts start at the same time as ones you already have, but differ from them. Importing keeps both.', fmtNum(count))}
    </div>
  )
}

interface ImportSummaryProps { parsed: ParsedImport, close: () => void }

export function ImportSummary({ parsed: asRead, close }: ImportSummaryProps) {
  const st = useStore(s => s.S)
  const [parsed, setParsed] = useState(asRead)
  const [fileUnit, setFileUnit] = useState(st.unit)
  const chooseUnit = (unit: Unit) => {
    setFileUnit(unit)
    setParsed(unit === st.unit ? asRead : asRead.readIn?.(unit) ?? asRead)
  }
  const { added: fresh, skipped: have } = importPreview(st, parsed)
  const isWeighIns = parsed.kind === 'bodyweight'

  const doImport = () => {
    const res = reportRefusal(useStore.getState().actProfile({ type: 'importHistory', parsed }))
    close()
    if (!res.ok) return
    useUI.getState().toastSaved(isWeighIns
      ? t(res.added === 1 ? '{0} weigh-in imported' : '{0} weigh-ins imported', fmtNum(res.added))
      : t(res.added === 1 ? '{0} workout imported' : '{0} workouts imported', fmtNum(res.added)))
  }

  return (
    <>
      <h3>{parsed.source ? t('Import from {0}', parsed.source) : t('Import history')}</h3>
      <div className="sheet-sub">{dateRange(parsed)}</div>

      <div className="lines short">
        {isWeighIns ? (
          <>
            <div className="line"><span className="nm">{t('Weigh-ins')}</span><span className="amt">{fmtNum(parsed.bodyweight.length)}</span></div>
            <div className="line"><span className="nm">{t('New')}</span><span className="amt">{fmtNum(fresh)}</span></div>
          </>
        ) : (
          <>
            <div className="line"><span className="nm">{t('Workouts')}</span><span className="amt">{fmtNum(parsed.workouts.length)}</span></div>
            <div className="line"><span className="nm">{t('Sets')}</span><span className="amt">{fmtNum(parsed.sets)}</span></div>
            <div className="line"><span className="nm">{t('Exercises matched')}</span><span className="amt">{fmtNum(parsed.matched)}</span></div>
            <div className="line"><span className="nm">{t('Added as your own')}</span><span className="amt">{fmtNum(parsed.created)}</span></div>
          </>
        )}
      </div>
      <div className="gap12" />

      {parsed.converted && <div className="warn-note">{conversionNote(parsed, st.unit)}</div>}
      {asRead.readIn && <UnitChoice unit={fileUnit} choose={chooseUnit} />}
      <LeftOutNotes parsed={parsed} />
      <SameStartNote count={sameStartCount(st, parsed)} />
      {have > 0 && (
        <output className="dim-note small dim">
          {isWeighIns
            ? t(have === 1 ? '{0} existing weigh-in will be left unchanged.' : '{0} existing weigh-ins will be left unchanged.', fmtNum(have))
            : t(have === 1 ? '{0} duplicate workout will be skipped.' : '{0} duplicate workouts will be skipped.', fmtNum(have))}
        </output>
      )}
      {!isWeighIns && (parsed.rirSets + parsed.rpeSets) > 0 && (
        <div className="dim-note small dim">
          {effortNote(parsed, effortOf(st) === 'none')}
        </div>
      )}
      {!isWeighIns && parsed.unmatchedNames.length > 0 && (
        <>
          <h4 className="sec">{t('Not in the library, so added as your own exercises')}</h4>
          <div className="mchips import-names">
            {parsed.unmatchedNames.slice(0, 12).map(n => <span key={n} className="mchip">{sentenceCase(n)}</span>)}
            {parsed.unmatchedNames.length > 12 && <span className="mchip">+{parsed.unmatchedNames.length - 12}</span>}
          </div>
        </>
      )}

      <Button variant="primary" onClick={doImport} disabled={!fresh}>
        {fresh ? t('Import') : t('Nothing new to import')}
      </Button>
      <div className="gap8" />
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </>
  )
}

interface DateOrderSheetProps { question: DateOrderQuestion, answer: (order: DateOrder) => void, close: () => void }

const dateOrderTitle = ({ example }: DateOrderQuestion): string => (example ? t('Which date is right?') : t('Day first or month first?'))

function DateOrderSheet({ question, answer, close }: DateOrderSheetProps) {
  const { mixed, example } = question
  return (
    <>
      <h3>{dateOrderTitle(question)}</h3>
      <div className="sheet-sub">
        {example
          ? t('This file writes dates like {0}, which can be read two ways.', example.text)
          : t('This file writes some dates day first and some month first.')}
      </div>
      {mixed && <div className="warn-note">{t('The file mixes both orders. Rows that do not fit your answer will be left out.')}</div>}
      <Button onClick={() => answer('day first')}>
        {example ? t('{0} (day first)', fmtDate(example.dayFirst, true)) : t('Day first')}
      </Button>
      <div className="gap8" />
      <Button onClick={() => answer('month first')}>
        {example ? t('{0} (month first)', fmtDate(example.monthFirst, true)) : t('Month first')}
      </Button>
      <div className="gap8" />
      <Button variant="ghost" className="dim" onClick={close}>{t('Cancel')}</Button>
    </>
  )
}

interface ImportProgressProps { progress: ReturnType<typeof createProgress>, cancel: () => void }

function ImportProgress({ progress, cancel }: ImportProgressProps) {
  const { loaded, total } = useSyncExternalStore(progress.subscribe, progress.getSnapshot)
  return (
    <>
      <h3>{t('Reading import')}</h3>
      <progress className="import-progress" aria-label={t('File read progress')}
        value={Math.min(loaded, total)} max={Math.max(total, 1)} />
      <p className="small" aria-live="polite">
        {t('{0} of {1} bytes read', fmtNum(loaded), fmtNum(total))}
      </p>
      <button type="button" className="btn ghost dim" onClick={cancel}><span>{t('Cancel import')}</span></button>
    </>
  )
}

function createProgress(total: number) {
  let snapshot: ReadProgress = { loaded: 0, total }
  const listeners = new Set<() => void>()
  return {
    getSnapshot: () => snapshot,
    subscribe(listener: () => void) { listeners.add(listener); return () => listeners.delete(listener) },
    update(value: ReadProgress) { snapshot = value; listeners.forEach(listener => listener()) },
  }
}

function openReading(parsed: ImportReading, onDone?: () => void) {
  const { toastUntilClosed, openSheet } = useUI.getState()
  if (parsed.error === 'empty') { toastUntilClosed(t('That file is empty')); return }
  if (parsed.error === 'unreadable') { toastUntilClosed(t('No weigh-in in that file could be read')); return }
  if (parsed.error) { toastUntilClosed(t("That file's columns aren't recognised. The docs list the supported apps.")); return }
  if (parsed.kind === 'dateOrder') {
    openSheet(close => (
      <DateOrderSheet question={parsed} close={close} answer={order => { close(); openReading(parsed.readAs(order), onDone) }} />
    ), { label: dateOrderTitle(parsed) })
    return
  }
  if (parsed.kind === 'bodyweight' ? !parsed.bodyweight.length : !parsed.workouts.length) {
    toastUntilClosed(t('Nothing to import from that file')); return
  }
  openSheet(close => <ImportSummary parsed={parsed} close={close} />, { label: t('Import preview') })
  if (onDone) onDone()
}

export async function importFromApp(file: File, onDone?: () => void) {
  useUI.getState().closeToast()
  const controller = new AbortController()
  const progress = createProgress(file.size || 0)
  const reading = useUI.getState().openSheet(() => (
    <ImportProgress progress={progress} cancel={() => controller.abort()} />
  ), { label: t('Reading import'), locked: true })

  let parsed
  try {
    const S = useStore.getState().S
    parsed = await importFile(file, catalogueOfProfile(S), {
      unit: S.unit,
      signal: controller.signal,
      onProgress: progress.update,
    })
  } catch (error) {
    reading.close()
    if (controller.signal.aborted || (error instanceof Error && error.name === 'AbortError')) useUI.getState().toast(t('Import cancelled'))
    else useUI.getState().toastUntilClosed(t('Could not read that file'))
    return
  }
  reading.close()
  openReading(parsed, onDone)
}
