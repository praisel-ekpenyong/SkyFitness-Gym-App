import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { SheetName } from '../components/ui.tsx'
import { useUI } from '../store/useUI.ts'
import { activeWorkoutView } from '../lib/active-workout.ts'
import { t } from '../lib/i18n.ts'
import { Thumb } from '../components/Media.tsx'
import Icon from '../components/Icon.tsx'
import { slideRows } from '../components/slide-rows.ts'
import type { Entry } from '../lib/types.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'
import { sentenceCase } from '../lib/format.ts'

const NO_ENTRIES: Entry[] = []

function entryKeys(entries: Entry[]) {
  const seen = new Map<string, number>()
  return entries.map(entry => {
    const n = seen.get(entry.id) ?? 0
    seen.set(entry.id, n + 1)
    return `${entry.id}:${n}`
  })
}

interface ReorderExercisesSheetProps { close: () => void, send: (command: ActiveCommand) => unknown }

export function ReorderExercisesSheet({ close, send }: ReorderExercisesSheetProps) {
  const entries = useStore(s => s.S.active?.entries ?? NO_ENTRIES)
  const catalogue = useCatalogue()
  const view = activeWorkoutView({ entries })
  const supersets = view.steps.filter(s => s.entries.length > 1).map(s => s.entries)
  const supersetFirst = new Set(supersets.map(s => s[0]))
  const inSuperset = new Set(supersets.flat())
  const keys = entryKeys(entries)

  const move = (button: Element, idx: number, dir: -1 | 1) => {
    slideRows(button, () => { send({ type: 'moveExercise', entry: idx, dir }) })
  }
  const select = (idx: number) => {
    send({ type: 'goTo', entry: idx })
    close()
  }

  return <div>
    <div className="row between">
      <h3>{t('Reorder exercises')}</h3>
      <button className="iconbtn" onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button>
    </div>
    <div className="sheet-sub">{t('Move exercises up or down, or tap to jump.')}</div>
    <div className="lines">
      {entries.map((entry, idx) => {
        const ex = catalogue.getOrUnknown(entry.id)
        const { done, total } = view.entryProgress[idx]
        const facts = [supersetFirst.has(idx) && t('Superset'), total > 0 && t('{0} sets', done + '/' + total)].filter(Boolean).join(', ')
        return <div key={keys[idx]} className={'line ex-line' + (inSuperset.has(idx) ? ' paired' : '')}>
          <button type="button" className="pick" onClick={() => select(idx)}>
            <Thumb ex={ex} />
            <span className="nm">{sentenceCase(ex.name)}
              {facts && <span className="sub">{facts}</span>}
            </span>
          </button>
          <span className="rt-tools">
            <button type="button" className="iconbtn bare" aria-label={t('Move {0} up', ex.name)} disabled={idx === 0} onClick={e => move(e.currentTarget, idx, -1)}>
              <Icon name="chevronUp" />
            </button>
            <button type="button" className="iconbtn bare" aria-label={t('Move {0} down', ex.name)} disabled={idx === entries.length - 1} onClick={e => move(e.currentTarget, idx, 1)}>
              <Icon name="chevronDown" />
            </button>
          </span>
        </div>
      })}
    </div>
  </div>
}

interface ExerciseMenuSheetProps {
  close: () => void
  name: string
  restTime: string
  resting: boolean
  hasNote: boolean
  onNote: () => void
  onReplace: () => void
  onRest: () => void
  onPairPrev?: (() => void) | null
  onPairNext?: (() => void) | null
  onUnpair?: (() => void) | null
  onRemove: () => void
}

export function ExerciseMenuSheet({ close, name, restTime, resting, hasNote, onNote, onReplace, onRest, onPairPrev, onPairNext, onUnpair, onRemove }: ExerciseMenuSheetProps) {
  const holding = useUI(s => !!s.work)
  const run = (fn: () => void) => () => { close(); fn() }
  return <>
    <SheetName>{name}</SheetName>
    <div className="lines menu">
      <button type="button" className="line" onClick={run(onNote)}>{hasNote ? t('Edit note') : t('Add a note')}</button>
      <button type="button" className="line" disabled={holding} onClick={run(onReplace)}>{t('Replace exercise')}</button>
      <button type="button" className="line" disabled={holding || resting} onClick={run(onRest)}><span className="nm">{t('Start a rest')}</span><span className="sm">{restTime}</span></button>
      {onPairPrev && <button type="button" className="line" onClick={run(onPairPrev)}>{t('Superset with previous exercise')}</button>}
      {onPairNext && <button type="button" className="line" onClick={run(onPairNext)}>{t('Superset with next exercise')}</button>}
      {onUnpair && <button type="button" className="line" onClick={run(onUnpair)}>{t('Split superset')}</button>}
      <button type="button" className="line red" disabled={holding} onClick={run(onRemove)}>{t('Remove exercise')}</button>
    </div>
  </>
}
