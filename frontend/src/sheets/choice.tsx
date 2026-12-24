import type { ReactNode } from 'react'
import { useUI } from '../store/useUI.ts'
import Icon from '../components/Icon.tsx'
import { t } from '../lib/i18n.ts'

interface Choice<Value> { value: Value, label: ReactNode, note?: string, sub?: ReactNode }

export const ChosenTick = () => <span className="tick"><Icon name="check" aria-label={t('Chosen')} aria-hidden={false} /></span>

export function choiceSheet<Value extends string | number>(title: ReactNode, choices: readonly Choice<Value>[], value: Value, onPick: (value: Value) => void) {
  useUI.getState().openSheet(close => <>
    <h3>{title}</h3>
    <div className="lines">
      {choices.map(c => <button key={c.value} type="button" className="line" aria-pressed={c.value === value} onClick={() => { close(); onPick(c.value) }}>
        <span className="nm">{c.label}{c.sub && <span className="sub">{c.sub}</span>}</span>
        {c.note && <span className="sm">{c.note}</span>}
        {c.value === value && <ChosenTick />}
      </button>)}
    </div>
  </>)
}
