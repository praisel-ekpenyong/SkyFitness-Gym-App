const SMALLEST_KEYBOARD = 80

export function liftAboveKeyboard(layer: HTMLElement): () => void {
  const view = window.visualViewport
  if (!view) return () => {}
  let lifted = 0
  const place = () => {
    const covered = Math.round(layer.getBoundingClientRect().bottom - view.offsetTop - view.height)
    const next = view.scale < 1.01 && covered > SMALLEST_KEYBOARD ? covered : 0
    if (next === lifted) return
    const rose = next > lifted
    lifted = next
    layer.style.setProperty('--kb', next + 'px')
    const field = document.activeElement
    if (rose && field && layer.contains(field)) field.scrollIntoView({ block: 'nearest' })
  }
  place()
  view.addEventListener('resize', place)
  view.addEventListener('scroll', place)
  return () => {
    view.removeEventListener('resize', place)
    view.removeEventListener('scroll', place)
  }
}
