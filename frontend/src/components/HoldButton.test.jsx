// @vitest-environment happy-dom
import { useState } from 'react'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { act } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { HoldButton } from './HoldButton.tsx'

function Counter() {
  const [n, setN] = useState(0)
  return <><output>{n}</output><HoldButton onStep={() => setN(n + 1)}>Up</HoldButton></>
}
const count = () => Number(screen.getByRole('status').textContent)
const key = () => screen.getByRole('button', { name: 'Up' })
const wait = ms => act(async () => { vi.advanceTimersByTime(ms) })
const press = (at = {}) => fireEvent.pointerDown(key(), { pointerId: 1, button: 0, clientX: 10, clientY: 10, ...at })
const lift = () => { fireEvent.pointerUp(key(), { pointerId: 1 }); fireEvent.click(key(), { detail: 1 }) }

beforeEach(() => { vi.useFakeTimers(); render(<Counter />) })
afterEach(() => { cleanup(); vi.useRealTimers() })

describe('HoldButton', () => {
  it('moves one step on a tap', async () => {
    press()
    await wait(200)
    lift()
    await wait(2000)
    expect(count()).toBe(1)
  })

  it('keeps stepping while held, speeds up, and adds nothing when the finger lifts', async () => {
    press()
    await wait(399)
    expect(count()).toBe(0)
    await wait(1)
    expect(count()).toBe(1)
    for (let i = 0; i < 5; i++) await wait(150)
    expect(count()).toBe(6)
    for (let i = 0; i < 5; i++) await wait(80)
    expect(count()).toBe(11)
    lift()
    await wait(2000)
    expect(count()).toBe(11)
  })

  it('stops when the finger slides away or the phone takes the touch', async () => {
    press()
    await wait(400)
    fireEvent.pointerMove(key(), { pointerId: 1, clientX: 10, clientY: 40 })
    await wait(2000)
    expect(count()).toBe(1)
    press()
    fireEvent.pointerCancel(key(), { pointerId: 1 })
    await wait(2000)
    expect(count()).toBe(1)
  })

  it('takes a key press after a hold that ended off the button', async () => {
    press()
    await wait(400)
    fireEvent.pointerCancel(key(), { pointerId: 1 })
    fireEvent.click(key(), { detail: 0 })
    expect(count()).toBe(2)
  })

  it('ignores a second finger and other mouse buttons', async () => {
    press({ button: 2 })
    await wait(2000)
    expect(count()).toBe(0)
    press()
    press({ pointerId: 2 })
    fireEvent.pointerUp(key(), { pointerId: 2 })
    await wait(400)
    expect(count()).toBe(1)
  })

  it('stops when it leaves the page', async () => {
    const step = vi.fn()
    cleanup()
    render(<HoldButton onStep={step}>Up</HoldButton>)
    press()
    cleanup()
    await wait(2000)
    expect(step).not.toHaveBeenCalled()
  })
})
