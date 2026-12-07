import { MOBILE, shareExport } from './mobile.js'

/**
 * Saves a JSON file: the OS share sheet on mobile builds, a browser download on the web.
 * WKWebView can't do blob-URL downloads, so the mobile build hands the file to the share sheet instead.
 * @param {string} name - File name, including extension.
 * @param {string} json - Serialized JSON text.
 * @returns {Promise<'shared' | 'downloaded' | 'failed'>} 'failed' only when the mobile share sheet rejects.
 */
export async function saveJsonFile(name, json) {
  if (MOBILE) {
    try { await shareExport(json, name); return 'shared' } catch (e) { return 'failed' }
  }
  const blob = new Blob([json], { type: 'application/json' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob)
  a.download = name
  a.click()
  URL.revokeObjectURL(a.href)
  return 'downloaded'
}

/**
 * Reads a picked file as text.
 * @param {File} file
 * @returns {Promise<string>}
 */
export function readTextFile(file) {
  return new Promise((resolve, reject) => {
    const rd = new FileReader()
    rd.onload = () => resolve(/** @type {string} */ (rd.result))
    rd.onerror = () => reject(rd.error)
    rd.readAsText(file)
  })
}
