function copyLiveState(from: Element, to: Element): void {
  const before = [from, ...from.querySelectorAll('*')], after = [to, ...to.querySelectorAll('*')]
  const scrolled = before.map(el => [el.scrollLeft, el.scrollTop])
  after.forEach((el, i) => {
    const source = before[i], [left = 0, top = 0] = scrolled[i] ?? []
    if (left) el.scrollLeft = left
    if (top) el.scrollTop = top
    if (el instanceof HTMLInputElement && source instanceof HTMLInputElement && el.type !== 'file') el.value = source.value
    if (el instanceof HTMLTextAreaElement && source instanceof HTMLTextAreaElement) el.value = source.value
  })
}

export function playSheetExit(sheet: HTMLElement, { under }: { under: boolean }): void {
  if (typeof sheet.getAnimations !== 'function') return
  const host = document.createElement('div')
  host.className = 'sheet-exit'
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  const ghost = sheet.cloneNode(true)
  if (!(ghost instanceof HTMLElement)) return
  const layers = (root: HTMLElement) => [root, ...root.children].filter(el => el instanceof HTMLElement)
  const live = layers(sheet).map(el => { const { opacity, transform } = getComputedStyle(el); return { opacity, transform } })
  layers(ghost).forEach((el, i) => { Object.assign(el.style, live[i]) })
  host.append(ghost)
  if (under) document.body.prepend(host)
  else document.body.append(host)
  const leaving = host.getAnimations({ subtree: true })
  if (!leaving.length) { host.remove(); return }
  copyLiveState(sheet, ghost)
  void Promise.allSettled(leaving.map(a => a.finished)).then(() => host.remove())
}
