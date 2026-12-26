import { useEffect, useRef, useState } from 'react'
import type { CSSProperties } from 'react'
import { useLocation, useNavigate, useParams } from 'react-router-dom'
import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { DAYN } from '../lib/dates.ts'
import { exLine, fmtLoad, sentenceCase } from '../lib/format.ts'
import { glyphOf } from '../lib/glyphs.ts'
import { routineLine } from '../lib/home.ts'
import { t } from '../lib/i18n.ts'
import { loadOfRoutine, rankOf } from '../lib/muscle-load.ts'
import { muscleName } from '../lib/muscles.ts'
import { headingEm, lineEm, NAME_MAX } from '../lib/name-fit.ts'
import { POLICIES_FOR } from '../lib/progression.ts'
import { isUntouched, routineView } from '../lib/routines.ts'
import { plannedMode } from '../lib/set-row.ts'
import { seedForReplacement } from '../lib/target-config.ts'
import { cameFrom, nav as gatedNav } from '../platform/nav.ts'
import { confirmSheet } from '../sheets/confirm.tsx'
import { exConfigSheet } from '../sheets/exercise-config.tsx'
import { exercisePicker } from '../sheets/exercise-picker.tsx'
import { replaceFlow } from '../sheets/replace-flow.ts'
import { glyphPicker } from '../sheets/routine.tsx'
import { weekSheet } from '../sheets/schedule.tsx'
import { startFlow } from '../sheets/session.tsx'
import BodyMap from '../components/BodyMap.tsx'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import Photo from '../components/Photo.tsx'
import { POLICY_DESC, POLICY_NAME } from '../components/prescription-presentation.ts'
import { reportRefusal } from '../components/refusal.ts'
import { slideRows } from '../components/slide-rows.ts'
import { Button, SelectRow } from '../components/ui.tsx'
import type { Profile, Routine } from '../lib/types.ts'

type Item = ReturnType<typeof routineView>['entries'][number]

function daysLine(S: Profile, id: string): string {
  const days = [1, 2, 3, 4, 5, 6, 0].filter(d => S.week[d] === id)
  if (days.length === 1) return t('{0}s', t(DAYN[days[0]]))
  return days.length ? days.map(d => t(DAYN[d]).slice(0, 3)).join(', ') : t('No day yet')
}

function deleteWarning(S: Profile, r: Routine): string {
  const days = [1, 2, 3, 4, 5, 6, 0].filter(d => S.week[d] === r.id).map(d => t(DAYN[d]))
  const last = days.at(-1)
  if (!last) return t('{0} will be removed. Workouts you’ve logged are kept.', r.name)
  if (days.length === 1) return t('{0} will be removed, and {1} becomes a rest day. Workouts you’ve logged are kept.', r.name, last)
  return t('{0} will be removed, and {1} become rest days. Workouts you’ve logged are kept.', r.name, t('{0} and {1}', days.slice(0, -1).join(', '), last))
}

function discardUntouched(id: string | undefined) {
  const { S, actRoutine } = useStore.getState()
  const r = S.routines.find(x => x.id === id)
  if (r && isUntouched(S, r)) reportRefusal(actRoutine({ type: 'delete', routineId: r.id }))
}

function useDiscardUntouched(id: string | undefined) {
  const open = useRef<string | undefined>(undefined)
  useEffect(() => {
    open.current = id
    return () => {
      open.current = undefined
      queueMicrotask(() => { if (open.current !== id) discardUntouched(id) })
    }
  }, [id])
}

const WIDEST_LINE = 14

interface NameFieldProps { routine: Routine }

