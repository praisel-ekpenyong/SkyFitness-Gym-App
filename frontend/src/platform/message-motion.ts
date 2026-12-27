import { coastsTo, hasSettled, resist, springTowards } from '../lib/spring.ts'
import type { Moving } from '../lib/spring.ts'
import { recentSamples } from '../lib/flick.ts'
import type { DragSample } from '../lib/flick.ts'

export type Edge = 'top' | 'bottom'
export interface MessageMotion {
  show: (edge: Edge) => void
  leave: (edge: Edge) => void
  grab: (y: number, now: number) => void
  drag: (y: number, now: number) => void
  drop: (now: number) => boolean
  stop: () => void
}

const GAP = 12
const ROOM = 60
const LONGEST_FRAME_MS = 32
const wantsLessMotion = () => !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches

const speedOf = (samples: readonly DragSample[], now: number): number => {
  const recent = recentSamples(samples, now)
  const first = recent.at(0), last = recent.at(-1)
  return first && last && last.at > first.at ? (last.y - first.y) / (last.at - first.at) : 0
}

export function createMessageMotion(el: HTMLElement, onGone: () => void): MessageMotion {
  let side: Edge = 'bottom'
  let moving: Moving = { at: 0, speed: 0 }
  let out = true
  let frame = 0
  let last = 0
  let held: { from: number, samples: DragSample[] } | null = null

  const away = () => el.offsetHeight + GAP
  const outward = (y: number) => side === 'bottom' ? y : -y
  const paint = () => {
    const gone = Math.max(0, Math.min(1, moving.at / away()))
    el.style.opacity = String(Math.min(1, (1 - gone) * 2.5))
    el.style.transform = wantsLessMotion() ? 'none' : `translateY(${outward(moving.at)}px) scale(${1 - 0.08 * gone})`
  }
  const stop = () => { cancelAnimationFrame(frame); frame = 0 }
  const step = (now: number) => {
    const target = out ? away() : 0
    moving = springTowards(target, moving, Math.min(LONGEST_FRAME_MS, Math.max(0, now - last)))
    last = now
    const settled = hasSettled(target, moving) || (out && moving.at >= target)
    if (settled) moving = { at: target, speed: 0 }
    paint()
    frame = settled ? 0 : requestAnimationFrame(step)
    if (settled && out) onGone()
  }
  const run = () => {
    if (frame) return
    last = performance.now()
    frame = requestAnimationFrame(step)
  }
  const hideAt = (edge: Edge) => {
    side = edge
    held = null
    moving = { at: away(), speed: 0 }
    paint()
  }

  return {
    show(edge) {
      if (edge !== side || (out && !frame)) hideAt(edge)
      out = false
      if (!held) run()
    },
    leave(edge) {
      if (out && !frame && edge === side) return
      if (edge !== side) hideAt(edge)
      held = null
      out = true
      run()
    },
    grab(y, now) {
      if (out) return
      stop()
      const pulled = outward(y)
      held = { from: pulled - moving.at, samples: [{ y: pulled, at: now }] }
      moving = { ...moving, speed: 0 }
    },
    drag(y, now) {
      if (!held) return
      const pulled = outward(y)
      const by = pulled - held.from
      held.samples = [...recentSamples(held.samples, now), { y: pulled, at: now }]
      moving = { at: by < 0 ? -resist(-by, ROOM) : by, speed: 0 }
      paint()
    },
    drop(now) {
      if (!held) return false
      moving = { ...moving, speed: speedOf(held.samples, now) }
      held = null
      run()
      return coastsTo(moving) > away() / 2
    },
    stop,
  }
}
