import { useEffect, useId, useLayoutEffect, useRef } from 'react'
import type { KeyboardEvent as ReactKeyboardEvent, MouseEvent as ReactMouseEvent, TouchEvent as ReactTouchEvent } from 'react'
import { useUI } from '../store/useUI.ts'
import type { OpenSheet } from '../store/useUI.ts'
import { createSheetHistory } from '../platform/sheet-history.ts'
import { createBrowserHistoryAdapter } from '../platform/browser-history.ts'
import { createHardwareBackAdapter } from '../platform/back.ts'
import { setNavGate } from '../platform/nav.ts'
import { liftAboveKeyboard } from '../platform/keyboard.ts'
import { playSheetExit } from '../platform/sheet-exit.ts'
import { wantsLessMotion } from '../platform/less-motion.ts'
import { isDownwardFlick, isHeadingUp, recentSamples } from '../lib/flick.ts'
import type { DragSample } from '../lib/flick.ts'
import { resist, unresist } from '../lib/spring.ts'

const subscribeSheets = (handler: (sheets: OpenSheet[]) => void): (() => void) => useUI.subscribe((state, prev) => {
  if (state.sheets !== prev.sheets) handler(state.sheets)
})

const FOCUSABLE_SELECTOR = ['button:not([disabled])', '[href]', 'input:not([disabled]):not([type="hidden"])', 'select:not([disabled])', 'textarea:not([disabled])', '[tabindex]']
  .map(control => control + ':not([tabindex="-1"]):not([hidden])').join(', ')

const canFocus = (el: Element | null): el is Element & HTMLOrSVGElement => !!el && 'focus' in el && typeof el.focus === 'function'

export function createModalsHost() {
  return {
    sheets: {
      subscribe: subscribeSheets,
      getSheets: () => useUI.getState().sheets,
      closeSheet: (id: string) => useUI.getState().closeSheet(id),
      dismissSheet: (id: string) => useUI.getState().dismissSheet(id),
    },
    history: createBrowserHistoryAdapter(),
    back: createHardwareBackAdapter({ toast: msg => useUI.getState().toast(msg) }),
    nav: { install: setNavGate },
  }
}

const LOCKED_ROOM = 60

const pulledBy = (el: HTMLElement): number => Number(/ ([\d.]+)px/.exec(getComputedStyle(el).translate)?.[1] ?? 0)

function dimFor(el: HTMLElement, y: number, transition: string): void {
  const dim = el.previousElementSibling
  if (!(dim instanceof HTMLElement)) return
  dim.style.transition = transition
  dim.style.opacity = y > 0 ? String(Math.max(0, 1 - y / el.offsetHeight)) : ''
}

function pullTo(el: HTMLElement, y: number, locked: boolean): void {
  dimFor(el, locked ? 0 : y, 'none')
  el.style.transition = 'none'
  el.style.translate = y > 0 ? `0 ${y}px` : ''
}

function grab(el: HTMLElement, y: number, locked: boolean): Drag {
  if (el.scrollTop > 0) return { startY: null, delta: 0, rise: 0 }
  const shown = pulledBy(el)
  if (shown > 0) pullTo(el, shown, locked)
  const delta = locked ? unresist(shown, LOCKED_ROOM) : shown
  return { startY: y - delta, delta, rise: 0 }
}

const heightOff = (el: HTMLElement): number => new DOMMatrix(getComputedStyle(el).transform).m42

function stopOpening(el: HTMLElement): number {
  const opening = typeof el.getAnimations === 'function' ? el.getAnimations() : []
  if (!opening.length) return 0
  const before = heightOff(el)
  for (const animation of opening) animation.cancel()
  return Math.max(0, before - heightOff(el))
}

interface Drag { startY: number | null, delta: number, rise: number }

