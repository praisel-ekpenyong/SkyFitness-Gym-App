import { useStore } from '../store/useStore.js'
import { useUI } from '../store/useUI.js'
import Icon from '../components/Icon.jsx'

/**
 * One chooser for picking an Entry from a superset Step, shared by the remove and replace flows.
 * @param {object} props
 * @param {string} props.title
 * @param {string} props.prompt
 * @param {number[]} props.entryIndices
 * @param {import('../lib/catalogue.js').Catalogue} props.catalogue
 * @param {(idx: number) => void} props.onPick
 * @param {() => void} props.close
 */
function SupersetEntryChooser({ title, prompt, entryIndices, catalogue, onPick, close }) {
  const A = useStore(s => s.S.active)
  /** @param {number} idx */
  const pick = idx => { close(); onPick(idx) }
  return <>
    <h3>{title}</h3>
    <div className="sheet-sub">{prompt}</div>
    <div className="list">
      {entryIndices.map(idx => <button type="button" key={idx} className="item" onClick={() => pick(idx)}>
        <span className="grow"><span className="tt">{catalogue.name(A?.entries[idx]?.id)}</span></span>
        <Icon name="chevronRight" />
      </button>)}
    </div>
  </>
}

/**
 * Opens the shared superset Entry chooser for the given Step Entry indices.
 * @param {object} opts
 * @param {string} opts.title
 * @param {string} opts.prompt
 * @param {number[]} opts.entryIndices
 * @param {import('../lib/catalogue.js').Catalogue} opts.catalogue
 * @param {(idx: number) => void} opts.onPick
 */
export const supersetEntryChooser = ({ title, prompt, entryIndices, catalogue, onPick }) => {
  /** @param {() => void} close */
  const render = close => <SupersetEntryChooser close={close} title={title} prompt={prompt}
    entryIndices={entryIndices} catalogue={catalogue} onPick={onPick} />
  return useUI.getState().openSheet(render, { label: title })
}
