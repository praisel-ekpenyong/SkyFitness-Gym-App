import { fireEvent, within } from '@testing-library/react'

export const tilesIn = container => within(container)
  .queryAllByRole('button', { name: /^(Add to|Remove from) favorites$/ })
  .map(star => star.closest('[role="button"]'))

export const tileNamed = (container, text) =>
  tilesIn(container).find(tile => tile.getAttribute('aria-label').toLowerCase().includes(text.toLowerCase()))

export const chipIn = (container, name) =>
  within(container).getAllByRole('button', { name }).find(b => b.hasAttribute('aria-pressed'))

export const chipNamesIn = container =>
  within(container).getAllByRole('button').filter(b => b.hasAttribute('aria-pressed')).map(b => b.textContent.trim())

export const search = (container, text) =>
  fireEvent.change(within(container).getByRole('textbox', { name: 'Search exercises' }), { target: { value: text } })
