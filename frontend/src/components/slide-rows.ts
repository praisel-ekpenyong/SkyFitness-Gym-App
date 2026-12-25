import { flushSync } from 'react-dom'

const wantsLessMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

export function slideRows(button: Element, change: () => void): void {
  const list = button.closest('.lines')
  if (!list || wantsLessMotion()) { change(); return }
  const rowsNow = () => [...list.children].filter(el => el instanceof HTMLElement)
  const topOf = (row: HTMLElement) => row.getBoundingClientRect().top - list.getBoundingClientRect().top
  const before = new Map(rowsNow().map(row => [row, topOf(row)]))
  flushSync(change)
  const rows = rowsNow()
  for (const row of rows) { row.style.transition = 'none'; row.style.translate = '' }
  const moved = rows.map(row => {
    const top = topOf(row)
    return { row, by: (before.get(row) ?? top) - top }
  })
  for (const { row, by } of moved) if (by) row.style.translate = `0 ${by}px`
  list.getBoundingClientRect()
  for (const { row, by } of moved) {
    row.style.transition = by ? 'translate var(--med) var(--ease)' : ''
    row.style.translate = ''
  }
}