function NameField({ routine }: NameFieldProps) {
  const actRoutine = useStore(s => s.actRoutine)
  const [name, setName] = useState(routine.name)
  const shown = name || t('Routine name')
  const lines = [1, 2].find(n => lineEm(shown, n) <= WIDEST_LINE) ?? 3
  const fit: CSSProperties & Record<'--em', number> = { '--em': headingEm(shown, lines) * 1.02 }
  return <div className="big big-open rename" style={fit} data-name={shown}>
    <textarea rows={1} autoCapitalize="words" enterKeyHint="done" value={name} maxLength={NAME_MAX} aria-label={t('Routine name')} placeholder={t('Routine name')}
      onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); e.currentTarget.blur() } }}
      onChange={e => {
        const typed = e.target.value.replace(/\s*\n\s*/g, ' ')
        setName(typed)
        reportRefusal(actRoutine({ type: 'rename', routineId: routine.id, name: typed.trim() || t('Routine') }))
      }} />
  </div>
}

interface ExerciseLineProps { S: Profile, r: Routine, item: Item, i: number, moving: boolean }

function ExerciseLine({ S, r, item, i, moving }: ExerciseLineProps) {
  const actRoutine = useStore(s => s.actRoutine)
  const catalogue = catalogueOfProfile(S)
  const ex = catalogue.getOrUnknown(item.id ?? '')
  const at = { routineId: r.id, index: i }
  const edit = () => exConfigSheet(ex, {
    existing: item.entry,
    onSave: cfg => reportRefusal(actRoutine({ type: 'replaceExercise', ...at, exId: ex.id, target: cfg })),
    onDelete: () => reportRefusal(actRoutine({ type: 'removeExercise', ...at })),
    routine: r,
    onReplace: () => replaceFlow({
      seed: newEx => seedForReplacement(S, newEx.id, r.id, item.sets, { entries: r.ex, index: i }),
      commit: (newEx, cfg) => reportRefusal(actRoutine({ type: 'replaceExercise', ...at, exId: newEx.id, target: cfg })),
      routine: r,
    }),
  })
  const move = (button: Element, dir: number) => {
    if (r.ex[i + dir]) slideRows(button, () => reportRefusal(actRoutine({ type: 'moveExercise', ...at, dir })))
  }
  const simple = plannedMode(item.entry, catalogue) === 'reps' && !!item.entry.weight
  const detail = exLine(item, S.unit, catalogue)
  return <div className={'line rt-line' + (item.inSuperset ? ' paired' : '')}>
    <button type="button" className="rt-open" aria-label={ex.name} onClick={edit}>
      <span className="nm">{sentenceCase(ex.name)}
        {item.isFirstInSuperset && <span className="sub">{t('Superset with next exercise')}</span>}
        {item.hasNote && <span className="sub clip">{item.notes}</span>}
      </span>
      {!moving && (simple
        ? <><span className="sm">{detail.split(' · ')[0]}</span><span className="amt">{fmtLoad(item.entry.weight ?? 0)}</span></>
        : <span className="sm">{detail}</span>)}
    </button>
    {moving && <span className="rt-tools">
      {i > 0 && <button type="button" className={'iconbtn bare' + (item.isLinkedPrev ? ' on-ss' : '')} aria-label={t('Superset with previous exercise')} aria-pressed={item.isLinkedPrev}
        onClick={() => reportRefusal(actRoutine({ type: 'toggleSuperset', routineId: r.id, index: i - 1 }))}><Icon name="link" /></button>}
      <button type="button" className="iconbtn bare" aria-label={t('Move up')} aria-disabled={i === 0} onClick={e => move(e.currentTarget, -1)}><Icon name="chevronUp" /></button>
      <button type="button" className="iconbtn bare" aria-label={t('Move down')} aria-disabled={i === r.ex.length - 1} onClick={e => move(e.currentTarget, 1)}><Icon name="chevronDown" /></button>
    </span>}
  </div>
}

