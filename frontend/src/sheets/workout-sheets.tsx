import { useEffect, useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { activeEntriesView, activeWorkoutView } from '../lib/active-workout.ts'
import { fmtNum, fmtElapsed, fmtVol, sentenceCase, setCount } from '../lib/format.ts'
import { fmtDate } from '../lib/dates.ts'
import { t } from '../lib/i18n.ts'
import { primaryMuscleName } from '../lib/muscles.ts'
import { setLabel } from '../lib/set-label.ts'
import Icon from '../components/Icon.tsx'
import { Button, Check } from '../components/ui.tsx'
import { logChecked } from './weight-check.tsx'
import { SetNumber, setPlace } from '../components/set-fields.tsx'
import type { Prescription } from '../lib/types.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'

type Send = (command: ActiveCommand) => unknown

interface ElapsedProps { start: number }

export function Elapsed({ start }: ElapsedProps) {
  const [now, setNow] = useState(() => Date.now())
  useEffect(() => {
    const iv = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(iv)
  }, [])
  return <span className="elapsed">{fmtElapsed(Math.max(0, now - start) / 1000)}</span>
}

type Milestone = ReturnType<ReturnType<typeof activeEntriesView>[number]['milestone']>

export const beyondTarget = (badge: Milestone): Milestone =>
  (badge && badge.kind === 'hit' && (badge.reps ?? 0) <= (badge.targetReps ?? 0) ? null : badge)

interface SetsSheetProps { entryIdx: number, send: Send, onPick: (set: number) => void, close: () => void }

export function SetsSheet({ entryIdx, send, onPick, close }: SetsSheetProps) {
  const S = useStore(s => s.S)
  const catalogue = useCatalogue()
  const holding = useUI(s => !!s.work)
  const view = activeEntriesView(S)[entryIdx]
  const gone = !view
  useEffect(() => { if (gone) close() }, [gone, close])
  if (!view) return null
  const { entry, ex, columns, last, best, milestone, unit, mode } = view
  const { col1, col2, col3 } = columns
  const firstOpen = entry.sets.findIndex(s => !s.done)
  const plan: Partial<Prescription> = entry.plan ?? {}
  const why = plan.kind === 'off' ? null : plan.why
  const muscle = mode === 'cardio' ? t('Cardio') : primaryMuscleName(ex)
  const facts = [muscle && sentenceCase(t(muscle)), ex.eq && sentenceCase(t(ex.eq))].filter(Boolean).join(', ')
  return <>
    <div className="sheet-top"><h3>{t('Sets')}</h3>{best > 0 && <span className="grey">{t('Best')} {fmtVol(best, unit)}</span>}</div>
    <div className="sheet-sub">
      {last && <p>{last.otherRoutineName ? t('Last time in {0}', last.otherRoutineName) : t('Last time')} {fmtDate(last.date)}: {last.sets.map(s => setLabel(entry.id, s, catalogue, last.target)).join(', ')}</p>}
      {why && <p>{t(...why)}</p>}
      {facts && <p>{facts}</p>}
    </div>
    <div className={'setlist' + (col3 ? ' three' : '')}>
      {entry.sets.map((s, i) => {
        const { warm, n, name } = setPlace(entry.sets, i)
        const badge = beyondTarget(milestone(i))
        const field = { entryIdx, sets: entry.sets, i, tap: send }
        const cols = [col1, col2, col3].filter(c => c != null)
        return <div key={s.id} className={'setline' + (s.done ? ' done' : '') + (i === firstOpen ? ' cur' : '')}>
          <button type="button" className="setline-n" aria-label={name} onClick={() => { close(); onPick(i) }}>{warm ? t('W{0}', n) : n}</button>
          <div className="setline-v">{cols.map(col => <span key={col.f}><SetNumber {...field} col={col} /><i>{col.unit}</i></span>)}</div>
          {warm && <button type="button" className="iconbtn bare" aria-label={t('Remove set')} disabled={entry.sets.length <= 1 || holding}
            onClick={() => send({ type: 'removeSet', entry: entryIdx, set: i })}><Icon name="xmark" /></button>}
          <Check checked={s.done} aria-label={t('Complete {0}', warm ? t('warm-up set {0}', n) : t('set {0}', n))}
            onChange={() => logChecked({
              view, set: i, onLog: () => send({ type: 'toggle', entry: entryIdx, set: i }),
              onWeight: value => send({ type: 'editSet', entry: entryIdx, set: i, field: 'weight', value }),
            })} />
          {badge && <output className="setline-badge neon" aria-label={t('Milestone: {0}', badge.label)}>{badge.label}</output>}
        </div>
      })}
    </div>
    <div className="pair sheet-foot">
      <div className="bigf-step narrow">
        <button type="button" aria-label={t('Remove set')} disabled={entry.sets.length <= 1 || holding} onClick={() => send({ type: 'removeSet', entry: entryIdx })}><Icon name="minus" /></button>
        <i>{t('sets')}</i>
        <button type="button" aria-label={t('Add set')} onClick={() => send({ type: 'addSet', entry: entryIdx })}><Icon name="plus" /></button>
      </div>
      <button type="button" className="textkey" aria-label={t('Add warm-up set')} onClick={() => send({ type: 'addWarmup', entry: entryIdx })}><Icon name="plus" />{t('Warm-up set')}</button>
    </div>
  </>
}

interface OverviewSheetProps {
  close: () => void
  send: Send
  onAdd: () => void
  onReorder: () => void
  onFinish: () => void
  onDiscard: () => void
}

export function OverviewSheet({ close, send, onAdd, onReorder, onFinish, onDiscard }: OverviewSheetProps) {
  const A = useStore(s => s.S.active)
  const catalogue = useCatalogue()
  const holding = useUI(s => !!s.work)
  const gone = !A
  useEffect(() => { if (gone) close() }, [gone, close])
  if (!A) return null
  const view = activeWorkoutView(A)
  const run = (fn: () => void) => () => { close(); fn() }
  return <>
    <div className="sheet-top"><h3>{A.name}</h3><span className="grey"><Elapsed start={A.start} /></span></div>
    <div className="lines">
      {view.steps.flatMap(step => step.entries.map((idx, k) => {
        const { done, total } = view.entryProgress[idx]
        const complete = total > 0 && done === total
        return <button key={A.entries[idx].id + idx} type="button" className={'line' + (idx === view.cur ? ' semi' : complete ? '' : ' off')}
          aria-current={idx === view.cur ? 'step' : undefined} onClick={run(() => send({ type: 'goTo', entry: idx }))}>
          <span className="nm">{catalogue.name(A.entries[idx].id)}{step.entries.length > 1 && k === 0 && <span className="sub">{t('Superset with the next one')}</span>}</span>
          {complete ? <span className="tick"><Icon name="check" aria-label={t('Done')} aria-hidden={false} /></span>
            : idx === view.cur || done > 0 ? <span className="neon semi">{t('{0} of {1}', fmtNum(done), fmtNum(total))}</span>
              : <span className="sm">{setCount(total)}</span>}
        </button>
      }))}
    </div>
    <div className="pair sheet-keys">
      <button type="button" className="textkey" disabled={holding || A.entries.length < 2} onClick={run(onReorder)}>{t('Reorder exercises')}</button>
      <button type="button" className="textkey red wk-discard" onClick={run(onDiscard)}>{t('Discard workout')}</button>
    </div>
    <div className="pair sheet-foot">
      <button type="button" className="textkey" onClick={run(onAdd)}><Icon name="plus" />{t('Add exercise')}</button>
      <Button variant="primary" className="fit" onClick={run(onFinish)}>{t('Finish workout')}</Button>
    </div>
  </>
}
