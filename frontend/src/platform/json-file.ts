import { MOBILE, shareExport } from './mobile.ts'

const SHARE_CANCELLED = 'Share canceled'
const DOWNLOAD_READ_MS = 60_000

export async function saveJsonFile(name: string, json: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  if (MOBILE) {
    try { await shareExport(json, name); return 'shared' } catch (e) {
      return e instanceof Error && e.message === SHARE_CANCELLED ? 'cancelled' : 'failed'
    }
  }
  const blob = new Blob([json], { type: 'application/json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = name
  a.click()
  setTimeout(() => URL.revokeObjectURL(url), DOWNLOAD_READ_MS)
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
