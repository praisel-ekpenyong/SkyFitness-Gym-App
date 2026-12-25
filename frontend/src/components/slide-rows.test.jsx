// @vitest-environment happy-dom
import React, { act, useState } from 'react'
import { createRoot } from 'react-dom/client'
import { fireEvent, screen } from '@testing-library/dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { slideRows } from './slide-rows.ts'

globalThis.IS_REACT_ACT_ENVIRONMENT = true

const ROW = 60
let container, root, starts

function List() {
  const [names, setNames] = useState(['a', 'b', 'c'])
  const swap = e => slideRows(e.currentTarget, () => setNames(([a, b, ...rest]) => [b, a, ...rest]))
  return <div className="lines">{names.map(n => <div key={n} data-testid={n}><button type="button" onClick={swap}>{'swap ' + n}</button></div>)}</div>
}

const row = name => screen.getByTestId(name)

beforeEach(async () => {
  starts = []
  container = document.body.appendChild(document.createElement('div'))
  root = createRoot(container)
  await act(async () => { root.render(<List />) })
  const list = container.children[0]
  vi.spyOn(list, 'getBoundingClientRect').mockImplementation(() => {
    starts.push([...list.children].map(el => el.style.translate))
    return new DOMRect(0, 0)
  })
  for (const el of [...list.children]) {
    vi.spyOn(el, 'getBoundingClientRect').mockImplementation(() =>
      new DOMRect(0, [...list.children].indexOf(el) * ROW + (parseFloat(el.style.translate.split(' ')[1]) || 0)))
  }
})
afterEach(async () => {
  await act(async () => { root.unmount() })
  container.remove()
  vi.restoreAllMocks()
  vi.unstubAllGlobals()
})

describe('slideRows', () => {
  it('starts each moved row where it was and lets it slide home', () => {
    fireEvent.click(screen.getByText('swap a'))
    expect(starts.at(-1)).toEqual(['0 60px', '0 -60px', ''])
    expect(row('a').style.translate).toBe('')
    expect(row('a').style.transition).toBe('translate var(--med) var(--ease)')
    expect(row('b').style.transition).toBe('translate var(--med) var(--ease)')
  })
  it('leaves a row that did not move alone', () => {
    fireEvent.click(screen.getByText('swap a'))
    expect(row('c').style.transition).toBe('')
  })
  it('picks up from where a row is when it moves again mid-slide', () => {
    row('a').style.translate = '0 20px'
    fireEvent.click(screen.getByText('swap a'))
    expect(starts.at(-1)[1]).toBe('0 -40px')
  })
  it('only reorders when less motion is asked for', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: true }))
    act(() => { fireEvent.click(screen.getByText('swap a')) })
    expect(row('b').nextElementSibling).toBe(row('a'))
    expect(row('a').style.transition).toBe('')
  })
})
