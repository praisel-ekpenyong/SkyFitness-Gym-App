import { useEffect, useMemo, useState } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { FILTER_MUSCLES, muscleName } from '../lib/muscles.ts'
import { BODY_GROUPS, inBodyGroup, queryCatalogue } from '../lib/catalogue-query.ts'
import { countUnit, fmtLoad, fmtNum, sentenceCase } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { best as bestOf } from '../lib/training-log.ts'
import { selectExerciseStats } from '../lib/stats-selectors.ts'
import { bestUnweighted } from '../lib/stats.ts'
import { exerciseDetailSheet } from '../sheets/exercise-detail.tsx'
import { customExSheet } from '../sheets/custom-exercise.tsx'
import ClosestNote from '../components/ClosestNote.tsx'
import Icon from '../components/Icon.tsx'
import { Thumb } from '../components/Media.tsx'
import { Heading, PageTabs } from '../components/PageTabs.tsx'
import Photo from '../components/Photo.tsx'
import { Button, SearchField } from '../components/ui.tsx'
import type { BodyGroup } from '../lib/catalogue-query.ts'
import type { CustomExercise, Profile } from '../lib/types.ts'

const PAGE = 40
const SCOPES = ['all', 'favorites', 'own'] as const
type Scope = typeof SCOPES[number]
const SCOPE_NAME: Record<Scope, string> = { all: 'All', favorites: 'Saved', own: 'Yours' }
const SEARCH_IN = { favorites: 'Search saved exercises', own: 'Search your exercises' }
const NO_MATCH: Record<Scope, string> = { all: 'Nothing matches “{0}”.', favorites: 'Nothing saved matches “{0}”.', own: 'None of your exercises match “{0}”.' }

interface ChipsProps { steady?: boolean, label: string, any: string, options: string[], value: string, name: (option: string) => string, onPick: (option: string) => void }

function Chips({ steady = false, label, any, options, value, name, onPick }: ChipsProps) {
  const some = options.length > 1
  if (!some && !steady) return null
  return <div className={'chips' + (some ? '' : ' chips-gap')} role="group" aria-label={label}>
    {some && ['', ...options].map(o => <button key={o} type="button" className={'chip nocap' + (value === o ? ' on' : '')} aria-pressed={value === o} onClick={() => onPick(o)}>{o ? name(o) : any}</button>)}
  </div>
}

type FoundRow = ReturnType<typeof queryCatalogue>['rows'][number]
interface ExerciseLineProps { S: Profile, row: FoundRow, now: number }

function ExerciseLine({ S, row, now }: ExerciseLineProps) {
  const { exercise: e, favorite, primaryMuscle, secondaryMatch, usageCount } = row
  const best = bestOf(S, e.id)
  const other = best > 0 || !usageCount ? null : bestUnweighted(selectExerciseStats(S, e.id, { now }))
  const main = (primaryMuscle && muscleName(primaryMuscle)) || e.tg || e.bodyPart
  return <button type="button" className="line ex-line" aria-label={e.name} onClick={() => exerciseDetailSheet(e)}>
    <Thumb ex={e} />
    <span className="nm">{sentenceCase(e.name)}<span className="sub">{[sentenceCase(t(main)), secondaryMatch && t('also {0}', muscleName(secondaryMatch).toLowerCase())].filter(Boolean).join(', ')}</span></span>
    {favorite && <Icon name="starFill" className="saved" aria-label={t('Saved')} aria-hidden={false} />}
    {best > 0 && <span className="amt">{fmtLoad(best)}</span>}
    {other && <span className="amt">{fmtNum(other.value)}<i>{countUnit(other.value, other.unit)}</i></span>}
  </button>
}

const titleOf = (scope: Scope, group: string | null, q: string) => {
  if (group) return t(group)
  if (q) return t('Results')
  return t(scope === 'all' ? 'Exercises' : SCOPE_NAME[scope])
}

const emptyText = (scope: Scope, q: string, muscle: string) => {
  if (q) return t(NO_MATCH[scope], q)
  if (muscle) return t(scope === 'own' ? 'None of your exercises train {0}.' : 'Nothing saved for {0}.', muscleName(muscle).toLowerCase())
  return scope === 'own' ? t('Exercises you make yourself live here.') : t('Tap the star on an exercise to save it here.')
}

const searchHint = (scope: Scope, group: string | null, inPool: number) => {
  if (scope !== 'all') return t(SEARCH_IN[scope])
  return group ? t('Search {0}', fmtNum(inPool)) : t('Search all {0}', fmtNum(inPool))
}

interface AfterLinesProps { scope: Scope, q: string, muscle: string, found: number, onWiden: () => void, onClear: () => void, onCreate: () => void }

function AfterLines({ scope, q, muscle, found, onWiden, onClear, onCreate }: AfterLinesProps) {
  const canClear = !!muscle && found === 0
  const canWiden = scope !== 'all' && !!q && found === 0 && !canClear
  const canCreate = scope === 'own' || (found === 0 && !canWiden && !canClear)
  return <>
    {found === 0 && <p className="para">{emptyText(scope, q, muscle)}</p>}
    {canClear && <Button className="tall list-head" onClick={onClear}>{t('Show all muscles')}</Button>}
    {canWiden && <Button className="tall list-head" onClick={onWiden}>{t('Search all exercises')}</Button>}
    {canCreate && <Button className="go list-head" onClick={onCreate}>{t('Create exercise')}</Button>}
  </>
}

const musclesIn = (S: Profile, group: BodyGroup | null) => (group
  ? FILTER_MUSCLES.filter(m => queryCatalogue({ profile: S, scope: { kind: 'muscle', muscle: m, group } }).rows.some(row => !row.secondaryMatch))
  : FILTER_MUSCLES)

