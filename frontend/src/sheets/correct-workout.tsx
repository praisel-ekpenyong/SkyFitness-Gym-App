import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { applyCorrection, correctionColumns } from '../lib/correct-workout.ts'
import type { SetCorrection } from '../lib/correct-workout.ts'
import { capEffort, floorEffort } from '../lib/effort.ts'
import { fmtDate } from '../lib/dates.ts'
import { isPerformed, isWarmupRow } from '../lib/set-row.ts'
import { t } from '../lib/i18n.ts'
import { Button, Check, NumberField } from '../components/ui.tsx'
import { FitNumber } from '../components/set-fields.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { Entry, SetRow, Workout } from '../lib/types.ts'
import { sentenceCase } from '../lib/format.ts'

type Column = ReturnType<typeof correctionColumns>['col1']
type Change = SetCorrection extends infer C ? C extends SetCorrection ? Omit<C, 'entry' | 'set'> : never : never

interface CorrectedSetProps {
  stored: SetRow
  set: SetRow
  columns: ReturnType<typeof correctionColumns>
  num: number
  last: boolean
  onChange: (change: Change) => void
}

function CorrectedSet({ stored, set, columns, num, last, onChange }: CorrectedSetProps) {
  const warm = isWarmupRow(stored)
  const name = warm ? t('Warm-up set {0}', num) : t('Set {0}', num)
  const { col1, col2, col3 } = columns
  const cell = (col: Column) => {
    const { eff } = col
    return <span key={col.f}><FitNumber value={set[col.f]}><NumberField decimal={col.dec} nullable={col.opt} value={set[col.f] ?? ''}
        aria-label={t('{0} {1}', name, col.hd)} placeholder={col.opt ? '—' : undefined}
        onChange={(v: number | null) => onChange({ field: col.f, value: eff ? capEffort(eff, v) : v })}
        onBlur={eff ? () => onChange({ field: col.f, value: floorEffort(eff, set[col.f]) ?? null }) : undefined} /></FitNumber><i>{col.unit}</i></span>
  }
  return <div className={'setline' + (set.done ? ' done' : '')}>
    <span className="setline-n">{warm ? t('W{0}', num) : num}</span>
    <div className="setline-v">{[col1, col2, col3].filter(c => c != null).map(cell)}</div>
    <Check checked={set.done} disabled={last} aria-label={t('{0} performed', name)} onChange={() => onChange({ field: 'done', value: !set.done })} />
  </div>
}

interface CorrectWorkoutProps { w: Workout, close: () => void }

function CorrectWorkout({ w, close }: CorrectWorkoutProps) {
  const S = useStore(s => s.S)
  const catalogue = useCatalogue()
  const [draft, setDraft] = useState<SetCorrection[]>([])

  const change = (entry: number, set: number, c: Change) => setDraft(old => {
    const others = old.filter(o => o.entry !== entry || o.set !== set || o.field !== c.field)
    const same = (w.entries[entry].sets[set][c.field] ?? null) === c.value
    return same ? others : [...others, { ...c, entry, set }]
  })
  const save = () => {
    const { ok } = reportRefusal(useStore.getState().actProfile({ type: 'correctWorkout', id: w.id, corrections: draft }))
    if (!ok) return
    close()
    useUI.getState().toast(t('Workout corrected'))
  }

  const block = (e: Entry, ei: number) => {
    const sets = e.sets.map((s, si) => draft.filter(c => c.entry === ei && c.set === si).reduce(applyCorrection, s))
    const performed = sets.filter(isPerformed).length
    const columnsAt = (stored: SetRow) => correctionColumns(S, w, e, stored, catalogue)
    const rows = e.sets.map((stored, si) => {
      const warm = isWarmupRow(stored)
      const num = e.sets.slice(0, si + 1).filter(s => isWarmupRow(s) === warm).length
      return <CorrectedSet key={stored.id ?? `${ei}:${si}`} stored={stored} set={sets[si]} columns={columnsAt(stored)} num={num}
          last={performed === 1 && isPerformed(sets[si])} onChange={c => change(ei, si, c)} />
    })
    return <section key={e.target?.rowId ?? `${e.id}:${ei}`} aria-label={catalogue.name(e)}>
      <h4 className="sec">{sentenceCase(catalogue.name(e))}</h4>
      <div className={'setlist' + (e.sets.some(s => columnsAt(s).col3) ? ' three' : '')}>{rows}</div>
    </section>
  }

  return <>
    <h3 tabIndex={-1} data-sheet-focus="">{t('Correct workout')}</h3>
    <div className="sheet-sub">{[w.name, fmtDate(w.date, true)].join(' · ')}</div>
    {w.entries.map(block)}
    <div className="gap12" />
    <Button variant="primary" disabled={!draft.length} onClick={save}>{t('Save corrections')}</Button>
    <Button variant="ghost" onClick={close}>{t('Cancel')}</Button>
  </>
}

export const correctWorkoutSheet = (w: Workout) => useUI.getState().openSheet(close => <CorrectWorkout w={w} close={close} />)
