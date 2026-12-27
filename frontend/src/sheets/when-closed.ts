import { useUI } from '../store/useUI.ts'

export function whenClosed({ id }: { id: string }, onClosed: () => void) {
  const stop = useUI.subscribe(({ sheets }) => {
    if (sheets.some(sheet => sheet.id === id)) return
    stop()
    onClosed()
  })
}
