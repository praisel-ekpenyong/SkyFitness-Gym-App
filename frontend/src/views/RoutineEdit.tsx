import { useNavigate, useParams } from 'react-router-dom'
import { useEffect } from 'react'
import { useStore } from '../store/useStore.ts'
import { catalogueOfProfile } from '../lib/catalogue.ts'
import { exLine } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { routineView } from '../lib/routines.ts'
import { Thumb } from '../components/Media.tsx'
import { glyphPicker } from '../sheets/routine.tsx'
import { exercisePicker } from '../sheets/exercise-picker.tsx'
import { exConfigSheet } from '../sheets/exercise-config.tsx'
import { replaceFlow } from '../sheets/replace-flow.ts'
import { confirmSheet } from '../sheets/confirm.tsx'
import { nav as gatedNav } from '../platform/nav.ts'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { glyphOf } from '../lib/glyphs.ts'
import { Button, SelectRow } from '../components/ui.tsx'
import { POLICIES_FOR } from '../lib/progression.ts'
import { POLICY_NAME, POLICY_DESC } from '../components/prescription-presentation.ts'
import BodyMap from '../components/BodyMap.tsx'
import { muscleName } from '../lib/muscles.ts'
import { loadOfRoutine, rankOf } from '../lib/muscle-load.ts'
import { seedForReplacement } from '../lib/target-config.ts'
import { reportRefusal } from '../components/refusal.ts'

export default function RoutineEdit() {
  const nav = useNavigate()
  const { id } = useParams()
  const S = useStore(s => s.S)
  const actRoutine = useStore(s => s.actRoutine)
  const r = S.routines.find(x => x.id === id)
  useEffect(() => { if (!r) gatedNav('/plan', { replace: true }) }, [!!r])
  if (!r) return null

  const move = (i: number, dir: number) => {
    if (r.ex[i + dir]) reportRefusal(actRoutine({ type: 'moveExercise', routineId: id, index: i, dir }))
  }
  const toggleLink = (i: number) => reportRefusal(actRoutine({ type: 'toggleSuperset', routineId: id, index: i - 1 }))

  const view = routineView(r)
  const catalogue = catalogueOfProfile(S)

  return <div className="narrow routine-edit">
    <h1 className="sr-only">{r.name}</h1>
    <div className="hdr hdr-back">
      <button className="iconbtn" onClick={() => nav('/plan')} aria-label={t('Plan')}><Icon name="chevronLeft" /></button>
      <div className="grow">
        <input className="input rt-title d" defaultValue={r.name} aria-label={t('Routine name')} placeholder={t('Routine name')}
          onChange={e => reportRefusal(actRoutine({ type: 'rename', routineId: id, name: e.target.value.trim() || t('Routine') }))} />
      </div>
      <button className="btn sm plain hdr-act" aria-label={t('Pick an icon')} onClick={() => glyphPicker(r.icon, g => reportRefusal(actRoutine({ type: 'setGlyph', routineId: id, icon: g })))}><Icon name={glyphOf(r.icon, ICON_NAMES)} />{t('Icon')}</button>
    </div>

    {view.entries.length > 0 && (() => {
      const load = loadOfRoutine(r, catalogue)
      const { worked } = rankOf(load)
      return <section className="card rt-cover">
        <div className="rt-cover-text">
          <h2>{t('What this session hits')}</h2>
          <div className="mchips">
            {worked.slice(0, 6).map(m => <span key={m} className="mchip">{muscleName(m)}</span>)}
          </div>
        </div>
        <BodyMap load={load} body={S.body} />
      </section>
    })()}

    <div className="sect-b rt-prog">
      <SelectRow icon="chartLine" title={t('Progression')} sheetTitle={t('Progression')}
        value={r.prog || 'linear'} onChange={v => reportRefusal(actRoutine({ type: 'setProgression', routineId: id, prog: v }))}
        options={POLICIES_FOR.reps.map(p => ({ value: p, label: t(POLICY_NAME[p]), subtitle: t(POLICY_DESC[p]) }))} />
    </div>
    <div className="small dim rt-prog-note">
      {t('Applies to every exercise in this routine that does not set its own rule.')}
    </div>

    {view.entries.length ? <div className="list">{view.entries.map((item, i) => {
      const ex = catalogue.getOrUnknown(item.id ?? '')
      return <div key={item.rowId}>
        {item.isFirstInSuperset && <div className="ss-label"><Icon name="link" />{t('Superset')}</div>}
        <div className={'item rt-ex' + (item.inSuperset ? ' in-ss' : '')}>
          <Thumb ex={ex} />
          <div className="grow">
            <div className="tt capitalize">
              <button type="button" className="rt-open" onClick={() => exConfigSheet(ex, {
                existing: item.entry,
                onSave: cfg => reportRefusal(actRoutine({ type: 'replaceExercise', routineId: id, index: i, exId: ex.id, target: cfg })),
                onDelete: () => reportRefusal(actRoutine({ type: 'removeExercise', routineId: id, index: i })),
                routine: r,
                onReplace: () => replaceFlow({
                  seed: newEx => seedForReplacement(S, newEx.id, id, item.sets, { entries: r.ex, index: i }),
                  commit: (newEx, cfg) => reportRefusal(actRoutine({ type: 'replaceExercise', routineId: id, index: i, exId: newEx.id, target: cfg })),
                  routine: r,
                }),
              })}>{ex.name}</button>
            </div>
            <div className="ss">{exLine(item, S.unit, catalogue)}</div>
            {item.hasNote && <div className="small dim rt-note"><Icon name="clipboard" size={13} /><span>{item.notes}</span></div>}
          </div>
          <div className="rt-tools">
            {i > 0 && <button className={'rt-link' + (item.isLinkedPrev ? ' on-ss' : '')} aria-label={t('Superset with exercise above')} aria-pressed={item.isLinkedPrev} onClick={() => toggleLink(i)}><Icon name="link" /><span>{t('Superset with above')}</span></button>}
            <button className="iconbtn bare" aria-label={t('Move up')} onClick={() => move(i, -1)}><Icon name="chevronUp" /></button>
            <button className="iconbtn bare" aria-label={t('Move down')} onClick={() => move(i, 1)}><Icon name="chevronDown" /></button>
          </div>
        </div>
      </div>
    })}</div> : <div className="empty"><div className="ico"><Icon name="dumbbell" /></div>{t('No exercises yet — add your first one.')}</div>}

    <Button variant="primary" onClick={() => exercisePicker(ex => exConfigSheet(ex, { onSave: cfg => reportRefusal(actRoutine({ type: 'addExercise', routineId: id, exId: ex.id, target: cfg })), routine: r }))} icon="plus">{t('Add exercise')}</Button>
    <Button variant="ghost" className="rt-delete" onClick={() => confirmSheet({
      title: t('Delete routine?'), message: t('“{0}” and its exercises will be removed.', r.name), confirmText: t('Delete'), danger: true,
      onConfirm: () => reportRefusal(actRoutine({ type: 'delete', routineId: id }))
    })}>{t('Delete')}</Button>
  </div>
}
