import { MOBILE, shareExport } from './mobile.ts'

const SHARE_CANCELLED = 'Share canceled'

export async function saveJsonFile(name: string, json: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  if (MOBILE) {
    try { await shareExport(json, name); return 'shared' } catch (e) {
      return e instanceof Error && e.message === SHARE_CANCELLED ? 'cancelled' : 'failed'
    }
  }
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
  return 'downloaded'
}

export function readTextFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const rd = new FileReader()
    rd.onload = () => resolve(rd.result as string)
    rd.onerror = () => reject(rd.error)
    rd.readAsText(file)
  })
}
