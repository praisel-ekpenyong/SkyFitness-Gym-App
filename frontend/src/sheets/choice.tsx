import { useUI } from '../store/useUI.ts'
import Icon from '../components/Icon.tsx'
import { t } from '../lib/i18n.ts'

interface Choice<Value> { value: Value, label: string, note?: string }

export function choiceSheet<Value extends string | number>(title: string, choices: readonly Choice<Value>[], value: Value, onPick: (value: Value) => void) {
  useUI.getState().openSheet(close => <>
    <h3>{title}</h3>
    <div className="lines">
      {choices.map(c => <button key={c.value} type="button" className="line" aria-pressed={c.value === value} onClick={() => { close(); onPick(c.value) }}>
        <span className="nm">{c.label}</span>
        {c.note && <span className="sm">{c.note}</span>}
        {c.value === value && <span className="tick"><Icon name="check" aria-label={t('Chosen')} aria-hidden={false} /></span>}
      </button>)}
    </div>
  </>)
}
