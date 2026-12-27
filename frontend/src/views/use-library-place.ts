import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useUI } from '../store/useUI.ts'
import type { LibraryPlace } from '../store/useUI.ts'

export function useKeptPlace(): LibraryPlace | null {
  const { search } = useLocation()
  const [kept] = useState(() => {
    const { library } = useUI.getState()
    return library?.search === search ? library : null
  })
  return kept
}

export function useKeepPlace(kept: LibraryPlace | null, list: string, { q, picked }: Pick<LibraryPlace, 'q' | 'picked'>): void {
  const { search } = useLocation()
  const keep = useUI(s => s.keepLibrary)
  const opened = useRef<string | null>(list)
  useLayoutEffect(() => {
    const back = opened.current === list
    if (!back) opened.current = null
    window.scrollTo(0, back ? kept?.y ?? 0 : 0)
  }, [list, kept])
  useEffect(() => { keep({ search, q, picked }) }, [keep, search, q, picked])
  useLayoutEffect(() => () => keep({ y: window.scrollY }), [keep])
}
