// @vitest-environment happy-dom
import { act, useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { Button, Check, dotted, NumberField, Row, SearchField, Section, Segmented, SelectRow, Slider, Stepper, Switch, TextArea, TextField } from './ui.tsx'
import { useUI } from '../store/useUI.ts'

let container
let root

beforeEach(() => {
  globalThis.IS_REACT_ACT_ENVIRONMENT = true
  container = document.createElement('div')
  document.body.appendChild(container)
  root = createRoot(container)
})

afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
})

async function render(el) {
  await act(async () => { root.render(el) })
}

async function click(el) {
  await act(async () => { el.dispatchEvent(new MouseEvent('click', { bubbles: true })) })
}

async function keyDown(el, key) {
  const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true })
  await act(async () => { el.dispatchEvent(event) })
  return event
}

function setInputValue(input, text) {
  Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set.call(input, text)
}

async function type(input, text) {
  await act(async () => {
    setInputValue(input, text)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

describe('dotted', () => {
  it('joins items with a middle dot and skips empty ones', async () => {
    await render(<div>{dotted(['Mon', null, 'Tue', undefined, '', 'Wed'])}</div>)
    expect(container.textContent).toBe('Mon · Tue · Wed')
  })

  it('shows a single item with no leading dot', async () => {
    await render(<div>{dotted(['Mon'])}</div>)
    expect(container.textContent).toBe('Mon')
  })
})

describe('NumberField', () => {
  let stored
  let blurred
  function NumHarness({ initial = 50, onBlur, ...props }) {
    const [value, setValue] = useState(initial)
    useEffect(() => { stored = value })
    return <NumberField value={value} onChange={n => { stored = n; setValue(n) }} onBlur={onBlur} aria-label="Weight" {...props} />
  }
  const weight = () => within(container).getByLabelText('Weight')

  beforeEach(() => {
    stored = undefined
    blurred = 0
  })

  it('is a decimal field by default and keeps later decimal points out', async () => {
    await render(<NumHarness />)
    expect(weight().getAttribute('inputmode')).toBe('decimal')
    await type(weight(), '1.2.3')
    expect(weight().value).toBe('1.23')
    expect(stored).toBe(1.23)
  })

  it('truncates at the decimal point in a whole-number field', async () => {
    await render(<NumHarness decimal={false} />)
    expect(weight().getAttribute('inputmode')).toBe('numeric')
    await type(weight(), '12.9')
    expect(weight().value).toBe('12')
    expect(stored).toBe(12)
  })

  it('stores 0 when a required field is cleared and strips letters', async () => {
    await render(<NumHarness />)
    await type(weight(), 'a1b2')
    expect(stored).toBe(12)
    await type(weight(), '')
    expect(stored).toBe(0)
  })

  it('selects the whole value on focus', async () => {
    await render(<NumHarness />)
    await act(async () => { weight().focus() })
    expect(weight().selectionStart).toBe(0)
    expect(weight().selectionEnd).toBe(2)
  })

  it('calls onBlur and drops the draft back to the stored value', async () => {
    await render(<NumHarness onBlur={() => { blurred += 1 }} />)
    await type(weight(), '62.')
    expect(weight().value).toBe('62.')
    await act(async () => { weight().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(blurred).toBe(1)
    expect(weight().value).toBe('62')
  })

  it('blurs quietly when no onBlur is given', async () => {
    await render(<NumHarness />)
    await type(weight(), '62.')
    await act(async () => { weight().dispatchEvent(new FocusEvent('focusout', { bubbles: true })) })
    expect(weight().value).toBe('62')
  })

  it('shows empty while its value is undefined', async () => {
    await render(<NumberField value={undefined} onChange={() => {}} aria-label="Weight" />)
    expect(weight().value).toBe('')
  })
})

describe('TextField and TextArea', () => {
  it('forwards its ref to the input it renders', async () => {
    let field = null
    function RefHarness() {
      const ref = useRef(null)
      field = ref
      return <TextField ref={ref} aria-label="Name" defaultValue="Ada" />
    }
    await render(<RefHarness />)
    const input = within(container).getByLabelText('Name')
    expect(field.current).toBe(input)
    expect(input.value).toBe('Ada')
  })

  it('shows the text put in a TextArea', async () => {
    await render(<TextArea aria-label="Notes" defaultValue="Morning session" />)
    expect(within(container).getByLabelText('Notes').value).toBe('Morning session')
  })
})

describe('SearchField', () => {
  it('takes its accessible name from the aria-label, else the placeholder, else Search', async () => {
    await render(<SearchField value="" onChange={() => {}} aria-label="Exercises" placeholder="Find lifts" />)
    expect(within(container).getByLabelText('Exercises')).toBeTruthy()
  })

  it('names the input after its placeholder when it has no aria-label', async () => {
    await render(<SearchField value="" onChange={() => {}} placeholder="Find lifts" />)
    expect(within(container).getByLabelText('Find lifts')).toBeTruthy()
  })

  it('names the input Search when it has neither', async () => {
    await render(<SearchField value="" onChange={() => {}} />)
    expect(within(container).getByLabelText('Search')).toBeTruthy()
  })

  it('offers Clear only while there is text and calls onClear from it', async () => {
    const onClear = vi.fn()
    await render(<SearchField value="" onChange={() => {}} onClear={onClear} />)
    expect(within(container).queryByRole('button', { name: 'Clear' })).toBeNull()
    await render(<SearchField value="press" onChange={() => {}} onClear={onClear} />)
    await click(within(container).getByRole('button', { name: 'Clear' }))
    expect(onClear).toHaveBeenCalledTimes(1)
  })
})

describe('Switch', () => {
  it('reports its checked state and flips it on tap', async () => {
    const onChange = vi.fn()
    await render(<Switch checked={false} onChange={onChange} label="Sounds" />)
    const sw = within(container).getByRole('switch', { name: 'Sounds' })
    expect(sw.getAttribute('aria-checked')).toBe('false')
    await click(sw)
    expect(onChange).toHaveBeenCalledWith(true)
    await render(<Switch checked onChange={onChange} label="Sounds" />)
    const on = within(container).getByRole('switch', { name: 'Sounds' })
    expect(on.getAttribute('aria-checked')).toBe('true')
    await click(on)
    expect(onChange).toHaveBeenLastCalledWith(false)
  })

  it('prefers its aria-label over its visible label as its name', async () => {
    await render(<Switch checked={false} onChange={() => {}} label="Sounds" aria-label="Audio" />)
    expect(within(container).getByRole('switch', { name: 'Audio' })).toBeTruthy()
    expect(within(container).queryByRole('switch', { name: 'Sounds' })).toBeNull()
  })
})

describe('Check', () => {
  it('is a Complete set checkbox by default and flips on tap', async () => {
    const onChange = vi.fn()
    await render(<Check checked={false} onChange={onChange} />)
    const box = within(container).getByRole('checkbox', { name: 'Complete set' })
    expect(box.getAttribute('aria-checked')).toBe('false')
    await click(box)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('reports checked and unchecks on tap, under its own aria-label when given', async () => {
    const onChange = vi.fn()
    await render(<Check checked onChange={onChange} aria-label="Set done" />)
    const box = within(container).getByRole('checkbox', { name: 'Set done' })
    expect(box.getAttribute('aria-checked')).toBe('true')
    await click(box)
    expect(onChange).toHaveBeenCalledWith(false)
  })

  it('sizes itself when given a size', async () => {
    await render(<Check checked={false} onChange={() => {}} size={32} />)
    const box = within(container).getByRole('checkbox', { name: 'Complete set' })
    expect(box.style.width).toBe('32px')
    expect(box.style.height).toBe('32px')
  })
})

describe('Segmented', () => {
  const options = [
    { value: 'kg', label: 'kg' },
    { value: 'lb', label: 'lb', sub: 'imperial' },
    { value: 'st', icon: 'scale', ariaLabel: 'Stone' },
  ]
  const radios = () => within(container).getAllByRole('radio')

  it('marks the matching option checked and gives it the only tab stop', async () => {
    await render(<Segmented options={options} value="lb" onChange={() => {}} label="Weight unit" />)
    expect(within(container).getByRole('radiogroup', { name: 'Weight unit' })).toBeTruthy()
    expect(radios().map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'true', 'false'])
    expect(radios().map(r => r.getAttribute('tabindex'))).toEqual(['-1', '0', '-1'])
    expect(within(container).getByRole('radio', { name: 'Stone' })).toBeTruthy()
  })

  it('leaves the first option as the tab stop when no option matches', async () => {
    await render(<Segmented options={options} value="xx" onChange={() => {}} label="Weight unit" />)
    expect(radios().map(r => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'false'])
    expect(radios().map(r => r.getAttribute('tabindex'))).toEqual(['0', '-1', '-1'])
  })

  it('shows sub text and icons only on the options that have them', async () => {
    await render(<Segmented options={options} value="kg" onChange={() => {}} label="Weight unit" />)
    expect(radios()[1].textContent).toContain('imperial')
    expect(radios()[0].querySelectorAll('svg')).toHaveLength(0)
    expect(radios()[2].querySelectorAll('svg')).toHaveLength(1)
  })

  it('moves to the next option on ArrowRight and ArrowDown, landing focus on it', async () => {
    const onChange = vi.fn()
    await render(<Segmented options={options} value="lb" onChange={onChange} label="Weight unit" />)
    await keyDown(radios()[1], 'ArrowRight')
    expect(onChange).toHaveBeenCalledWith('st')
    expect(document.activeElement).toBe(radios()[2])
    await render(<Segmented options={options} value="lb" onChange={onChange} label="Weight unit" />)
    onChange.mockClear()
    await keyDown(radios()[1], 'ArrowDown')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('st')
  })

  it('moves to the previous option on ArrowLeft and ArrowUp, landing focus on it', async () => {
    const onChange = vi.fn()
    await render(<Segmented options={options} value="lb" onChange={onChange} label="Weight unit" />)
    await keyDown(radios()[1], 'ArrowLeft')
    expect(onChange).toHaveBeenCalledWith('kg')
    expect(document.activeElement).toBe(radios()[0])
    await render(<Segmented options={options} value="lb" onChange={onChange} label="Weight unit" />)
    onChange.mockClear()
    await keyDown(radios()[1], 'ArrowUp')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith('kg')
  })

  it('wraps past either end of the options', async () => {
    const onChange = vi.fn()
    await render(<Segmented options={options} value="st" onChange={onChange} label="Weight unit" />)
    await keyDown(radios()[2], 'ArrowRight')
    expect(onChange).toHaveBeenCalledWith('kg')
    await render(<Segmented options={options} value="kg" onChange={onChange} label="Weight unit" />)
    await keyDown(radios()[0], 'ArrowLeft')
    expect(onChange).toHaveBeenLastCalledWith('st')
  })

  it('ignores other keys and prevents the default on arrow keys', async () => {
    const onChange = vi.fn()
    await render(<Segmented options={options} value="kg" onChange={onChange} label="Weight unit" />)
    const plain = await keyDown(radios()[0], 'a')
    expect(onChange).not.toHaveBeenCalled()
    expect(plain.defaultPrevented).toBe(false)
    const arrow = await keyDown(radios()[0], 'ArrowRight')
    expect(onChange).toHaveBeenCalledWith('lb')
    expect(arrow.defaultPrevented).toBe(true)
  })
})

describe('Stepper', () => {
  it('steps by its step from the buttons named after its label, with its unit showing', async () => {
    const onChange = vi.fn()
    await render(<Stepper value={10} step={2} onChange={onChange} label="Weight" unit="kg" />)
    expect(container.textContent).toContain('Weight')
    expect(container.textContent).toContain('kg')
    await click(within(container).getByRole('button', { name: 'Decrease Weight' }))
    expect(onChange).toHaveBeenCalledWith(8)
    await click(within(container).getByRole('button', { name: 'Increase Weight' }))
    expect(onChange).toHaveBeenCalledWith(12)
  })

  it('never steps below zero', async () => {
    const onChange = vi.fn()
    await render(<Stepper value={1} step={2} onChange={onChange} label="Weight" />)
    await click(within(container).getByRole('button', { name: 'Decrease Weight' }))
    expect(onChange).toHaveBeenCalledWith(0)
  })

  it('names its buttons plainly and shows no label or unit without them', async () => {
    await render(<Stepper value={10} onChange={() => {}} />)
    expect(within(container).getByRole('button', { name: 'Decrease' })).toBeTruthy()
    expect(within(container).getByRole('button', { name: 'Increase' })).toBeTruthy()
    expect(container.textContent).not.toContain('kg')
  })

  it('is a decimal field by default, passing typed values straight through', async () => {
    const onChange = vi.fn()
    await render(<Stepper value={1} onChange={onChange} aria-label="Load" />)
    expect(within(container).getByRole('button', { name: 'Decrease Load' })).toBeTruthy()
    const input = within(container).getByLabelText('Load')
    expect(input.getAttribute('inputmode')).toBe('decimal')
    await type(input, '1.5')
    expect(onChange).toHaveBeenCalledWith(1.5)
  })
})

describe('Slider', () => {
  const slider = () => within(container).getByRole('slider')

  it('announces its value bounds and defaults its name to Slider', async () => {
    await render(<Slider value={40} min={10} max={90} step={5} onChange={() => {}} />)
    expect(slider().getAttribute('aria-label')).toBe('Slider')
    expect(slider().getAttribute('aria-valuenow')).toBe('40')
    expect(slider().getAttribute('aria-valuemin')).toBe('10')
    expect(slider().getAttribute('aria-valuemax')).toBe('90')
  })

  it('takes a custom aria-label as its name', async () => {
    await render(<Slider value={40} onChange={() => {}} aria-label="Volume" />)
    expect(within(container).getByRole('slider', { name: 'Volume' })).toBeTruthy()
  })

  it('steps on the arrow keys and leaves other keys alone', async () => {
    const onChange = vi.fn()
    for (const [key, expected] of [['ArrowRight', 60], ['ArrowUp', 60], ['ArrowLeft', 40], ['ArrowDown', 40]]) {
      await render(<Slider value={50} step={10} onChange={onChange} />)
      onChange.mockClear()
      await keyDown(slider(), key)
      expect(onChange).toHaveBeenCalledTimes(1)
      expect(onChange).toHaveBeenCalledWith(expected)
    }
    const plain = await keyDown(slider(), 'a')
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(plain.defaultPrevented).toBe(false)
    const arrow = await keyDown(slider(), 'ArrowRight')
    expect(arrow.defaultPrevented).toBe(true)
  })

  it('clamps a keyboard step at either end of the range', async () => {
    const onChange = vi.fn()
    await render(<Slider value={100} step={10} onChange={onChange} />)
    await keyDown(slider(), 'ArrowRight')
    expect(onChange).toHaveBeenLastCalledWith(100)
    await render(<Slider value={0} step={10} onChange={onChange} />)
    await keyDown(slider(), 'ArrowLeft')
    expect(onChange).toHaveBeenLastCalledWith(0)
  })

  it('follows the pointer while dragged and stops when released', async () => {
    const onChange = vi.fn()
    await render(<Slider value={50} onChange={onChange} />)
    const el = slider()
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100, height: 10, top: 0, right: 100, bottom: 10, x: 0, y: 0, toJSON: () => ({}) })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10 }))
    })
    expect(onChange).not.toHaveBeenCalled()
    await act(async () => {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 25 }))
    })
    expect(onChange).toHaveBeenLastCalledWith(25)
    const move = new MouseEvent('pointermove', { bubbles: true, clientX: 75, cancelable: true })
    await act(async () => { window.dispatchEvent(move) })
    expect(onChange).toHaveBeenLastCalledWith(75)
    expect(move.defaultPrevented).toBe(true)
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointerup', { bubbles: true }))
    })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 10 }))
    })
    expect(onChange).toHaveBeenCalledTimes(2)
  })

  it('stops following the pointer when the drag is cancelled', async () => {
    const onChange = vi.fn()
    await render(<Slider value={50} onChange={onChange} />)
    const el = slider()
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100, height: 10, top: 0, right: 100, bottom: 10, x: 0, y: 0, toJSON: () => ({}) })
    await act(async () => {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 25 }))
    })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointercancel', { bubbles: true }))
    })
    await act(async () => {
      window.dispatchEvent(new MouseEvent('pointermove', { bubbles: true, clientX: 75 }))
    })
    expect(onChange).toHaveBeenCalledTimes(1)
    expect(onChange).toHaveBeenCalledWith(25)
  })

  it('reads the current range when a drag starts after the range changed', async () => {
    const onChange = vi.fn()
    await render(<Slider value={50} max={100} onChange={onChange} />)
    const el = slider()
    vi.spyOn(el, 'getBoundingClientRect').mockReturnValue({ left: 0, width: 100, height: 10, top: 0, right: 100, bottom: 10, x: 0, y: 0, toJSON: () => ({}) })
    await render(<Slider value={50} max={200} onChange={onChange} />)
    await act(async () => {
      el.dispatchEvent(new MouseEvent('pointerdown', { bubbles: true, clientX: 75 }))
    })
    expect(onChange).toHaveBeenCalledWith(150)
  })
})

