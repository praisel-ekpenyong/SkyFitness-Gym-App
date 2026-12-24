import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { routineReading } from '../lib/schedule.ts'
import { exCount } from '../lib/format.ts'
import { fmtDate, DAYN } from '../lib/dates.ts'
import { glyphOf } from '../lib/glyphs.ts'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { ChosenTick } from './choice.tsx'
import { t } from '../lib/i18n.ts'
import type { IconName } from '../components/Icon.tsx'
import type { Routine } from '../lib/types.ts'

const sayRoutineGone = () => useUI.getState().toast(t('That routine no longer exists'))

interface DayLineProps { icon: IconName, name: string, sub?: string, chosen?: boolean, onPick: () => void }

const DayLine = ({ icon, name, sub, chosen, onPick }: DayLineProps) => (
  <button type="button" className="line" aria-pressed={chosen} onClick={onPick}>
    <span className="lrow-i"><Icon name={icon} /></span>
    <span className="nm">{name}{sub && <span className="sub">{sub}</span>}</span>
    {chosen && <ChosenTick />}
  </button>
)

interface RoutineLinesProps { routines: Routine[], chosen: string | null | undefined, onPick: (id: string) => void }

const RoutineLines = ({ routines, chosen, onPick }: RoutineLinesProps) => routines.map(r => (
  <DayLine key={r.id} icon={glyphOf(r.icon, ICON_NAMES)} name={r.name} sub={exCount(r.ex.length)} chosen={chosen === r.id} onPick={() => onPick(r.id)} />
))

interface DayOverrideProps { iso: string, close: () => void }

function DayOverride({ iso, close }: DayOverrideProps) {
  const st = useStore(s => s.S)
  const { routine, weeklyRoutine, override } = routineReading(st, iso)
  const hasOvr = override !== null
  const changed = override?.applied ?? false
  const effId = routine?.id ?? null
  const set = (v: string) => {
    const { ok } = useStore.getState().actProfile({ type: 'setDayOverride', iso, value: v })
    close()
    if (!ok) { sayRoutineGone(); return }
    useUI.getState().toast(v === '' ? t('Back to weekly plan') : v === 'rest' ? t('{0} set to rest', fmtDate(iso)) : t('{0} planned for {1}', (st.routines.find(r => r.id === v) || {}).name, fmtDate(iso)))
  }
  return (
    <>
      <h3>{fmtDate(iso, true)}</h3>
      <div className="sheet-sub">
        {t('Weekly plan:')} {weeklyRoutine ? weeklyRoutine.name : t('Rest')}{changed && <span className="changed-day"> · {t('changed for this day')}</span>}
        <br />
        {t('Sick, missed a day or want a different session? Pick what to train instead.')}
      </div>
      <div className="lines">
        <RoutineLines routines={st.routines} chosen={effId} onPick={set} />
        <DayLine icon="moon" name={t('Rest / skip this day')} chosen={effId === null} onPick={() => set('rest')} />
        {hasOvr && <DayLine icon="reset" name={t('Back to weekly plan')} onPick={() => set('')} />}
      </div>
    </>
  )
}
export const dayOverrideSheet = (iso: string) => useUI.getState().openSheet(close => <DayOverride iso={iso} close={close} />)

interface DayAssignProps { day: number, close: () => void }

function DayAssign({ day, close }: DayAssignProps) {
  const st = useStore(s => s.S)
  const set = (v: string) => {
    const { ok } = useStore.getState().actProfile({ type: 'assignWeekday', day, value: v })
    close()
    if (!ok) sayRoutineGone()
  }
  return (
    <>
      <h3>{t('Every {0}', t(DAYN[day]))}</h3>
      <div className="sheet-sub">{t('To change one date only, tap that day on Today.')}</div>
      <div className="lines">
        <DayLine icon="moon" name={t('Rest day')} chosen={!st.week[day]} onPick={() => set('')} />
        <RoutineLines routines={st.routines} chosen={st.week[day]} onPick={set} />
      </div>
    </>
  )
}
export const dayAssignSheet = (day: number) => useUI.getState().openSheet(close => <DayAssign day={day} close={close} />)

function WeekSheet() {
  const st = useStore(s => s.S)
  return (
    <>
      <h3>{t('Every week')}</h3>
      <div className="lines">
        {[1, 2, 3, 4, 5, 6, 0].map(d => {
          const r = st.routines.find(x => x.id === st.week[d])
          return (
            <button key={d} type="button" className={'line' + (r ? '' : ' off')} aria-label={t('{0}: {1}', t(DAYN[d]), r ? r.name : t('Rest'))} onClick={() => dayAssignSheet(d)}>
              <span className="day">{t(DAYN[d]).slice(0, 3)}</span>
              <span className="nm">{r ? r.name : t('Rest')}</span>
              <Icon name="chevronRight" className="chev" />
            </button>
          )
        })}
      </div>
    </>
  )
}
export const weekSheet = () => useUI.getState().openSheet(() => <WeekSheet />)
