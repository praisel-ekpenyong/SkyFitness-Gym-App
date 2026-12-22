export function createBrowserHistoryAdapter({
  history: h = history,
  location: loc = location,
  win = window,
}: {
  history?: Pick<History, 'pushState' | 'go'>
  location?: Pick<Location, 'href'>
  win?: Pick<Window, 'addEventListener' | 'removeEventListener'>
} = {}) {
  return {
    href: () => loc.href,
    push: () => h.pushState({ skySheet: true }, ''),
    rewind: (count: number) => h.go(-count),
    onPop: (handler: EventListener): (() => void) => {
      win.addEventListener('popstate', handler)
      return () => win.removeEventListener('popstate', handler)
    },
  }
}
