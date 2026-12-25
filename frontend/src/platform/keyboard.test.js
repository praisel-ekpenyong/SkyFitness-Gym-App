// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from 'vitest'
import { liftAboveKeyboard } from './keyboard.ts'

const SCREEN = 844

function phone() {
  const view = Object.assign(new EventTarget(), { height: SCREEN, offsetTop: 0, scale: 1 })
  vi.stubGlobal('visualViewport', view)
  const layer = document.createElement('div')
  layer.getBoundingClientRect = () => DOMRect.fromRect({ width: 390, height: SCREEN })
  document.body.append(layer)
  const change = (/** @type {object} */ next) => { Object.assign(view, next); view.dispatchEvent(new Event('resize')) }
  return { layer, change, stop: liftAboveKeyboard(layer), lift: () => layer.style.getPropertyValue('--kb') }
}

describe('liftAboveKeyboard', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
    document.body.replaceChildren()
  })

  it('lifts by what the keyboard covers and settles back when it closes', () => {
    const { change, lift } = phone()
    change({ height: 508 })
    expect(lift()).toBe('336px')
    change({ height: SCREEN })
    expect(lift()).toBe('0px')
  })

  it('counts how far the phone has already moved the page', () => {
    const { change, lift } = phone()
    change({ height: 508, offsetTop: 100 })
    expect(lift()).toBe('236px')
  })

  it('stays put for a browser bar or a pinch zoom', () => {
    const { change, lift } = phone()
    change({ height: SCREEN - 56 })
    expect(lift()).toBe('')
    change({ height: 400, scale: 2 })
    expect(lift()).toBe('')
  })

  it('stops following once the sheet is gone', () => {
    const { change, lift, stop } = phone()
    stop()
    change({ height: 508 })
    expect(lift()).toBe('')
  })
})
