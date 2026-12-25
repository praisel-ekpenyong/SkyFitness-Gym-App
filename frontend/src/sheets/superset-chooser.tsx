import { useStore } from '../store/useStore.ts'
import { useUI } from '../store/useUI.ts'
import Icon from '../components/Icon.tsx'
import type { Catalogue } from '../lib/catalogue.ts'
import { sentenceCase } from '../lib/format.ts'

interface SupersetEntryChooserOptions {
  title: string
  prompt: string
  entryIndices: number[]
  catalogue: Catalogue
  onPick: (idx: number) => void
}
interface SupersetEntryChooserProps extends SupersetEntryChooserOptions { close: () => void }

function SupersetEntryChooser({ title, prompt, entryIndices, catalogue, onPick, close }: SupersetEntryChooserProps) {
  const A = useStore(s => s.S.active)
  const pick = (idx: number) => { close(); onPick(idx) }
  return <>
    <h3>{title}</h3>
    <div className="sheet-sub">{prompt}</div>
    <div className="lines">
      {entryIndices.map(idx => <button type="button" key={idx} className="line" onClick={() => pick(idx)}>
        <span className="nm">{sentenceCase(catalogue.name(A?.entries[idx]?.id))}</span>
        <Icon name="chevronRight" className="chev" />
      </button>)}
    </div>
  </>
}

export const supersetEntryChooser = ({ title, prompt, entryIndices, catalogue, onPick }: SupersetEntryChooserOptions) => {
  const render = (close: () => void) => <SupersetEntryChooser close={close} title={title} prompt={prompt}
    entryIndices={entryIndices} catalogue={catalogue} onPick={onPick} />
  return useUI.getState().openSheet(render, { label: title })
}
