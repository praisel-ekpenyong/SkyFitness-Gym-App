export function createBrowserHistoryAdapter({
  history: h = history,
  location: loc = location,
  win = window,
} = {}) {
  return {
    href: () => loc.href,
    push: () => h.pushState({ skySheet: true }, ''),
    /** @param {number} count */
    rewind: count => h.go(-count),
    /**
     * @param {EventListener} handler
     * @returns {() => void}
     */
    onPop: handler => {
      win.addEventListener('popstate', handler)
      return () => win.removeEventListener('popstate', handler)
    },
  }
}
