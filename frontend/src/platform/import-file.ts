import { createAppleHealthBodyweightParser, parseImport } from '../lib/import-csv.ts'
import type { Catalogue } from '../lib/catalogue.ts'
import type { Unit } from '../lib/types.ts'

const READ_CHUNK_SIZE = 64 * 1024

const abortError = () => new DOMException('The operation was aborted', 'AbortError')
const throwIfAborted = (signal: AbortSignal | undefined) => {
  if (signal?.aborted) throw signal.reason instanceof Error ? signal.reason : abortError()
}

const XML_OPENERS: string[] = ['<?xml', '<!DOCTYPE', '<HealthData', '<Record']

const xmlOrCsv = (head: string): 'xml' | 'csv' | '' => {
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

const eofModeFor = (undecided: string): 'xml' | 'csv' => {
  const first = undecided.search(/\S/)
  return first >= 0 && xmlOrCsv(undecided.slice(first)) === '' ? 'xml' : 'csv'
}

export async function importFile(
  file: File,
  catalogue: Catalogue,
  { unit = 'kg', signal, onProgress = () => {} }: { unit?: Unit, signal?: AbortSignal, onProgress?: (progress: { loaded: number, total: number }) => void } = {},
) {
  const total = Number.isFinite(file.size) ? file.size : 0
  const decoder = new TextDecoder()
  let loaded = 0
  let mode = ''
  let undecided = ''
  let csv = ''
  const xmlParser = { current: null } as { current: ReturnType<typeof createAppleHealthBodyweightParser> | null }

  const beginXml = () => {
    xmlParser.current = createAppleHealthBodyweightParser({ unit })
    xmlParser.current.write(undecided)
  }

  const acceptText = (chunk: string) => {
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

  const consume = (bytes: Uint8Array) => {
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
