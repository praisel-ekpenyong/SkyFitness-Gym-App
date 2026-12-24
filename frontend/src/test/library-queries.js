import { fireEvent, within } from '@testing-library/react'

export const tilesIn = container => within(container)
  .queryAllByRole('button', { name: /^(Save|Unsave) exercise$/ })
  .map(star => star.parentElement)

export const pickKey = tile => within(tile).getAllByRole('button')[0]

export const tileNamed = (container, text) =>
  tilesIn(container).find(tile => pickKey(tile).getAttribute('aria-label').toLowerCase().includes(text.toLowerCase()))

export const chipIn = (container, name) =>
  within(container).getAllByRole('button', { name }).find(b => b.hasAttribute('aria-pressed'))

export const chipNamesIn = container =>
  within(container).getAllByRole('button').filter(b => b.hasAttribute('aria-pressed')).map(b => b.textContent.trim())

export const search = (container, text) =>
  fireEvent.change(within(container).getByRole('textbox', { name: 'Search exercises' }), { target: { value: text } })

export const linesIn = container => [...container.querySelectorAll('.ex-line')]

export const lineNamed = (container, text) =>
  linesIn(container).find(line => line.getAttribute('aria-label').toLowerCase().includes(text.toLowerCase()))
