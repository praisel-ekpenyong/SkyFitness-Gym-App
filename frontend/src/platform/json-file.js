import { MOBILE, shareExport } from './mobile.js'

/**
 * @param {string} name
 * @param {string} json
 * @returns {Promise<'shared' | 'downloaded' | 'failed'>}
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
