import { useUI } from '../store/useUI.ts'
export default function Toast() {
  const msg = useUI(s => s.toastMsg)
  return <div id="toast" data-over-modals="" className={msg ? 'show' : ''}>{msg}</div>
}
