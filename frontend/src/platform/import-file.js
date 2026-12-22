import { createAppleHealthBodyweightParser, parseImport } from '../lib/import-csv.ts'

const READ_CHUNK_SIZE = 64 * 1024

const abortError = () => new DOMException('The operation was aborted', 'AbortError')
/** @param {AbortSignal | undefined} signal */
const throwIfAborted = signal => {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : abortError()
}

/** @type {string[]} */
const XML_OPENERS = ['<?xml', '<!DOCTYPE', '<HealthData', '<Record']

/**
 * @param {string} head
 * @returns {'xml' | 'csv' | ''}
 */
const xmlOrCsv = head => {
  if (!head.startsWith('<')) return 'csv'
  let prefixOfOpener = false
  for (const opener of XML_OPENERS) {
    if (head.startsWith(opener)) {
      const next = head[opener.length]
      if (next === undefined) return ''
      return /[\s>/?]/.test(next) ? 'xml' : 'csv'
    }
    if (opener.startsWith(head)) prefixOfOpener = true
  }
  return prefixOfOpener ? '' : 'csv'
}

/**
 * @param {string} undecided
 * @returns {'xml' | 'csv'}
 */
const eofModeFor = undecided => {
  const first = undecided.search(/\S/)
  return first >= 0 && xmlOrCsv(undecided.slice(first)) === '' ? 'xml' : 'csv'
}

/**
 * @param {File} file
 * @param {import('../lib/catalogue.ts').Catalogue} catalogue
 * @param {{ unit?: import('../lib/types.ts').Unit, signal?: AbortSignal, onProgress?: (progress: { loaded: number, total: number }) => void }} [options]
 */
export async function importFile(file, catalogue, { unit = 'kg', signal, onProgress = () => {} } = {}) {
  const total = Number.isFinite(file.size) ? file.size : 0
  const decoder = new TextDecoder()
  let loaded = 0
  let mode = ''
  let undecided = ''
  let csv = ''
  const xmlParser = /** @type {{ current: ReturnType<typeof createAppleHealthBodyweightParser> | null }} */ ({ current: null })

  const beginXml = () => {
    xmlParser.current = createAppleHealthBodyweightParser({ unit })
    xmlParser.current.write(undecided)
  }

  /** @param {string} chunk */
  const acceptText = chunk => {
    if (!mode) {
      undecided += chunk
      const first = undecided.search(/\S/)
      if (first < 0) return
      const decision = xmlOrCsv(undecided.slice(first))
      if (!decision) return
      mode = decision
      if (mode === 'xml') beginXml()
      else csv = undecided
      undecided = ''
    } else if (mode === 'xml') xmlParser.current?.write(chunk)
    else csv += chunk
  }

  /** @param {Uint8Array} bytes */
  const consume = bytes => {
    loaded += bytes.byteLength
    acceptText(decoder.decode(bytes, { stream: true }))
    onProgress({ loaded, total })
  }

  const finishUndecided = () => {
    if (mode) return
    mode = eofModeFor(undecided)
    if (mode === 'xml') beginXml()
    else csv = undecided
  }

  onProgress({ loaded, total })
  throwIfAborted(signal)

  if (typeof file.stream === 'function') {
    const reader = file.stream().getReader()
    const cancelRead = () => { reader.cancel().catch(() => {}) }
    signal?.addEventListener('abort', cancelRead, { once: true })
    try {
      while (true) {
        throwIfAborted(signal)
        const { value, done } = await reader.read()
        if (done) break
        throwIfAborted(signal)
        consume(value)
      }
    } catch (error) {
      await reader.cancel(error).catch(() => {})
      throw error
    } finally {
      signal?.removeEventListener('abort', cancelRead)
      reader.releaseLock()
    }
  } else {
    for (let offset = 0; offset < total; offset += READ_CHUNK_SIZE) {
      throwIfAborted(signal)
      const end = Math.min(offset + READ_CHUNK_SIZE, total)
      consume(new Uint8Array(await file.slice(offset, end).arrayBuffer()))
    }
  }

  throwIfAborted(signal)
  acceptText(decoder.decode())
  finishUndecided()
  if (mode === 'xml') {
    if (!xmlParser.current) throw new SyntaxError('Malformed Apple Health XML')
    return xmlParser.current.finish()
  }
  return parseImport(csv, catalogue, { unit })
}
