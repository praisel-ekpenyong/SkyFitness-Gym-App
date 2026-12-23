import { Button } from '../components/ui.tsx'
import { useUI } from '../store/useUI.ts'
import { t } from '../lib/i18n.ts'

interface ConfirmOptions {
  title?: string
  message?: string
  confirmText?: string
  cancelText?: string
  danger?: boolean
  onConfirm?: () => void
}
interface ConfirmDialogProps extends ConfirmOptions { close: () => void }

function ConfirmDialog({ title, message, confirmText, cancelText, danger, onConfirm, close }: ConfirmDialogProps) {
  return (
    <div className="confirm">
      {title && <h3>{title}</h3>}
      <div className="confirm-msg">{message}</div>
      <button className={'btn ' + (danger ? 'danger' : 'primary')} onClick={() => { close(); if (onConfirm) onConfirm() }}>
        {confirmText || t('Confirm')}
      </button>
      <Button variant="ghost" onClick={close}>{cancelText || t('Cancel')}</Button>
    </div>
  )
}

export function confirmSheet(opts: ConfirmOptions) {
  useUI.getState().openSheet(close => <ConfirmDialog {...opts} close={close} />, { kind: 'center', label: opts.title || t('Confirm') })
}
