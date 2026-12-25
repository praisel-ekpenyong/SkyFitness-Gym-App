import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import { fmtDate } from '../lib/dates.ts'
import { exCount } from '../lib/format.ts'
import { glyphOf } from '../lib/glyphs.ts'
import { t } from '../lib/i18n.ts'
import Icon, { ICON_NAMES } from '../components/Icon.tsx'
import { ChosenTick } from './choice.tsx'
import { pastWorkoutSheet } from './past-workout.tsx'
import type { IconName } from '../components/Icon.tsx'
import type { Routine } from '../lib/types.ts'

interface DayLineProps { icon: IconName, name: string, sub?: string, chosen?: boolean, onPick: () => void }

export const DayLine = ({ icon, name, sub, chosen, onPick }: DayLineProps) => (
  <button type="button" className="line" aria-pressed={chosen} onClick={onPick}>
    <span className="lrow-i"><Icon name={icon} /></span>
    <span className="nm">{name}{sub && <span className="sub">{sub}</span>}</span>
    {chosen && <ChosenTick />}
  </button>
)

interface RoutineLinesProps { routines: Routine[], chosen: string | null | undefined, onPick: (id: string) => void }

export const RoutineLines = ({ routines, chosen, onPick }: RoutineLinesProps) => routines.map(r => (
  <DayLine key={r.id} icon={glyphOf(r.icon, ICON_NAMES)} name={r.name} sub={exCount(r.ex.length)} chosen={chosen === r.id} onPick={() => onPick(r.id)} />
))

interface TrainedLinesProps { iso: string, close: () => void }

export function TrainedLines({ iso, close }: TrainedLinesProps) {
  const routines = useStore(s => s.S.routines)
  const log = (id: string | null) => { close(); pastWorkoutSheet(iso, id) }
  return <>
    <RoutineLines routines={routines} chosen={undefined} onPick={log} />
    <DayLine icon="plus" name={t('Freestyle workout')} sub={t('Pick exercises as you go.')} onPick={() => log(null)} />
  </>
}

export const whatTrainedSheet = (iso: string) => useUI.getState().openSheet(close => <WhatTrained iso={iso} close={close} />)

function WhatTrained({ iso, close }: TrainedLinesProps) {
  return <>
    <h3>{fmtDate(iso, true)}</h3>
    <div className="sheet-sub">{t('What did you train?')}</div>
    <div className="lines"><TrainedLines iso={iso} close={close} /></div>
  </>
}
