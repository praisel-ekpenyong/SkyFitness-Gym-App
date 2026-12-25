import type { CSSProperties, ReactNode } from 'react'
import { activeEntriesView } from '../lib/active-workout.ts'
import { capEffort, floorEffort, stepEffort } from '../lib/effort.ts'
import { fmtNum } from '../lib/format.ts'
import { t } from '../lib/i18n.ts'
import { lineEm } from '../lib/name-fit.ts'
import { isWarmupRow } from '../lib/set-row.ts'
import Icon from './Icon.tsx'
import { NumberField } from './ui.tsx'
import type { ActiveCommand } from '../lib/active-workout.ts'
import type { SetRow } from '../lib/types.ts'

export type EntryView = ReturnType<typeof activeEntriesView>[number]
export type Column = EntryView['columns']['col1']
type Tap = (command: ActiveCommand) => unknown

export function setPlace(sets: SetRow[], i: number): { warm: boolean, n: number, total: number, name: string } {
  const warm = isWarmupRow(sets[i])
  const n = sets.slice(0, i + 1).filter(x => isWarmupRow(x) === warm).length
  const total = sets.filter(x => isWarmupRow(x) === warm).length
  return { warm, n, total, name: warm ? t('Warm-up set {0}', n) : t('Set {0} of {1}', n, total) }
}

interface SetFieldProps { entryIdx: number, sets: SetRow[], i: number, col: Column, tap: Tap }

function useField({ entryIdx, sets, i, col, tap }: SetFieldProps) {
  const place = setPlace(sets, i)
  const value = sets[i][col.f]
  const label = t('{0} {1}', place.warm ? place.name : t('Set {0}', place.n), col.hd)
  const write = (v: number | null) => tap({ type: 'editSet', entry: entryIdx, set: i, field: col.f, value: v })
  const bump = (dir: -1 | 1) => write(col.eff
    ? stepEffort(col.eff, value, dir)
    : Math.max(0, Math.round(((value || 0) + dir * col.step) * 100) / 100))
  const settle = () => {
    if (!col.eff) return
    const v = floorEffort(col.eff, value)
    if (v != null && v !== value) write(v)
  }
  const change = (v: number | null) => write(col.eff ? capEffort(col.eff, v) : v)
  return { value, label, bump, settle, change }
}

interface FitNumberProps { value: number | null | undefined, children: ReactNode }

export function FitNumber({ value, children }: FitNumberProps) {
  const fit: CSSProperties & Record<'--em', number> = { '--em': lineEm(value == null ? '-' : fmtNum(value)) }
  return <span className="numfit" style={fit}>{children}</span>
}

export function SetNumber(props: SetFieldProps) {
  const { col } = props
  const { value, label, settle, change } = useField(props)
  return <FitNumber value={value}><NumberField decimal={col.dec} nullable={col.opt} value={value ?? ''} aria-label={label}
    placeholder={col.opt ? '—' : undefined} onChange={change} onBlur={settle} /></FitNumber>
}

export function BigField(props: SetFieldProps & { slim?: boolean }) {
  const { label, bump } = useField(props)
  const buttons = (dir: -1 | 1) => <button type="button" aria-label={t(dir < 0 ? 'Decrease {0}' : 'Increase {0}', label)} onClick={() => bump(dir)}>
    <Icon name={dir < 0 ? 'minus' : 'plus'} />
  </button>
  if (props.slim) return <div className="bigf slim"><div className="bigf-step">
    {buttons(-1)}<span className="bigf-mid"><SetNumber {...props} /><i>{props.col.unit}</i></span>{buttons(1)}
  </div></div>
  return <div className="bigf">
    <SetNumber {...props} />
    <div className="bigf-step">{buttons(-1)}<i>{props.col.unit}</i>{buttons(1)}</div>
  </div>
}
