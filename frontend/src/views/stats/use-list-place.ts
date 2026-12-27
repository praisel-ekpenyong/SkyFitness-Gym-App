import { useEffect, useRef } from 'react'

export function useListPlace(open: string | null) {
  const place = useRef(0)
  useEffect(() => { window.scrollTo(0, open ? 0 : place.current) }, [open])
  const keepPlace = () => { place.current = window.scrollY }
  const forgetPlace = () => { place.current = 0 }
  return { keepPlace, forgetPlace }
}
