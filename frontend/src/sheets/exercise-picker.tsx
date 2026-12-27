import { useState } from 'react'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { fmtNum, sentenceCase } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { Thumb } from '../components/Media.tsx'
import ClosestNote from '../components/ClosestNote.tsx'
import Icon from '../components/Icon.tsx'
import { Button, SearchField } from '../components/ui.tsx'
import { FILTER_MUSCLES, muscleName } from '../lib/muscles.ts'
import { queryCatalogue } from '../lib/catalogue-query.ts'
import { customExSheet } from './custom-exercise.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { CustomExercise } from '../lib/types.ts'

type FoundRow = ReturnType<typeof queryCatalogue>['rows'][number]
interface PickLineProps { row: FoundRow, onPick: (ex: CustomExercise) => void }

function PickLine({ row, onPick }: PickLineProps) {
  const { exercise: e, favorite, primaryMuscle, secondaryMatch } = row
  const main = (primaryMuscle && muscleName(primaryMuscle)) || e.tg || e.bodyPart
  return <div className="line ex-line">
    <button type="button" className="pick" aria-label={e.name} onClick={() => onPick(e)}>
      <Thumb ex={e} />
      <span className="nm">{sentenceCase(e.name)}<span className="sub">{[sentenceCase(t(main)), e.eq && t(e.eq), secondaryMatch && t('also {0}', muscleName(secondaryMatch).toLowerCase())].filter(Boolean).join(', ')}</span></span>
    </button>
    <button type="button" className={'iconbtn bare' + (favorite ? ' saved' : '')} aria-label={favorite ? t('Unsave exercise') : t('Save exercise')}
      onClick={() => reportRefusal(useStore.getState().actProfile({ type: 'toggleFavorite', id: e.id }))}><Icon name={favorite ? 'starFill' : 'star'} /></button>
  </div>
}

interface EquipmentChipsProps { options: string[], value: string, steady: boolean, onPick: (eq: string) => void }

function EquipmentChips({ options, value, steady, onPick }: EquipmentChipsProps) {
  const some = options.length > 1
  if (!some && !steady) return null
  return <fieldset className={'chips picker-chips' + (some ? '' : ' chips-gap')} aria-label={t('Equipment')}>
    {some && ['', ...options].map(x => <button key={x} className={'chip nocap' + (value === x ? ' on' : '')} aria-pressed={value === x} onClick={() => onPick(x)}>{x ? sentenceCase(t(x)) : t('Any equipment')}</button>)}
  </fieldset>
}

interface ExercisePickerProps { onPick: (ex: CustomExercise) => void }

export function ExercisePicker({ onPick }: ExercisePickerProps) {
  const st = useStore(s => s.S)
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [eq, setEq] = useState('')
  const [shown, setShown] = useState(50)
  const isFavFilter = filter === 'favorites'
  const isChosenFilter = filter === '★'
  const scope = isFavFilter
    ? { kind: 'favorites' }
    : isChosenFilter ? { kind: 'chosen' }
      : filter ? { kind: 'muscle', muscle: filter } : { kind: 'all' }
  const { rows, equipmentOptions: eqOpts, effectiveEquipment: eqOn, favoriteCount: favCount, chosenCount, catalogueCount, closest } = queryCatalogue({
    profile: st,
    scope,
    search: q,
    equipment: eq,
    ownFirst: true,
  })
  const f = rows
  return <>
    <h3>{t('Add exercise')}</h3>
    <SearchField
      placeholder={t('Search {0} exercises…', fmtNum(catalogueCount))}
      aria-label={t('Search exercises')}
      value={q}
      onChange={e => { setQ(e.target.value); setShown(50) }}
      onClear={() => { setQ(''); setShown(50) }}
    />
    <div className="chips picker-chips">
      {(favCount > 0 || filter === 'favorites') && <button className={'chip chip-i' + (filter === 'favorites' ? ' on' : '')} aria-pressed={filter === 'favorites'} onClick={() => { setFilter('favorites'); setEq(''); setShown(50) }}><Icon name="starFill" />{t('Saved')} ({fmtNum(favCount)})</button>}
      {(chosenCount > 0 || filter === '★') && <button className={'chip chip-i' + (filter === '★' ? ' on' : '')} aria-pressed={filter === '★'} onClick={() => { setFilter('★'); setEq(''); setShown(50) }}><Icon name="check" />{t('Used')} ({fmtNum(chosenCount)})</button>}
      <button className={'chip nocap' + (!filter ? ' on' : '')} aria-pressed={!filter} onClick={() => { setFilter(''); setEq(''); setShown(50) }}>{t('All')}</button>
      {FILTER_MUSCLES.map(m => <button key={m} className={'chip nocap' + (filter === m ? ' on' : '')} aria-pressed={filter === m} onClick={() => { setFilter(m); setEq(''); setShown(50) }}>{sentenceCase(muscleName(m))}</button>)}
    </div>
    <EquipmentChips options={eqOpts} value={eqOn} steady={!!q} onPick={x => { setEq(x); setShown(50) }} />
    <div className="lines">
      {filter !== '★' && <button type="button" className="line" onClick={() => customExSheet(null, ex => onPick(ex), q.trim())}>
        <span className="nm">{t('Create your own exercise')}</span><Icon name="plus" />
      </button>}
      <ClosestNote on={closest} />
      {f.slice(0, shown).map(row => <PickLine key={row.exercise.id} row={row} onPick={onPick} />)}
      {f.length === 0 && filter === 'favorites' && favCount === 0 && <div className="empty">{t('Tap the star on an exercise to save it here.')}</div>}
      {f.length === 0 && filter === '★' && chosenCount === 0 && <div className="empty">{t('Nothing used yet. Exercises in your routines and workouts show up here.')}</div>}
      {f.length === 0 && (filter !== 'favorites' || favCount > 0) && (filter !== '★' || chosenCount > 0) && <div className="empty"><div className="ico"><Icon name="magnifier" /></div>{t('No match')}</div>}
    </div>
    {f.length > shown && <><div className="gap8" /><Button onClick={() => setShown(s => s + 50)}>{t('Show more')}</Button></>}
  </>
}
export const exercisePicker = (onPick: ExercisePickerProps['onPick']) => useUI.getState().openSheet(() => <ExercisePicker onPick={onPick} />)
