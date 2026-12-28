import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { routineReading } from '../lib/schedule.ts'
import { dayReading, weekReading } from '../lib/week-reading.ts'
import { fmtDate, DAYN, parseDay, todayISO } from '../lib/dates.ts'
import Icon from '../components/Icon.tsx'
import { useToday } from '../components/use-today.ts'
import { nav } from '../platform/nav.ts'
import { confirmSheet } from './confirm.tsx'
import { DayLine, RoutineLines, TrainedLines, whatTrainedSheet } from './day-lines.tsx'
import { installFirst } from './install.tsx'
import { loadStarterPlan } from './plan-tools.tsx'
import { pastWorkoutSheet } from './past-workout.tsx'
import { startFlow } from './session.tsx'
import { t } from '../lib/i18n.ts'
import type { Profile, Routine } from '../lib/types.ts'
import type { Freed } from '../lib/week-reading.ts'

const sayRoutineGone = () => useUI.getState().toast(t('That routine no longer exists'), 'failed')

function planDay(iso: string, value: string) {
  const { actProfile, S } = useStore.getState()
  if (!actProfile({ type: 'setDayOverride', iso, value }).ok) { sayRoutineGone(); return }
  const routine = S.routines.find(r => r.id === value)
  useUI.getState().toastSaved(value === '' ? t('Back to week schedule') : routine ? t('{0} planned for {1}', routine.name, fmtDate(iso)) : t('{0} set to rest', fmtDate(iso)))
}

function seeExercises(routine: Routine) {
  const from = window.location.hash.slice(1) || '/home'
  nav('/plan/r/' + routine.id, { state: { from } })
}

function doToday(routine: Routine) {
  const iso = todayISO()
  const { S } = useStore.getState()
  const { today } = weekReading(S, iso)
  if (today.status === 'trained') { startFlow(routine.id); return }
  const plan = () => planDay(iso, routine.id)
  if (!today.routine || today.routine.id === routine.id) { plan(); return }
  confirmSheet({
    title: t('Do {0} today instead of {1}?', routine.name, today.routine.name), message: t('Only today changes.'),
    confirmText: t('Do it today'), onConfirm: plan,
  })
}

interface MissedDayProps { iso: string, routine: Routine, close: () => void }

function MissedDay({ iso, routine, close }: MissedDayProps) {
  const training = useStore(s => !!s.S.active)
  const then = (run: () => void) => () => { close(); run() }
  return (
    <>
      <h3>{fmtDate(iso, true)}</h3>
      <div className="sheet-sub">{t('You missed {0}.', routine.name)}</div>
      <div className="lines">
        <DayLine icon="check" name={t('I did it, log it')} onPick={then(() => pastWorkoutSheet(iso, routine.id))} />
        <DayLine icon="plus" name={t('I did something else')} onPick={then(() => whatTrainedSheet(iso))} />
        {!training && <DayLine icon="play" name={t('Do it today')} onPick={then(() => doToday(routine))} />}
        <DayLine icon="moon" name={t('Skip it')} onPick={then(() => planDay(iso, 'rest'))} />
        <DayLine icon="list" name={t('See exercises')} onPick={then(() => seeExercises(routine))} />
      </div>
    </>
  )
}

function NoRoutines({ iso, today, close }: { iso: string, today: string, close: () => void }) {
  const thenInstall = (run: () => void) => () => { close(); installFirst(run) }
  return <>
    <h3>{fmtDate(iso, true)}</h3>
    <div className="sheet-sub">{t('You have no routines yet. Once you do, you can pick one for this day.')}</div>
    <div className="lines">
      {iso === today && <DayLine icon="check" name={t('I trained, log it')} onPick={thenInstall(() => whatTrainedSheet(iso))} />}
      <DayLine icon="calendar" name={t('Load starter plan')} sub={t('Push / Pull / Legs, three days a week')} onPick={thenInstall(loadStarterPlan)} />
      <DayLine icon="plus" name={t('Build my own plan')} onPick={thenInstall(() => nav('/plan/routines'))} />
    </div>
  </>
}