export default function RoutineEdit() {
  const nav = useNavigate()
  const { id } = useParams()
  const back = cameFrom(useLocation().state, '/plan/routines')
  const S = useStore(s => s.S)
  const actRoutine = useStore(s => s.actRoutine)
  const [moving, setMoving] = useState(false)
  const r = S.routines.find(x => x.id === id)
  useDiscardUntouched(id)
  useEffect(() => { if (!r) gatedNav('/plan/routines', { replace: true }) }, [!!r])
  if (!r) return null

  const { entries } = routineView(r)
  const load = loadOfRoutine(r, catalogueOfProfile(S))
  const { worked } = rankOf(load)
  const add = () => exercisePicker(ex => exConfigSheet(ex, {
    onSave: cfg => reportRefusal(actRoutine({ type: 'addExercise', routineId: r.id, exId: ex.id, target: cfg })), routine: r,
  }))
  const remove = () => confirmSheet({
    title: t('Delete routine?'), message: deleteWarning(S, r), confirmText: t('Delete'), danger: true,
    onConfirm: () => reportRefusal(actRoutine({ type: 'delete', routineId: r.id })),
  })
  const pickIcon = () => glyphPicker(r.icon, icon => reportRefusal(actRoutine({ type: 'setGlyph', routineId: r.id, icon })))
  const menu = () => useUI.getState().openSheet(close => {
    const run = (fn: () => void) => () => { close(); fn() }
    return <>
      <h3>{r.name}</h3>
      <div className="lines menu">
        <button type="button" className="line" disabled={r.ex.length < 2} onClick={run(() => setMoving(true))}>{t('Reorder and superset')}</button>
        <button type="button" className="line" onClick={run(weekSheet)}>{t('Choose its days')}</button>
        <button type="button" className="line" onClick={run(pickIcon)}><span className="nm">{t('Pick an icon')}</span><Icon name={glyphOf(r.icon, ICON_NAMES)} /></button>
        <button type="button" className="line red" onClick={run(remove)}>{t('Delete routine')}</button>
      </div>
    </>
  })

  return <div className="pg open">
    <Photo name="pulldown" crop="routine" />
    <div className="ohead">
      <button type="button" className="iconbtn" onClick={() => { void nav(back) }} aria-label={t(back === '/plan/routines' ? 'Routines' : 'Back')}><Icon name="chevronDown" /></button>
      <span><h1 className="sr-only">{r.name}</h1></span>
      <button type="button" className="iconbtn" aria-label={t('More')} aria-haspopup="dialog" onClick={menu}><Icon name="dots" /></button>
    </div>
    <div className="open-head"><NameField key={r.id} routine={r} /></div>
    <div className="pair open-line">
      <span>{routineLine(S, r)}</span>
      <button type="button" className="linekey grey" onClick={weekSheet}>{daysLine(S, r.id)}</button>
    </div>
    <div className="lines">{entries.map((item, i) => <ExerciseLine key={item.rowId} S={S} r={r} item={item} i={i} moving={moving} />)}</div>
    {!entries.length && <p className="para">{t('Add your first exercise to use this routine.')}</p>}
    <div className="pair">
      {entries.length > 0 && <button type="button" className="textkey" onClick={add}><Icon name="plus" />{t('Add exercise')}</button>}
      {moving && <button type="button" className="textkey neon" onClick={() => setMoving(false)}>{t('Done moving')}</button>}
    </div>
    {entries.length > 0 && <section>
      <h2 className="subhead">{t('What it trains')}</h2>
      <BodyMap load={load} body={S.body} />
      <p className="para">{worked.map((m, i) => (i ? muscleName(m).toLowerCase() : sentenceCase(muscleName(m)))).join(', ')}</p>
    </section>}
    <div className="sect-b">
      <SelectRow title={t('Progression')} value={r.prog || 'linear'} onChange={v => reportRefusal(actRoutine({ type: 'setProgression', routineId: r.id, prog: v }))}
        options={POLICIES_FOR.reps.map(p => ({ value: p, label: t(POLICY_NAME[p]), subtitle: t(POLICY_DESC[p]) }))} />
    </div>
    <p className="para">{t('Applies to every exercise in this routine that does not set its own rule.')}</p>
    <div className="pinned">
      {!entries.length ? <Button className="go" onClick={add}>{t('Add exercise')}</Button>
        : S.active ? <Button className="go" onClick={() => { void nav('/workout') }}>{t('Resume workout')}</Button>
          : <Button className="go" onClick={() => startFlow(r.id)}>{t('Start workout')}</Button>}
    </div>
  </div>
}
