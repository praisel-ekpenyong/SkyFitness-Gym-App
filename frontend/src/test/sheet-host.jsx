import { act } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, screen, within } from '@testing-library/react'
import { useUI } from '../store/useUI.ts'
import { typeInto } from './catalogue-queries.js'
import { search } from './library-queries.js'

const ownText = el => [...el.childNodes].filter(n => n.nodeType === Node.TEXT_NODE).map(n => n.textContent).join('')
const textsOf = el => [...el.querySelectorAll('*')].map(ownText)

export const leafTexts = el => [el.textContent, ...textsOf(el)]

export function buttonNamed(scope, name) {
  return [...scope.querySelectorAll('button')]
    .find(b => b.getAttribute('aria-label') === name || leafTexts(b).includes(name))
}

export async function pickInSheet(name) {
  const sheet = useUI.getState().sheets.at(-1)
  const host = document.createElement('div')
  document.body.appendChild(host)
  const root = createRoot(host)
  await act(async () => { root.render(sheet.render(() => useUI.getState().closeSheet(sheet.id))) })
  await act(async () => { buttonNamed(host, name).click() })
  await act(async () => { root.unmount() })
  host.remove()
}

export async function pick(scope, title, option) {
  await act(async () => { buttonNamed(scope, title).click() })
  await pickInSheet(option)
}

export const openSheets = () => [...screen.queryAllByRole('dialog'), ...screen.queryAllByRole('alertdialog')]
  .sort((a, b) => a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1)

export function topSheet() {
  const open = openSheets()
  if (!open.length) throw new Error('No sheet is open')
  return open.at(-1)
}

export function tapInSheet(name) {
  fireEvent.click(within(topSheet()).getByRole('button', { name }))
}

export const sheetField = name => within(topSheet()).getByRole('textbox', { name })

export const typeInSheet = (name, value) => typeInto(sheetField(name), String(value))

export function pickExercise(name) {
  search(topSheet(), name)
  tapInSheet(name)
}
