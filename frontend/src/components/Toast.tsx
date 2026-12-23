import { useState } from 'react'
import { useUI } from '../store/useUI.ts'

export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  const [shown, setShown] = useState(msg)
  if (msg && msg !== shown) setShown(msg)
  const clearOnceFaded = () => { if (!msg) setShown('') }
  return <output id="toast" data-over-modals="" className={msg ? 'show' : ''} onTransitionEnd={clearOnceFaded}>{shown}</output>
}
