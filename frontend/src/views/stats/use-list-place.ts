import { useEffect, useRef } from 'react'
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom'

type Address = Record<string, string>

export function useListPlace(open: string | null, listAt: Address) {
  const nav = useNavigate()
  const state: unknown = useLocation().state
  const [, setParams] = useSearchParams()
  const place = useRef(0)
  useEffect(() => { window.scrollTo(0, open ? 0 : place.current) }, [open])
  const fromList = !!state && typeof state === 'object' && 'fromList' in state
  const show = (address: Address) => {
    if (!open) place.current = window.scrollY
    setParams(address, { replace: !!open, state: open ? state : { fromList: true } })
  }
  const close = () => { if (fromList) void nav(-1); else setParams(listAt, { replace: true }) }
  const closeToTop = () => { place.current = 0; close() }
  return { show, close, closeToTop }
}