describe('Section', () => {
  it('heads itself with its title and closes with its footer', async () => {
    await render(<Section title="Routine" footer="3 exercises">Body</Section>)
    expect(within(container).getByRole('heading', { name: 'Routine', level: 2 })).toBeTruthy()
    expect(container.textContent).toContain('3 exercises')
    expect(container.textContent).toContain('Body')
  })

  it('has no heading or footer when it is not given them', async () => {
    await render(<Section>Body</Section>)
    expect(within(container).queryByRole('heading')).toBeNull()
    expect(container.textContent).toBe('Body')
  })
})

describe('Row', () => {
  it('shows title, subtitle and value, including a zero value', async () => {
    await render(<Row title="Bench press" subtitle="Barbell" value={0} />)
    expect(container.textContent).toContain('Bench press')
    expect(container.textContent).toContain('Barbell')
    expect(container.textContent).toContain('0')
  })

  it('is a button that fires onClick when it has one', async () => {
    const onClick = vi.fn()
    await render(<Row title="Bench press" onClick={onClick} />)
    const row = within(container).getByRole('button', { name: /Bench press/ })
    expect(row.getAttribute('type')).toBe('button')
    await click(row)
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows its leading icon and its chevron or check accessory only when asked', async () => {
    await render(<Row title="Bench press" icon="check" accessory="chevron" />)
    expect(container.querySelectorAll('svg')).toHaveLength(2)
    await render(<Row title="Bench press" accessory="check" />)
    expect(container.querySelectorAll('svg')).toHaveLength(1)
    await render(<Row title="Bench press" />)
    expect(container.querySelectorAll('svg')).toHaveLength(0)
  })
})