function follow(el: HTMLElement, d: Drag, locked: boolean): boolean {
  if (el.scrollTop <= 0 && d.delta > 0 && !d.rise) d.rise = stopOpening(el)
  const shown = d.rise + (locked && d.delta > 0 ? resist(d.delta, LOCKED_ROOM) : d.delta)
  const pulling = shown > 0 && el.scrollTop <= 0
  if (!pulling) { d.delta = 0; d.rise = 0 }
  pullTo(el, pulling ? shown : 0, locked)
  return pulling
}

interface SheetProps { sheet: OpenSheet, covered: boolean }

function Sheet({ sheet, covered }: SheetProps) {
  const closeSheet = useUI(s => s.closeSheet)
  const dismissSheet = useUI(s => s.dismissSheet)
  const ref = useRef<HTMLDivElement>(null)
  const centerRef = useRef<HTMLDivElement>(null)
  const drag = useRef<Drag>({ startY: null, delta: 0, rise: 0 })
  const samples = useRef<DragSample[]>([])
  const startX = useRef<number | null>(null)
  const finger = useRef<number | null>(null)
  const locked = useRef(sheet.locked)
  const previousFocus = useRef<Element | null>(null)
  const titleId = useId()

  useLayoutEffect(() => { locked.current = sheet.locked })

  useLayoutEffect(() => {
    const dialog = ref.current || centerRef.current
    if (!dialog) return
    const heading = dialog.querySelector('h1, h2, h3')
    if (heading) {
      if (!heading.id) heading.id = titleId
      dialog.setAttribute('aria-labelledby', heading.id)
      return
    }
    dialog.removeAttribute('aria-labelledby')
    if (sheet.label) return
    const msg = 'Sheet opened an unnamed dialog: give it an h2/h3 or pass `label` to openSheet.'
    if (import.meta.env.DEV) throw new Error(msg)
    console.error(msg)
  })

  useLayoutEffect(() => {
    const dialog = ref.current || centerRef.current
    const layer = dialog?.parentElement, root = layer?.parentElement
    if (sheet.kind === 'full' || !root || !layer) return
    if ('swapping' in root.dataset) layer.firstElementChild?.setAttribute('data-steady', '')
    return () => {
      const left = useUI.getState().sheets.length
      const replaced = left >= root.childElementCount
      if (replaced) root.dataset.swapping = ''
      else playSheetExit(layer, { under: left === 0 })
    }
  }, [sheet.kind])

  useEffect(() => {
    previousFocus.current = typeof document !== 'undefined' ? document.activeElement : null
    const container = ref.current || centerRef.current
    if (container && typeof container.querySelectorAll === 'function') {
      const focusable = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR)
      if (focusable.length > 0 && typeof focusable[0]?.focus === 'function') {
        if (typeof document !== 'undefined' && !container.contains(document.activeElement)) {
          const chosen = container.querySelector<HTMLElement>('[data-sheet-focus]')
          const target = chosen ?? focusable[0]
          target.focus({ preventScroll: true })
        }
      } else if (typeof container.focus === 'function') {
        container.focus()
      }
    }
    return () => {
      const previous = previousFocus.current
      if (canFocus(previous)) {
        try { previous.focus() } catch (_) {}
      }
    }
  }, [])

  const onKeyDown = (e: ReactKeyboardEvent) => {
    if (e.key !== 'Tab') return
    const container = ref.current || centerRef.current
    if (!container || typeof container.querySelectorAll !== 'function') return
    const focusable = Array.from(container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR))
    if (!focusable.length) return
    const first = focusable[0]
    const last = focusable[focusable.length - 1]
    if (e.shiftKey) {
      if (document.activeElement === first || !container.contains(document.activeElement)) {
        e.preventDefault()
        last.focus()
      }
    } else {
      if (document.activeElement === last || !container.contains(document.activeElement)) {
        e.preventDefault()
        first.focus()
      }
    }
  }

  const onTouchStart = (e: ReactTouchEvent) => {
    const el = ref.current
    if (!el || e.touches.length > 1) return
    finger.current = e.touches[0].identifier
    samples.current = [{ y: e.touches[0].clientY, at: e.timeStamp }]
    const box = e.target instanceof Element ? e.target.closest('textarea') : null
    if ((box && box.scrollTop > 0) || (e.target instanceof Element && e.target.closest('input[type=range], [data-nodrag]'))) {
      drag.current = { startY: null, delta: 0, rise: 0 }
      return
    }
    drag.current = grab(el, e.touches[0].clientY, locked.current)
    startX.current = drag.current.delta > 0 ? null : e.touches[0].clientX
  }
  const onTouchMove = (e: TouchEvent) => {
    const el = ref.current, d = drag.current
    const touch = [...e.touches].find(held => held.identifier === finger.current)
    if (!el || !touch || d.startY === null) return
    d.delta = touch.clientY - d.startY
    if (startX.current !== null && d.delta !== 0) {
      const sideways = Math.abs(touch.clientX - startX.current) > Math.abs(d.delta)
      startX.current = null
      if (sideways) { d.startY = null; return }
    }
    if (follow(el, d, locked.current)) {
      e.preventDefault()
      samples.current = [...recentSamples(samples.current, e.timeStamp), { y: touch.clientY, at: e.timeStamp }]
    } else samples.current = []
  }
  const release = (flicked: boolean, headingUp = false) => {
    const el = ref.current, d = drag.current
    if (!el || d.startY === null) return
    const past = flicked || (d.delta > 90 && !headingUp)
    el.style.transition = wantsLessMotion() ? 'none' : 'translate var(--med) var(--ease)'
    if (past && !sheet.locked) closeSheet(sheet.id)
    else {
      dimFor(el, 0, 'opacity var(--med) var(--ease)')
      el.style.translate = ''
      if (past) dismissSheet(sheet.id)
    }
    d.startY = null
  }
  const onTouchEnd = (e: ReactTouchEvent) => {
    if ([...e.nativeEvent.touches].some(held => held.identifier === finger.current)) return
    release(isDownwardFlick(samples.current, e.timeStamp), isHeadingUp(samples.current, e.timeStamp))
  }
  const onTouchCancel = () => {
    drag.current.delta = 0
    release(false)
  }
  const onMouseDown = (e: ReactMouseEvent) => {
    if (e.button !== 0) return
    if (e.target instanceof Element && e.target.closest('input, textarea, [data-nodrag]')) {
      drag.current = { startY: null, delta: 0, rise: 0 }
      return
    }
    const el = ref.current
    if (!el) return
    drag.current = grab(el, e.clientY, locked.current)
  }
  const onMouseMove = (e: ReactMouseEvent) => {
    const el = ref.current, d = drag.current
    if (!el || d.startY === null) return
    d.delta = e.clientY - d.startY
    if (follow(el, d, locked.current)) e.preventDefault()
  }
  const onMouseUp = () => release(false)

  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.addEventListener('touchmove', onTouchMove, { passive: false })
    window.addEventListener('mouseup', onMouseUp)
    return () => {
      el.removeEventListener('touchmove', onTouchMove)
      window.removeEventListener('mouseup', onMouseUp)
    }
  }, [])

  const close = () => closeSheet(sheet.id)
  const backdrop = <div className="mback" role="presentation" aria-hidden="true" onClick={() => dismissSheet(sheet.id)} />
  const role = sheet.kind === 'center' ? 'alertdialog' : 'dialog'
  if (sheet.kind === 'full') {
    return (
      <div className="fullsheet" inert={covered} ref={centerRef} role={role} aria-modal="true" aria-label={sheet.label} tabIndex={-1} onKeyDown={onKeyDown}>
        <div className="fullsheet-in">{sheet.render(close)}</div>
      </div>
    )
  }
  if (sheet.kind === 'center') {
    return (
      <div inert={covered}>
        {backdrop}
        <div className="center" ref={centerRef} role={role} aria-modal="true" aria-label={sheet.label} tabIndex={-1} onKeyDown={onKeyDown}>
          {sheet.render(close)}
        </div>
      </div>
    )
  }
  return (
    <div inert={covered}>
      {backdrop}
      <div className="sheet" ref={ref} role={role} aria-modal="true" aria-label={sheet.label} tabIndex={-1} onKeyDown={onKeyDown}
        onTouchStart={onTouchStart} onTouchEnd={onTouchEnd} onTouchCancel={onTouchCancel}
        onMouseDown={onMouseDown} onMouseMove={onMouseMove} onMouseUp={onMouseUp} onMouseLeave={onMouseUp}>
        <div className="grab" />
        {sheet.render(close)}
      </div>
    </div>
  )
}

