type Pair = [source: Element, copy: Element]

function offScreen(el: Element): number {
  if (!(el instanceof HTMLElement)) return 0
  const { top, bottom, height } = el.getBoundingClientRect()
  return bottom < 0 || top > window.innerHeight ? height : 0
}

function copyOnScreen(source: Element, pairs: Pair[]): Element {
  const hidden = offScreen(source)
  if (source instanceof SVGElement) return cloned(source, true)
  const copy = cloned(source, false)
  if (hidden) {
    if (copy instanceof HTMLElement) copy.style.height = hidden + 'px'
    return copy
  }
  pairs.push([source, copy])
  for (const child of source.childNodes) copy.append(child instanceof Element ? copyOnScreen(child, pairs) : child.cloneNode())
  return copy
}

function cloned(source: Element, deep: boolean): Element {
  const copy = source.cloneNode(deep)
  if (!(copy instanceof Element)) throw new Error('A copied element is always an element.')
  return copy
}

function copyLiveState(pairs: Pair[]): void {
  const scrolled = pairs.map(([source]) => [source.scrollLeft, source.scrollTop])
  pairs.forEach(([source, copy], i) => {
    const [left = 0, top = 0] = scrolled[i] ?? []
    if (left) copy.scrollLeft = left
    if (top) copy.scrollTop = top
    if (copy instanceof HTMLInputElement && source instanceof HTMLInputElement && copy.type !== 'file') copy.value = source.value
    if (copy instanceof HTMLTextAreaElement && source instanceof HTMLTextAreaElement) copy.value = source.value
  })
}

export function playSheetExit(sheet: HTMLElement, { under }: { under: boolean }): void {
  if (typeof sheet.getAnimations !== 'function') return
  const host = document.createElement('div')
  host.className = 'sheet-exit'
  host.inert = true
  host.setAttribute('aria-hidden', 'true')
  const pairs: Pair[] = []
  const ghost = copyOnScreen(sheet, pairs)
  if (!(ghost instanceof HTMLElement)) return
  const layers = (root: HTMLElement) => [root, ...root.children].filter(el => el instanceof HTMLElement)
  const live = layers(sheet).map(el => { const { opacity, transform } = getComputedStyle(el); return { opacity, transform } })
  layers(ghost).forEach((el, i) => { Object.assign(el.style, live[i]) })
  host.append(ghost)
  if (under) document.body.prepend(host)
  else document.body.append(host)
  const leaving = host.getAnimations({ subtree: true })
  if (!leaving.length) { host.remove(); return }
  copyLiveState(pairs)
  void Promise.allSettled(leaving.map(a => a.finished)).then(() => host.remove())
}
