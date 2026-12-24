import { useStore } from '../store/useStore.ts'
import { useCatalogue } from '../store/useCatalogue.ts'
import { useUI } from '../store/useUI.ts'
import { activeWorkoutView } from '../lib/active-workout.ts'
import { t } from '../lib/i18n.ts'
import { Thumb } from '../components/Media.tsx'
import Icon from '../components/Icon.tsx'
import type { Entry } from '../lib/types.ts'
import type { ActiveCommand } from '../lib/active-workout.ts'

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

  const move = (idx: number, dir: -1 | 1) => {
    send({ type: 'moveExercise', entry: idx, dir })
  }
  const select = (idx: number) => {
    send({ type: 'goTo', entry: idx })
    close()
  }

  return <div>
    <div className="row between">
      <h3 className="flush">{t('Reorder exercises')}</h3>
      <button className="iconbtn" onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button>
    </div>
    <div className="sheet-sub">{t('Move exercises up or down, or tap to jump.')}</div>
    <div className="list">
      {entries.map((entry, idx) => {
        const ex = catalogue.getOrUnknown(entry.id)
        const { done, total } = view.entryProgress[idx]
        return <div key={keys[idx]}>
          {supersetFirst.has(idx) && <div className="ss-label"><Icon name="link" />{t('Superset')}</div>}
          <div className={'item' + (inSuperset.has(idx) ? ' in-ss' : '')}>
            <button type="button" className="item-jump" aria-label={ex.name} onClick={() => select(idx)}>
              <Thumb ex={ex} />
              <div className="grow">
                <div className="tt capitalize">{ex.name}</div>
                <div className="ss">{total ? t('{0} sets', done + '/' + total) : ''}</div>
              </div>
            </button>
            <div className="item-move">
              <button className="iconbtn" aria-label={t('Move {0} up', ex.name)} disabled={idx === 0} onClick={() => move(idx, -1)}>
                <Icon name="chevronUp" />
              </button>
              <button className="iconbtn" aria-label={t('Move {0} down', ex.name)} disabled={idx === entries.length - 1} onClick={() => move(idx, 1)}>
                <Icon name="chevronDown" />
              </button>
            </div>
          </div>
        </div>
      })}
    </div>
  </div>
}

interface WorkoutListSheetProps { close: () => void, send: (command: ActiveCommand) => unknown }

export function WorkoutListSheet({ close, send }: WorkoutListSheetProps) {
  const active = useStore(s => s.S.active)
  const catalogue = useCatalogue()
  if (!active) return null
  const view = activeWorkoutView(active)
  const here = view.step?.entries ?? []
  const keys = entryKeys(active.entries)
  return <div>
    <div className="row between">
      <h3 className="flush">{active.name}</h3>
      <button className="iconbtn" onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button>
    </div>
    <div className="wk-jump">
      {active.entries.map((entry, idx) => {
        const { done, total } = view.entryProgress[idx]
        const isDone = total > 0 && done === total
        return <button key={keys[idx]} type="button" className={'lrow tap' + (here.includes(idx) ? ' on' : '')} aria-current={here.includes(idx) ? 'step' : undefined}
          onClick={() => { send({ type: 'goTo', entry: idx }); close() }}>
          <span className="lrow-m"><span className="lrow-t capitalize">{catalogue.name(entry.id)}</span></span>
          <span className={'lrow-v' + (isDone ? ' is-done' : '')}>{done ? t('{0} of {1}', done, total) : t(total === 1 ? '{0} set' : '{0} sets', total)}</span>
        </button>
      })}
    </div>
  </div>
}

interface EditWorkoutSheetProps {
  close: () => void
  name: string
  count: number
  onReorder: () => void
  onReplace: () => void
  onPairPrev?: (() => void) | null
  onPairNext?: (() => void) | null
  onRemove: () => void
}

export function EditWorkoutSheet({ close, name, count, onReorder, onReplace, onPairPrev, onPairNext, onRemove }: EditWorkoutSheetProps) {
  const holding = useUI(s => !!s.work)
  const run = (fn: () => void) => () => { close(); fn() }
  return <div>
    <div className="row between">
      <h3 className="flush">{t('Edit workout')}</h3>
      <button className="iconbtn" onClick={close} aria-label={t('Close')}><Icon name="xmark" /></button>
    </div>
    <div className="sheet-sub capitalize">{name}</div>
    <div className="sect-b">
      <button className="lrow tap" disabled={holding || count < 2} onClick={run(onReorder)}>
        <span className="lrow-i"><Icon name="list" /></span><span className="lrow-m"><span className="lrow-t">{t('Reorder exercises')}</span></span>
      </button>
      <button className="lrow tap" disabled={holding} onClick={run(onReplace)}>
        <span className="lrow-i"><Icon name="shuffle" /></span><span className="lrow-m"><span className="lrow-t">{t('Replace exercise')}</span></span>
      </button>
      {onPairPrev && <button className="lrow tap" onClick={run(onPairPrev)}>
        <span className="lrow-i"><Icon name="link" /></span><span className="lrow-m"><span className="lrow-t">{t('Make superset with previous')}</span></span>
      </button>}
      {onPairNext && <button className="lrow tap" onClick={run(onPairNext)}>
        <span className="lrow-i"><Icon name="link" /></span><span className="lrow-m"><span className="lrow-t">{t('Make superset with next')}</span></span>
      </button>}
      <button className="lrow tap danger" disabled={holding} onClick={run(onRemove)}>
        <span className="lrow-i"><Icon name="trash" /></span><span className="lrow-m"><span className="lrow-t">{t('Remove exercise')}</span></span>
      </button>
    </div>
  </div>
}
