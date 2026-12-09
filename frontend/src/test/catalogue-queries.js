import { fireEvent, within } from '@testing-library/react'

const pressable = container => within(container).queryAllByRole('button').filter(b => b.hasAttribute('aria-pressed'))

export const allChips = pressable

export const chipRows = container => {
  const rows = new Map()
  for (const chip of pressable(container)) rows.set(chip.parentElement, [...(rows.get(chip.parentElement) ?? []), chip])
  return [...rows.values()]
}

export const chipRow = (container, index) => chipRows(container)[index] ?? []

export const chipNamed = (chips, name) => chips.find(c => c.textContent.trim() === name)

export const isOn = chip => chip?.getAttribute('aria-pressed') === 'true'


export const typeInto = (field, value) => fireEvent.change(field, { target: { value } })

export const primaryAction = container =>
  within(container).getByRole('button', { name: /^(Save|Add to routine|Create exercise)$/ })


export const FILTER_CHIP_LABELS = [
  'Traps', 'Shoulders', 'Front delts', 'Side delts', 'Rear delts', 'Chest', 'Upper back',
  'Lats', 'Serratus', 'Biceps', 'Triceps', 'Forearms', 'Abs', 'Obliques', 'Lower back',
  'Glutes', 'Quads', 'Hamstrings', 'Adductors', 'Hip flexors', 'Calves', 'Shins', 'Cardio',
]
export const PICKABLE_CHIP_LABELS = FILTER_CHIP_LABELS.filter(label => label !== 'Shoulders')
