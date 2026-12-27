interface ChipsProps { steady?: boolean, picker?: boolean, label: string, any: string, options: string[], value: string, name: (option: string) => string, onPick: (option: string) => void }

export function Chips({ steady = false, picker = false, label, any, options, value, name, onPick }: ChipsProps) {
  const some = options.length > 1
  if (!some && !steady) return null
  return <fieldset className={'chips' + (picker ? ' picker-chips' : '') + (some ? '' : ' chips-gap')} aria-label={label}>
    {some && ['', ...options].map(o => <button key={o} type="button" className={'chip nocap' + (value === o ? ' on' : '')} aria-pressed={value === o} onClick={() => onPick(o)}>{o ? name(o) : any}</button>)}
  </fieldset>
}
