import { useStore } from '../store/useStore.ts'
import { SheetName } from '../components/ui.tsx'
import { useUI } from '../store/useUI.ts'
import { exCount, sentenceCase } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { nav } from '../platform/nav.ts'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { glyphOf } from '../lib/glyphs.ts'
import { exConfigSheet } from './exercise-config.tsx'
import { reportRefusal } from '../components/refusal.ts'
import type { CustomExercise, Target } from '../lib/types.ts'

interface AddToRoutineProps { ex: CustomExercise, close: () => void }

function AddToRoutine({ ex, close }: AddToRoutineProps) {
  const st = useStore(s => s.S)
  const pick = (rid: string) => {
    close()
    const isNew = rid === '_new'
    exConfigSheet(ex, { onSave: (cfg: Target) => {
      let targetRoutineId: string | undefined = rid
      let routineName: string | undefined = t('routine')
      if (isNew) {
        const createRes = reportRefusal(useStore.getState().actRoutine({ type: 'create' }))
        if (!createRes.ok) return
        if (createRes.result) {
          targetRoutineId = createRes.result.id
          routineName = createRes.result.name
        }
      } else {
        const r = st.routines.find(x => x.id === rid)
        if (r) routineName = r.name
      }
      const added = reportRefusal(useStore.getState().actRoutine({
        type: 'addExercise',
        routineId: targetRoutineId,
        exId: ex.id,
        target: cfg,
      }))
      if (!added.ok) return
      useUI.getState().toastSaved(t('“{0}” added to {1}', sentenceCase(ex.name), routineName))
      if (isNew && targetRoutineId) nav('/plan/r/' + targetRoutineId)
    }, routine: isNew ? null : st.routines.find(x => x.id === rid) })
  }
  return <>
    <SheetName>{t('Add “{0}”', ex.name)}</SheetName>
    <div className="sheet-sub">{t('Pick a routine. Sets, reps and weight come next.')}</div>
    <div className="lines">
      {st.routines.map(r => <button type="button" key={r.id} className="line" onClick={() => pick(r.id)}>
        <span className="lrow-i"><Icon name={glyphOf(r.icon, ICON_NAMES)} /></span>
        <span className="nm">{r.name}<span className="sub">{exCount(r.ex.length)}</span></span>
        {r.ex.some(e => e.id === ex.id) && <span className="sm">{t('Already in')}</span>}<Icon name="plus" />
      </button>)}
      <button type="button" className="line" onClick={() => pick('_new')}>
        <span className="lrow-i"><Icon name="sparkles" /></span>
        <span className="nm">{t('New routine')}<span className="sub">{t('Create one and start with this exercise')}</span></span><Icon name="plus" />
      </button>
    </div>
  </>
}
export const addToRoutineSheet = (ex: CustomExercise) => useUI.getState().openSheet(close => <AddToRoutine ex={ex} close={close} />)
