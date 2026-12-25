import { t } from '../lib/i18n.ts'

export default function ClosestNote({ on }: { on: boolean }) {
  return on ? <p className="para">{t('No exercise matches every word. These are the closest.')}</p> : null
}