describe('SelectRow', () => {
  const options = [
    { value: 'kg', label: 'Kilograms', subtitle: 'metric' },
    { value: 'lb', label: 'Pounds' },
  ]

  beforeEach(() => {
    useUI.getState().closeAll()
  })

  async function openSheet() {
    const sheet = useUI.getState().sheets.at(-1)
    expect(sheet).toBeTruthy()
    const close = () => useUI.getState().closeSheet(sheet.id)
    await render(<>{sheet.render(close)}</>)
  }

  const sheetButton = text => within(container).getAllByRole('button').find(b => b.textContent.includes(text))

  it('shows the chosen option label on the row', async () => {
    await render(<SelectRow title="Unit" value="lb" options={options} onChange={() => {}} />)
    expect(within(container).getByRole('button', { name: /Unit/ }).textContent).toContain('Pounds')
  })

  it('opens a sheet titled by the row title, marks the chosen option and picks on tap', async () => {
    const onChange = vi.fn()
    await render(<SelectRow title="Unit" value="lb" options={options} onChange={onChange} />)
    await click(within(container).getByRole('button', { name: /Unit/ }))
    await openSheet()
    expect(within(container).getByRole('heading', { level: 3 }).textContent).toBe('Unit')
    expect(sheetButton('Kilograms').textContent).toContain('metric')
    expect(sheetButton('Kilograms').querySelectorAll('svg')).toHaveLength(0)
    expect(sheetButton('Pounds').querySelectorAll('svg')).toHaveLength(1)
    await click(sheetButton('Kilograms'))
    expect(onChange).toHaveBeenCalledWith('kg')
    expect(useUI.getState().sheets).toHaveLength(0)
  })

  it('titles the sheet with sheetTitle when one is given', async () => {
    await render(<SelectRow title="Unit" sheetTitle="Choose a unit" value="kg" options={options} onChange={() => {}} />)
    await click(within(container).getByRole('button', { name: /Unit/ }))
    await openSheet()
    expect(within(container).getByRole('heading', { level: 3 }).textContent).toBe('Choose a unit')
  })
})

describe('Button', () => {
  it('shows its children as its name and fires taps', async () => {
    const onClick = vi.fn()
    await render(<Button onClick={onClick}>Start workout</Button>)
    await click(within(container).getByRole('button', { name: 'Start workout' }))
    expect(onClick).toHaveBeenCalledTimes(1)
  })

  it('shows a leading and a trailing icon when given them', async () => {
    await render(<Button icon="plus" trailingIcon="chevronRight" aria-label="Add routine">Add</Button>)
    const button = within(container).getByRole('button', { name: 'Add routine' })
    expect(button.querySelectorAll('svg')).toHaveLength(2)
  })

  it('renders no icon in an iconless button', async () => {
    await render(<Button aria-label="Add routine" />)
    expect(within(container).getByRole('button', { name: 'Add routine' }).querySelectorAll('svg')).toHaveLength(0)
  })
})
