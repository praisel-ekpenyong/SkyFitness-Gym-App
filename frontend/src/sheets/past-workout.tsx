import { useStore as useDraft } from 'zustand'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { createPastDraft } from '../store/past-draft.ts'
import { activeEntriesView } from '../lib/active-workout.ts'
import { fmtDate } from '../lib/dates.ts'
import { fmtNum, fmtVol, sentenceCase, setCount } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { addPastExercise, fillWeight, firstWithoutWeight, setExerciseDone } from '../lib/past-workout.ts'
import { setLabel } from '../lib/set-label.ts'
import { isPerformed, isWorkSet } from '../lib/set-row.ts'
import { defaultConfig, freestyleConfig } from '../lib/target-config.ts'
import Icon from '../components/Icon.tsx'
import { reportRefusal } from '../components/refusal.ts'
import { Button, Check, SheetName } from '../components/ui.tsx'
import { confirmSheet } from './confirm.tsx'
import { exConfigSheet } from './exercise-config.tsx'
import { exercisePicker } from './exercise-picker.tsx'
import { missingWeightSheet } from './weight-check.tsx'
import { SetsPanel } from './workout-sheets.tsx'
import type { EntryView } from '../components/set-fields.tsx'
import type { PastDraftStore } from '../store/past-draft.ts'

interface PastSetsProps { draft: PastDraftStore, entryIdx: number, title: string, close: () => void }

function PastSets({ draft, entryIdx, title, close }: PastSetsProps) {
  const { past, send } = useDraft(draft)
  return <SetsPanel S={past} title={title} entryIdx={entryIdx} send={send} close={close} />
}

function setsLine({ entry, columns, unit }: EntryView, catalogue: ReturnType<typeof useCatalogue>): string {
  const work = entry.sets.filter(isWorkSet)
  const done = work.filter(isPerformed)
  if (!done.length) return entry.sets.some(isPerformed) ? t('Warm-up only') : t('Not done')
  const labels = done.map(s => setLabel(entry.id, s, catalogue, entry.target))
  const count = done.length < work.length ? t('{0} of {1} sets', fmtNum(done.length), fmtNum(work.length)) : setCount(work.length)
  if (new Set(labels).size > 1) return t('{0}, {1}', count, labels.join(', '))
  const [first] = done
  const plain = columns.col1.f === 'weight' && columns.col2?.f === 'r' && !!first.weight && first.rir == null && first.rpe == null
  return t('{0}, {1}', count, plain ? t('{0} × {1}', fmtVol(first.weight ?? 0, unit), fmtNum(first.r ?? 0)) : labels[0])
}

interface ChecklistProps { draft: PastDraftStore, close: () => void }

function PastWorkout({ draft, close }: ChecklistProps) {
  const { past, edit } = useDraft(draft)
  const catalogue = useCatalogue()
  const { active } = past
  if (!active) return null
  const views = activeEntriesView(past)
  const day = fmtDate(active.date, true)
  const nameOf = (view: EntryView) => sentenceCase(view.ex.name)
  const add = () => exercisePicker(ex => exConfigSheet(ex, {
    onSave: target => edit(p => addPastExercise(p, ex.id, target)),
    initial: freestyleConfig(past, { id: ex.id, ...defaultConfig(ex.id, catalogue) }),
  }))
  const save = (accepted: ReadonlySet<number> = new Set()) => {
    const now = draft.getState().past
    const seen = activeEntriesView(now)
    const idx = firstWithoutWeight(seen, accepted)
    if (idx >= 0) {
      missingWeightSheet(seen[idx], weight => edit(p => fillWeight(p, idx, weight)), () => save(new Set([...accepted, idx])))
      return
    }
    if (!now.active || !reportRefusal(useStore.getState().actProfile({ type: 'logPastWorkout', workout: now.active })).ok) return
    close()
    useUI.getState().toastSaved(t('{0} saved to {1}', active.name, day))
  }
  return <>
    <SheetName>{active.name}</SheetName>
    <div className="sheet-sub">
      <p>{day}</p>
      <p>{active.routineId ? t('Filled in from your plan. Tap an exercise to change it.') : t('Add the exercises you did.')}</p>
    </div>
    <div className="lines">
      {views.map((view, i) => {
        const done = view.entry.sets.some(isPerformed)
        const name = nameOf(view)
        return <div key={view.entry.sets[0]?.id ?? i} className={'line' + (done ? '' : ' off')}>
          <button type="button" className="pick" onClick={() => useUI.getState().openSheet(shut => <PastSets draft={draft} entryIdx={i} title={name} close={shut} />, { label: name })}>
            <span className="nm">{name}<span className="sub">{setsLine(view, catalogue)}</span></span>
          </button>
          <Check checked={done} aria-label={t('{0} done', name)} onChange={next => edit(p => setExerciseDone(p, i, next))} />
        </div>
      })}
    </div>
    <div className="pair sheet-foot">
      <button type="button" className="textkey" onClick={add}><Icon name="plus" />{t('Add exercise')}</button>
      <Button variant="primary" className="fit" disabled={!views.some(v => v.entry.sets.some(isPerformed))} onClick={() => save()}>{t('Save workout')}</Button>
    </div>
  </>
}

export function pastWorkoutSheet(date: string, routineId: string | null) {
  const draft = createPastDraft(useStore.getState().S, date, routineId)
  const sheet = useUI.getState().openSheet(close => <PastWorkout draft={draft} close={close} />, {
    onBlocked: () => confirmSheet({
      title: t('Discard this workout?'), message: t('What you changed here will be lost.'), confirmText: t('Discard'), danger: true, onConfirm: () => sheet.close(),
    }),
  })
  draft.subscribe((now, was) => { if (now.changed !== was.changed) sheet.lock(now.changed) })
}
