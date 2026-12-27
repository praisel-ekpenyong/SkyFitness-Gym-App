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

  describe('in a phone browser', () => {
    const phone = (/** @type {any} */ more) => vi.stubGlobal('navigator', { userAgent: 'iPhone', maxTouchPoints: 5, ...more })
    const watchDownload = () => {
      vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:x')
      return vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})
    }
    afterEach(() => { vi.unstubAllGlobals() })

    it('shares the file when the browser can', async () => {
      const share = vi.fn(async (/** @type {any} */ _data) => {}), click = watchDownload()
      phone({ canShare: () => true, share })
      const { saveJsonFile, sharesFiles } = await load(false)
      expect(sharesFiles()).toBe(true)
      expect(await saveJsonFile('a.json', '{}')).toBe('shared')
      const [file] = share.mock.calls[0][0].files
      expect([file.name, await file.text()]).toEqual(['a.json', '{}'])
      expect(click).not.toHaveBeenCalled()
    })

    it('downloads nothing when the lifter closes the share menu', async () => {
      const click = watchDownload()
      phone({ canShare: () => true, share: async () => { throw new DOMException('closed', 'AbortError') } })
      const { saveJsonFile } = await load(false)
      expect(await saveJsonFile('a.json', '{}')).toBe('cancelled')
      expect(click).not.toHaveBeenCalled()
    })

    it.each([
      ['refuses the file type', { canShare: () => false }],
      ['has no share menu', {}],
      ['fails to share', { canShare: () => true, share: async () => { throw new DOMException('no', 'NotAllowedError') } }],
    ])('downloads when the browser %s', async (_why, more) => {
      const click = watchDownload()
      phone(more)
      const { saveJsonFile } = await load(false)
      expect(await saveJsonFile('a.json', '{}')).toBe('downloaded')
      expect(click).toHaveBeenCalledOnce()
    })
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
