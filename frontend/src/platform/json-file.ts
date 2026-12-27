import { MOBILE, shareExport } from './mobile.ts'
import { phoneBrowser } from './install.ts'

const SHARE_CANCELLED = 'Share canceled'
const DOWNLOAD_READ_MS = 60_000

const jsonFile = (name: string, json: string) => new File([json], name, { type: 'application/json' })

const canShare = (file: File): boolean => phoneBrowser() !== null && !!navigator.canShare?.({ files: [file] })

export const sharesFiles = (): boolean => MOBILE || canShare(jsonFile('sky.json', '{}'))

async function shareOnWeb(file: File): Promise<'shared' | 'cancelled' | null> {
  try { await navigator.share({ files: [file] }); return 'shared' } catch (e) {
    return e instanceof Error && e.name === 'AbortError' ? 'cancelled' : null
  }
}

export async function saveJsonFile(name: string, json: string): Promise<'shared' | 'downloaded' | 'cancelled' | 'failed'> {
  if (MOBILE) {
    try { await shareExport(json, name); return 'shared' } catch (e) {
      return e instanceof Error && e.message === SHARE_CANCELLED ? 'cancelled' : 'failed'
    }
  }
  const file = jsonFile(name, json)
  const outcome = canShare(file) ? await shareOnWeb(file) : null
  if (outcome) return outcome
  const url = URL.createObjectURL(file)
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
