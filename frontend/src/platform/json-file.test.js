// @vitest-environment happy-dom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest'

const cap = vi.hoisted(() => ({ shared: /** @type {any[]} */ ([]), shareError: /** @type {Error | null} */ (null) }))
vi.mock('@capacitor/filesystem', () => ({
  Filesystem: { writeFile: async () => ({ uri: 'file:///cache/a.json' }) },
  Directory: { Cache: 'CACHE' },
  Encoding: { UTF8: 'utf8' },
}))
vi.mock('@capacitor/share', () => ({
  Share: { share: async (/** @type {any} */ o) => { if (cap.shareError) throw cap.shareError; cap.shared.push(o) } },
}))

const load = async (/** @type {boolean} */ mobile) => {
  vi.resetModules()
  vi.stubEnv('VITE_MOBILE', mobile ? '1' : '')
  return import('./json-file.ts')
}

describe('saveJsonFile', () => {
  beforeEach(() => { cap.shared = []; cap.shareError = null })
  afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); vi.restoreAllMocks() })

  it('downloads through an anchor on the web, and frees the file only once the browser has had time to read it', async () => {
    vi.useFakeTimers()
    const { saveJsonFile } = await load(false)
    let createdBlob = null
    const create = vi.fn((/** @type {any} */ blob) => { createdBlob = blob; return 'blob:x' }), revoke = vi.fn()
    vi.spyOn(URL, 'createObjectURL').mockImplementation(create)
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(revoke)
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(function () {
      expect(/** @type {HTMLAnchorElement} */ (this).download).toBe('a.json')
    })
    expect(await saveJsonFile('a.json', '{}')).toBe('downloaded')
    expect(createdBlob.type).toBe('application/json')
    expect(await createdBlob.text()).toBe('{}')
    expect(click).toHaveBeenCalledOnce()
    vi.advanceTimersByTime(30_000)
    expect(revoke).not.toHaveBeenCalled()
    vi.advanceTimersByTime(30_000)
    expect(revoke).toHaveBeenCalledWith('blob:x')
    expect(cap.shared).toEqual([])
  })

  it('goes through the share sheet on mobile', async () => {
    const { saveJsonFile } = await load(true)
    expect(await saveJsonFile('a.json', '{}')).toBe('shared')
    expect(cap.shared).toEqual([{ title: 'a.json', url: 'file:///cache/a.json' }])
  })

  it('tells a share the lifter cancelled apart from a failure', async () => {
    const { saveJsonFile } = await load(true)
    cap.shareError = new Error('Share canceled')
    expect(await saveJsonFile('a.json', '{}')).toBe('cancelled')
  })

  it('reports failed when the share sheet rejects', async () => {
    const { saveJsonFile } = await load(true)
    cap.shareError = new Error('cancelled')
    expect(await saveJsonFile('a.json', '{}')).toBe('failed')
  })
})

describe('readTextFile', () => {
  it('resolves with the file text', async () => {
    const { readTextFile } = await load(false)
    expect(await readTextFile(new File(['hello'], 'a.txt'))).toBe('hello')
  })

  it('rejects with the reader error when the read fails', async () => {
    const { readTextFile } = await load(false)
    const failure = new Error('read failed')
    const original = globalThis.FileReader
    globalThis.FileReader = class {
      readAsText() {
        this.error = failure
        if (this.onerror) this.onerror()
      }
    }
    try {
      await expect(readTextFile(new File(['hello'], 'a.txt'))).rejects.toThrow('read failed')
    } finally {
      globalThis.FileReader = original
    }
  })
})
