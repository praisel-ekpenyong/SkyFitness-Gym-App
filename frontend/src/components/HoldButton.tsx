import { useLayoutEffect, useRef } from 'react'
import type { ComponentProps, MouseEvent, PointerEvent } from 'react'

const HOLD_MS = 400
const SLOW_MS = 150
const FAST_MS = 80
const SLOW_STEPS = 6
const DRIFT_PX = 24

interface HoldButtonProps extends Omit<ComponentProps<'button'>, 'onClick' | 'type'> { onStep: () => void }
interface Press { id: number, x: number, y: number, steps: number }

export function HoldButton({ onStep, ...rest }: HoldButtonProps) {
  const step = useRef(onStep)
  const press = useRef<Press | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)
  const repeated = useRef(false)
  useLayoutEffect(() => { step.current = onStep })

  const stop = () => { clearTimeout(timer.current); press.current = null }
  useLayoutEffect(() => stop, [])

  const repeat = () => {
    if (!press.current) return
    press.current.steps++
    repeated.current = true
    timer.current = setTimeout(repeat, press.current.steps < SLOW_STEPS ? SLOW_MS : FAST_MS)
    step.current()
  }
  const onPointerDown = (e: PointerEvent) => {
    if (e.button !== 0 || press.current) return
    repeated.current = false
    press.current = { id: e.pointerId, x: e.clientX, y: e.clientY, steps: 0 }
    timer.current = setTimeout(repeat, HOLD_MS)
  }
  const onPointerMove = (e: PointerEvent) => {
    const held = press.current
    if (held?.id === e.pointerId && Math.hypot(e.clientX - held.x, e.clientY - held.y) > DRIFT_PX) stop()
  }
  const onLift = (e: PointerEvent) => { if (press.current?.id === e.pointerId) stop() }
  const onClick = (e: MouseEvent) => {
    const endsHold = repeated.current && e.detail > 0
    repeated.current = false
    if (!endsHold) onStep()
  }

  return <button {...rest} type="button" data-nodrag="" onClick={onClick} onContextMenu={e => e.preventDefault()}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onLift} onPointerCancel={onLift} onPointerLeave={onLift} />
}