function CreateLine({ onCreate }: { onCreate: () => void }) {
  return <button type="button" className="line" onClick={onCreate}><span className="nm">{t('Create your own exercise')}</span><Icon name="plus" /></button>
}

interface GroupsProps { pool: CustomExercise[], onPick: (group: string) => void, onCreate: () => void }

function Groups({ pool, onPick, onCreate }: GroupsProps) {
  return <div className="lines">
    {BODY_GROUPS.map(g => <button key={g} type="button" className="line" onClick={() => onPick(g)}>
      <span className="nm">{t(g)}</span><span className="amt">{fmtNum(pool.filter(ex => inBodyGroup(ex, g)).length)}</span>
    </button>)}
    <CreateLine onCreate={onCreate} />
  </div>
}

function useSearchText() {
  const nav = useNavigate()
  const state: unknown = useLocation().state
  const [params, setParams] = useSearchParams()
  const [q, setQ] = useState('')
  const searching = params.has('find')
  const [wasSearching, setWasSearching] = useState(searching)
  if (searching !== wasSearching) {
    setWasSearching(searching)
    if (!searching) setQ('')
  }
  const type = (text: string) => {
    setQ(text)
    if (text && !q && !searching) setParams(now => { now.set('find', '1'); return now }, { state: { typedHere: true } })
  }
  const clear = () => {
    if (searching && !!state && typeof state === 'object' && 'typedHere' in state) void nav(-1)
    else setQ('')
  }
  return { q, searching, params, setParams, type, clear }
}

interface BackToGroupsProps { onReplace: () => void }

function BackToGroups({ onReplace }: BackToGroupsProps) {
  const nav = useNavigate()
  const state: unknown = useLocation().state
  const back = () => {
    if (!!state && typeof state === 'object' && 'fromGroups' in state) void nav(-1)
    else onReplace()
  }
  return <button type="button" className="linekey grey groups-key" onClick={back}><Icon name="chevronLeft" />{t('All exercises')}</button>
}

export default function Library() {
  const [now] = useState(() => Date.now())
  const S = useStore(s => s.S)
  const { q, searching, params, setParams, type, clear } = useSearchText()
  const scope = SCOPES.find(s => s === params.get('show')) ?? 'all'
  const group = BODY_GROUPS.find(g => g === params.get('group')) ?? null
  const place = scope + (group ?? '')
  const [picked, setPicked] = useState({ place, muscle: '', eq: '', shown: PAGE })
  const { muscle, eq, shown } = picked.place === place ? picked : { muscle: '', eq: '', shown: PAGE }
  const pick = (patch: Partial<typeof picked>) => setPicked({ place, muscle, eq, shown: PAGE, ...patch })
  useEffect(() => { window.scrollTo(0, 0) }, [place, searching])

  const everything = useMemo(() => queryCatalogue({ profile: S }).rows.map(row => row.exercise), [S])
  const pool = group ? everything.filter(ex => inBodyGroup(ex, group)) : everything
  const muscles = useMemo(() => musclesIn(S, group), [S, group])
  const { rows, closest, equipmentOptions, effectiveEquipment, favoriteCount } = useMemo(() => queryCatalogue({
    profile: S, scope: { kind: scope, group, muscle }, search: q, equipment: eq, searchAttribution: scope !== 'favorites', ownFirst: true,
  }), [S, scope, group, muscle, q, eq])

  const browsing = scope === 'all' && !group && !q
  const create = () => customExSheet(null, ex => exerciseDetailSheet(ex), q.trim())
  const kept = { all: true, favorites: favoriteCount > 0, own: everything.some(ex => ex.custom) }[scope]

  return <div className={'pg search-page' + (browsing ? '' : ' finding')}>
    <Photo name="pullup" crop="exercises" />
    <PageTabs label={t('Exercises')} tabs={SCOPES.map(s => ({ label: t(SCOPE_NAME[s]), on: s === scope, onPick: () => setParams(s === 'all' ? {} : { show: s }) }))} />
    {group && <BackToGroups onReplace={() => setParams({}, { replace: true })} />}
    <div className="ex-head"><Heading>{titleOf(scope, group, q)}</Heading></div>
    <SearchField placeholder={searchHint(scope, group, pool.length)} aria-label={t('Search exercises')}
      value={q} onChange={e => { type(e.target.value); pick({}) }} onClear={() => { clear(); pick({}) }} />
    {browsing ? <Groups pool={everything} onPick={g => setParams({ group: g }, { state: { fromGroups: true } })} onCreate={create} /> : <>
      {kept && <div className="filters">
        <Chips label={t('Muscle')} any={t('All muscles')} options={muscles} value={muscle} name={m => sentenceCase(muscleName(m))} onPick={m => pick({ muscle: m, eq: '' })} />
        <Chips steady={!!q} label={t('Equipment')} any={t('Any equipment')} options={equipmentOptions} value={effectiveEquipment} name={x => sentenceCase(t(x))} onPick={x => pick({ eq: x })} />
      </div>}
      <ClosestNote on={closest} />
      <div className="lines">{closest && <CreateLine onCreate={create} />}{rows.slice(0, shown).map(row => <ExerciseLine key={row.exercise.id} S={S} row={row} now={now} />)}</div>
      {rows.length > shown && <Button className="tall list-head" onClick={() => pick({ shown: shown + PAGE })}>{t('Show more')}</Button>}
      <AfterLines scope={scope} q={q} muscle={kept ? muscle : ''} found={rows.length} onWiden={() => setParams({ find: '1' })} onClear={() => pick({ muscle: '' })} onCreate={create} />
    </>}
  </div>
}