function FreedReason({ freed: { routine, by, on }, past }: { freed: Freed, past: boolean }) {
  const day = t(DAYN[parseDay(on).getDay()])
  return <div className="sheet-sub">
    {by === 'trained' ? t('{0} is done. You trained it on {1}.', routine.name, day) : t('{0} moved to {1}.', routine.name, day)}
    <br />
    {past ? t('Trained anyway? Pick what you did.') : t('Want to train anyway? Pick what to do.')}
  </div>
}

interface DayOverrideProps { iso: string, close: () => void }

function DayOverride({ iso, close }: DayOverrideProps) {
  const st = useStore(s => s.S)
  const today = useToday()
  const { routine, weeklyRoutine, overridden: changed, missed, freed } = dayReading(st, iso, today)
  const hasOvr = routineReading(st, iso).override !== null
  const effId = routine?.id ?? null
  if (routine && missed) return <MissedDay iso={iso} routine={routine} close={close} />
  const past = iso < today
  const set = (v: string) => { close(); planDay(iso, v) }
  return (
    <>
      <h3>{fmtDate(iso, true)}</h3>
      {freed ? <FreedReason freed={freed} past={past} /> : past ? <div className="sheet-sub">{t('What did you train?')}</div> : <div className="sheet-sub">
        {t('Week schedule:')} {weeklyRoutine ? weeklyRoutine.name : t('Rest')}{changed && <span className="changed-day"> · {t('changed for this day')}</span>}
        <br />
        {t('Sick, missed a day or want a different workout? Pick what to train instead.')}
      </div>}
      <div className="lines">
        {iso === today && (routine
          ? <DayLine icon="check" name={t('I did it, log it')} onPick={() => { close(); pastWorkoutSheet(iso, routine.id) }} />
          : <DayLine icon="check" name={t('I trained, log it')} onPick={() => { close(); whatTrainedSheet(iso) }} />)}
        {routine && <DayLine icon="list" name={t('See exercises')} onPick={() => { close(); seeExercises(routine) }} />}
        {past ? <TrainedLines iso={iso} close={close} /> : <RoutineLines routines={st.routines} chosen={effId} onPick={set} />}
        <DayLine icon="moon" name={t('Rest / skip this day')} chosen={effId === null} onPick={freed ? close : () => set('rest')} />
        {hasOvr && <DayLine icon="reset" name={t('Back to week schedule')} onPick={() => set('')} />}
      </div>
    </>
  )
}

function DaySheet({ iso, close }: DayOverrideProps) {
  const planless = useStore(s => !s.S.routines.length)
  const today = useToday()
  return planless && iso >= today ? <NoRoutines iso={iso} today={today} close={close} /> : <DayOverride iso={iso} close={close} />
}
export const dayOverrideSheet = (iso: string) => useUI.getState().openSheet(close => <DaySheet iso={iso} close={close} />)

function keptSwap(S: Profile, day: number, value: string): string | null {
  const today = todayISO()
  const iso = weekReading(S, today).days.map(d => d.iso).find(d => parseDay(d).getDay() === day)
  if (!iso || iso < today) return null
  const { routine, override } = routineReading(S, iso)
  if (!override?.applied || (routine?.id ?? '') === value) return null
  const name = t(DAYN[day])
  const weekly = S.routines.find(r => r.id === value)?.name
  if (!weekly) return t('Every {0} is now a rest day. This {0} stays {1}.', name, routine?.name)
  if (!routine) return t('Every {0} is now {1}. This {0} stays a rest day.', name, weekly)
  return t('Every {0} is now {1}. This {0} stays {2}.', name, weekly, routine.name)
}

interface DayAssignProps { day: number, close: () => void }

function DayAssign({ day, close }: DayAssignProps) {
  const st = useStore(s => s.S)
  const set = (v: string) => {
    const { ok } = useStore.getState().actProfile({ type: 'assignWeekday', day, value: v })
    close()
    if (!ok) { sayRoutineGone(); return }
    const kept = keptSwap(useStore.getState().S, day, v)
    if (kept) useUI.getState().toastSaved(kept)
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
      <h3>{t('Week schedule')}</h3>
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