interface ModalsProps { host?: ReturnType<typeof createModalsHost> }

export default function Modals({ host }: ModalsProps = {}) {
  const sheets = useUI(s => s.sheets)
  const modalRoot = useRef<HTMLDivElement>(null)
  const open = sheets.length > 0

  useLayoutEffect(() => { delete modalRoot.current?.dataset.swapping }, [sheets])

  useLayoutEffect(() => {
    if (!open || !modalRoot.current) return
    const made = new Set<Element>()
    const kept = new Map<Element | null, Element>()
    const parents: Element[] = []
    for (let node: HTMLElement = modalRoot.current; node.parentElement && node !== document.body; node = node.parentElement) {
      kept.set(node.parentElement, node)
      parents.push(node.parentElement)
    }
    const shut = (sibling: Element) => {
      if (kept.get(sibling.parentElement) === sibling || made.has(sibling)) return
      if (sibling.hasAttribute('inert') || sibling.hasAttribute('data-over-modals')) return
      sibling.setAttribute('inert', '')
      made.add(sibling)
    }
    for (const parent of parents) for (const sibling of parent.children) shut(sibling)
    const watch = typeof MutationObserver === 'function' && new MutationObserver(records => {
      for (const r of records) for (const n of r.addedNodes) if (n instanceof Element && n.parentElement === r.target) shut(n)
    })
    if (watch) for (const parent of parents) watch.observe(parent, { childList: true })
    return () => {
      if (watch) watch.disconnect()
      made.forEach(el => el.removeAttribute('inert'))
    }
  }, [open])

  useEffect(() => (open && modalRoot.current ? liftAboveKeyboard(modalRoot.current) : undefined), [open])

  useEffect(() => {
    const dispose = createSheetHistory(host ?? createModalsHost())
    return dispose
  }, [host])

  useEffect(() => {
    if (!sheets.length) return
    const onKey = (e: KeyboardEvent) => { const top = useUI.getState().sheets.at(-1); if (e.key === 'Escape' && top) useUI.getState().dismissSheet(top.id) }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [sheets.length])
  useEffect(() => {
    if (!open) return
    let holdStartedOn: EventTarget | null = null
    const blockCarriedEnter = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      if (!e.repeat) holdStartedOn = e.target
      else if (e.target !== holdStartedOn) { e.preventDefault(); e.stopPropagation() }
    }
    window.addEventListener('keydown', blockCarriedEnter, true)
    return () => window.removeEventListener('keydown', blockCarriedEnter, true)
  }, [open])
  useEffect(() => {
    if (!sheets.length) return
    const y = window.scrollY || 0
    const b = document.body.style
    b.position = 'fixed'; b.top = -y + 'px'; b.left = '0'; b.right = '0'; b.width = '100%'
    return () => {
      b.position = b.top = b.left = b.right = b.width = ''
      window.scrollTo(0, y)
    }
  }, [sheets.length > 0])

  if (!sheets.length) return null
  return (
    <div id="modal-root" className="open" ref={modalRoot}>
      {sheets.map((s, i) => <Sheet key={s.id} sheet={s} covered={i < sheets.length - 1} />)}
    </div>
  )
}
