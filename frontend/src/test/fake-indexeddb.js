import { vi } from 'vitest'

export function fakeIndexedDB({ openFailures = 0, openErrorName = 'UnknownError', failRead = false, failWrite = false, failCommit = false, failTransaction = false, noStore = false } = {}) {
  const records = new Map()
  const stores = new Set()
  let failuresLeft = openFailures
  let closes = 0
  let opens = 0
  const connect = (opened = closes) => ({
    createObjectStore: name => { stores.add(name) },
    transaction(name, mode = 'readonly') {
      if (failTransaction || opened < closes) throw new DOMException('The database connection is closing', 'InvalidStateError')
      if (!stores.has(name)) throw new DOMException('No such store', 'NotFoundError')
      const tx = {}
      tx.objectStore = () => ({
        get(key) {
          const req = {}
          setTimeout(() => {
            if (failRead) { req.error = new Error('read failed'); req.onerror() } else { req.result = records.get(key); req.onsuccess() }
          })
          return req
        },
        put(value, key) {
          if (mode !== 'readwrite') throw new DOMException('The transaction is read-only', 'ReadOnlyError')
          setTimeout(() => {
            if (failWrite) { tx.error = new Error('write failed'); tx.onerror() } else if (failCommit) { tx.error = new DOMException('Disk full', 'QuotaExceededError'); tx.onabort?.() } else { records.set(key, structuredClone(value)); tx.oncomplete() }
          })
          return {}
        },
      })
      return tx
    },
  })
  vi.stubGlobal('indexedDB', {
    open() {
      opens++
      const req = {}
      setTimeout(() => {
        if (failuresLeft > 0) { failuresLeft--; req.error = new DOMException('open failed', openErrorName); req.onerror(); return }
        req.result = connect()
        if (stores.size === 0 && !noStore) req.onupgradeneeded()
        req.onsuccess()
      })
      return req
    },
  })
  const setFaults = faults => {
    failuresLeft = faults.openFailures ?? 0
    failRead = faults.failRead ?? false
    failWrite = faults.failWrite ?? false
  }
  const closeConnections = ({ failReopens = failuresLeft } = {}) => {
    closes++
    failuresLeft = failReopens
  }
  return { records, setFaults, closeConnections, opens: () => opens }
}
