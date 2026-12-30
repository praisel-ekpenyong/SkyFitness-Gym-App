import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import fs from 'node:fs'
import path from 'node:path'
import { stampWorker } from '../scripts/sw-version.ts'

const ORIGIN = 'https://sky.app'
const PINNED = 'https://cdn.jsdelivr.net/gh/hasaneyldrm/exercises-dataset@7455efae41b330c265e7cd4b78dfa848e7ce5ebd'

function fakeCacheStorage() {
  const stores = new Map()
  const fullCaches = new Set()
  const keyOf = req => new URL(typeof req === 'string' ? req : req.url, ORIGIN).href
  const cacheOf = name => {
    if (!stores.has(name)) stores.set(name, new Map())
    const entries = stores.get(name)
    return {
      match: async req => entries.get(keyOf(req))?.clone(),
      put: async (req, res) => {
        if (fullCaches.has(name)) throw new DOMException('full', 'QuotaExceededError')
        entries.set(keyOf(req), res)
      },
      addAll: async reqs => {
        const responses = await Promise.all(reqs.map(r => fetch(new Request(keyOf(r)))))
        responses.forEach((res, i) => {
          if (!res.ok) throw new TypeError(`addAll: ${res.status} for ${reqs[i]}`)
        })
        responses.forEach((res, i) => entries.set(keyOf(reqs[i]), res))
      },
      keys: async () => [...entries.keys()].map(url => new Request(url)),
      delete: async req => entries.delete(keyOf(req)),
    }
  }
  return {
    stores,
    fullCaches,
    open: async name => cacheOf(name),
    keys: async () => [...stores.keys()],
    has: async name => stores.has(name),
    delete: async name => stores.delete(name),
    match: async req => {
      for (const name of stores.keys()) {
        const hit = await cacheOf(name).match(req)
        if (hit) return hit
      }
    },
  }
}

const image = body => new Response(body, { headers: { 'content-type': 'image/gif' } })
const page = () => new Response('<html>Sky</html>', { headers: { 'content-type': 'text/html' } })
const settle = () => new Promise(resolve => setTimeout(resolve, 0))

describe('Sky Service Worker (sw.js)', () => {
  let listeners
  let caches
  let skipWaiting
  let claim

  function loadServiceWorker(build) {
    const shipped = fs.readFileSync(path.resolve(import.meta.dirname, '../public/sw.js'), 'utf-8')
    const code = build ? stampWorker(shipped, build) : shipped
    const loaded = {}
    const self = {
      addEventListener: (type, fn) => { loaded[type] = fn },
      skipWaiting,
      clients: { claim },
    }
    new Function('self', 'caches', 'location', code)(self, caches, { origin: ORIGIN })
    return loaded
  }

  async function lifecycle(type, worker = listeners) {
    let pending
    worker[type]({ waitUntil: p => { pending = p } })
    await pending
  }

  const lost = new Set()
  const fallenBack = new Set()
  const filesOf = v => [`assets/index-${v}.js`, `assets/Plan-${v}.js`, `assets/index-${v}.css`, 'manifest.json']
  const pageOf = v => `<script type="module" src="./assets/index-${v}.js"></script><link rel="stylesheet" href="./assets/index-${v}.css">`

  function deploy(v, html = pageOf(v)) {
    vi.mocked(fetch).mockImplementation(async input => {
      const { pathname } = new URL(typeof input === 'string' ? input : input.url, ORIGIN)
      if (lost.has(pathname)) throw new TypeError('signal lost')
      if (fallenBack.has(pathname)) return new Response(html, { headers: { 'content-type': 'text/html' } })
      if (pathname.startsWith('/assets/') && !pathname.includes(v)) return new Response('', { status: 404 })
      if (pathname.startsWith('/assets/') || pathname === '/manifest.json') return new Response(`${v}:${pathname}`)
      return new Response(html)
    })
  }

  async function update(v, html) {
    deploy(v, html)
    const next = loadServiceWorker({ version: v, files: filesOf(v) })
    try {
      await lifecycle('install', next)
    } catch {
      return false
    }
    await lifecycle('activate', next)
    listeners = next
    return true
  }

  function goOffline() {
    vi.mocked(fetch).mockImplementation(async () => { throw new TypeError('offline') })
  }

  const openPage = () => get(`${ORIGIN}/plan`, { headers: { accept: 'text/html' } }, 'navigate')
  const openLatest = () => get(`${ORIGIN}/?latest=1`, { headers: { accept: 'text/html' } }, 'navigate')
  const versionsKept = async () => (await caches.keys()).filter(name => !['sky-media-v1', 'sky-photos-v1', 'sky-versions'].includes(name))

  async function get(url, init, mode) {
    let responded
    const request = new Request(url, init)
    if (mode) Object.defineProperty(request, 'mode', { value: mode })
    listeners.fetch({ request, respondWith: p => { responded = p } })
    return responded && (await responded)
  }

  const cached = async (cacheName, url) => caches.stores.get(cacheName)?.has(url)

  beforeEach(() => {
    lost.clear()
    fallenBack.clear()
    caches = fakeCacheStorage()
    skipWaiting = vi.fn()
    claim = vi.fn(async () => {})
    vi.stubGlobal('fetch', vi.fn(async () => { throw new TypeError('offline') }))
    listeners = loadServiceWorker()
  })

  describe('saving a version', () => {
    it('saves every listed file, so a screen never visited opens offline', async () => {
      expect(await update('one')).toBe(true)
      expect(skipWaiting).toHaveBeenCalled()
      goOffline()

      expect(await (await openPage()).text()).toBe(pageOf('one'))
      expect(await (await get(`${ORIGIN}/assets/Plan-one.js`)).text()).toBe('one:/assets/Plan-one.js')
    })

    it('saves more files than a browser fetches at once from one server', async () => {
      const files = Array.from({ length: 20 }, (_, i) => `assets/chunk-${i}-one.js`)
      const waiting = []
      let open = 0
      const release = () => { open--; waiting.shift()?.() }
      deploy('one', files.map(file => `<script src="./${file}"></script>`).join(''))
      const host = vi.mocked(fetch).getMockImplementation()
      vi.mocked(fetch).mockImplementation(async (input, init) => {
        if (open === 6) await new Promise(free => waiting.push(free))
        open++
        const res = await host(input, init)
        const body = await res.text()
        return new Response(new ReadableStream({
          pull(controller) {
            controller.enqueue(new TextEncoder().encode(body))
            controller.close()
            release()
          },
        }, { highWaterMark: 0 }), res)
      })

      await lifecycle('install', loadServiceWorker({ version: 'one', files }))

      expect(caches.stores.get('sky-v-one').size).toBe(21)
    }, 2000)

    it('keeps the previous version in use when the update loses one file, and tries again later', async () => {
      await update('one')
      lost.add('/assets/Plan-two.js')
      expect(await update('two')).toBe(false)
      await openPage()
      goOffline()

      expect(await (await openPage()).text()).toBe(pageOf('one'))
      expect(await (await get(`${ORIGIN}/assets/Plan-one.js`)).text()).toBe('one:/assets/Plan-one.js')
      expect(await versionsKept()).toEqual(['sky-v-one'])

      lost.clear()
      expect(await update('two')).toBe(true)
      goOffline()
      expect(await (await openPage()).text()).toBe(pageOf('two'))
    })

    it('does not save a page that still asks for the files of another version', async () => {
      await update('one')
      expect(await update('two', pageOf('one'))).toBe(false)
      goOffline()
      expect(await (await openPage()).text()).toBe(pageOf('one'))
    })

    it('does not save a version whose page cannot be fetched', async () => {
      deploy('one')
      const files = vi.mocked(fetch).getMockImplementation()
      vi.mocked(fetch).mockImplementation(async (input, init) => input === './' ? new Response('', { status: 500 }) : files(input, init))
      await expect(lifecycle('install', loadServiceWorker({ version: 'one', files: filesOf('one') }))).rejects.toThrow()
      expect(skipWaiting).not.toHaveBeenCalled()
      expect(await versionsKept()).toEqual([])
    })

    it('does not save a sign-in page from the network as the app', async () => {
      await update('one')
      expect(await update('two', '<form>Sign in to the wifi</form>')).toBe(false)
      goOffline()
      expect(await (await openPage()).text()).toBe(pageOf('one'))
    })

    it('does not save the app page a host sends in place of a missing file', async () => {
      await update('one')
      fallenBack.add('/assets/Plan-two.js')
      expect(await update('two')).toBe(false)
      expect(await versionsKept()).toEqual(['sky-v-one'])
      fallenBack.clear()
      expect(await update('two')).toBe(true)
      goOffline()
      expect(await (await get(`${ORIGIN}/assets/Plan-two.js`)).text()).toBe('two:/assets/Plan-two.js')
    })

    it('keeps the saved version when saving it again fails', async () => {
      await update('one')
      caches.fullCaches.add('sky-v-one')
      expect(await update('one')).toBe(false)
      goOffline()
      expect(await (await get(`${ORIGIN}/assets/Plan-one.js`)).text()).toBe('one:/assets/Plan-one.js')
    })

    it('shows the current manifest offline, not the previous one', async () => {
      await update('one')
      await update('two')
      goOffline()
      expect(await (await get(`${ORIGIN}/manifest.json`)).text()).toBe('two:/manifest.json')
    })

    it('gives the newest page straight away when the signal is good', async () => {
      await update('one')
      deploy('two')
      expect(await (await openPage()).text()).toBe(pageOf('two'))
    })
  })

  describe('a weak signal', () => {
    afterEach(() => vi.useRealTimers())

    function slowNetwork() {
      let answer
      const held = new Promise(resolve => { answer = resolve })
      vi.mocked(fetch).mockImplementation(() => held)
      return body => answer(new Response(body))
    }

    function opening() {
      const shown = { text: undefined }
      openPage().then(async res => { shown.text = await res.text() })
      return shown
    }

    it('opens the saved version after 2 seconds when the network never answers', async () => {
      await update('one')
      slowNetwork()
      vi.useFakeTimers()
      const shown = opening()

      await vi.advanceTimersByTimeAsync(1999)
      expect(shown.text).toBeUndefined()
      await vi.advanceTimersByTimeAsync(1)
      expect(shown.text).toBe(pageOf('one'))
    })

    it('opens the saved version without waiting when there is no signal', async () => {
      await update('one')
      goOffline()
      vi.useFakeTimers()
      const shown = opening()

      await vi.advanceTimersByTimeAsync(0)
      expect(shown.text).toBe(pageOf('one'))
    })

    it('keeps waiting for the network when no version is saved', async () => {
      const answer = slowNetwork()
      vi.useFakeTimers()
      const shown = opening()

      await vi.advanceTimersByTimeAsync(20000)
      expect(shown.text).toBeUndefined()
      answer(pageOf('one'))
      await vi.advanceTimersByTimeAsync(0)
      expect(shown.text).toBe(pageOf('one'))
    })

    it('opens the saved version when a page starts to arrive and then stops', async () => {
      await update('one')
      const start = new ReadableStream({ start: body => body.enqueue(new TextEncoder().encode('<html>')) })
      vi.mocked(fetch).mockImplementation(async () => new Response(start))
      vi.useFakeTimers()
      const shown = opening()

      await vi.advanceTimersByTimeAsync(2000)
      expect(shown.text).toBe(pageOf('one'))
    })

    it('opens the saved version when the signal drops partway through a page', async () => {
      await update('one')
      const cut = new ReadableStream({ start: body => body.error(new TypeError('signal lost')) })
      vi.mocked(fetch).mockImplementation(async () => new Response(cut))

      expect(await (await openPage()).text()).toBe(pageOf('one'))
    })

    it('waits for the network when the newest version was asked for', async () => {
      await update('one')
      const answer = slowNetwork()
      vi.useFakeTimers()
      const shown = {}
      openLatest().then(async res => { shown.text = await res.text() })

      await vi.advanceTimersByTimeAsync(20000)
      expect(shown.text).toBeUndefined()
      answer(pageOf('two'))
      await vi.advanceTimersByTimeAsync(0)
      expect(shown.text).toBe(pageOf('two'))
    })

    it('opens the saved version when the newest was asked for and there is no signal', async () => {
      await update('one')
      goOffline()
      expect(await (await openLatest()).text()).toBe(pageOf('one'))
    })

    it('leaves a redirect for the browser to follow', async () => {
      await update('one')
      const redirect = Response.error()
      vi.mocked(fetch).mockImplementation(async () => redirect)
      expect(await openPage()).toBe(redirect)
    })

    it('does not save a page that answers late, without the files of its version', async () => {
      await update('one')
      const answer = slowNetwork()
      vi.useFakeTimers()
      opening()
      await vi.advanceTimersByTimeAsync(2000)

      answer(pageOf('two'))
      await vi.advanceTimersByTimeAsync(0)
      goOffline()
      vi.useRealTimers()

      expect(await (await openPage()).text()).toBe(pageOf('one'))
      expect(await versionsKept()).toEqual(['sky-v-one'])
    })
  })

  describe('a cache that refuses', () => {
    it('gets app files and photos from the network', async () => {
      await update('one')
      deploy('one')
      caches.open = async () => { throw new DOMException('broken', 'UnknownError') }
      caches.match = async () => { throw new DOMException('broken', 'UnknownError') }

      expect(await (await get(`${ORIGIN}/assets/index-one.js`)).text()).toBe('one:/assets/index-one.js')
      expect(await (await get(`${ORIGIN}/assets/rack-one.webp`)).text()).toBe('one:/assets/rack-one.webp')
    })

    it('still shows a picture it has no room to keep', async () => {
      vi.mocked(fetch).mockImplementation(async () => image('jpg-bytes'))
      caches.fullCaches.add('sky-media-v1')
      expect(await (await get(`${ORIGIN}/media/images/0027.jpg`)).text()).toBe('jpg-bytes')
      await settle()
    })

    it('leaves nothing behind when a new version cannot be written', async () => {
      await update('one')
      caches.fullCaches.add('sky-v-two')
      expect(await update('two')).toBe(false)
      expect(await versionsKept()).toEqual(['sky-v-one'])
    })

    it('deletes no version when it cannot record which one is in use', async () => {
      await update('one')
      await update('two')
      caches.fullCaches.add('sky-versions')
      await update('three')
      expect(await versionsKept()).toEqual(['sky-v-one', 'sky-v-two', 'sky-v-three'])
    })
  })

  describe('old versions', () => {
    it('keeps only the newest two, so a tab open on the previous one still loads its screens', async () => {
      await (await caches.open('sky-media-v1')).put(`${ORIGIN}/media/images/0027.jpg`, image('jpg-bytes'))
      await update('one')
      await update('two')
      await update('three')

      expect(await versionsKept()).toEqual(['sky-v-two', 'sky-v-three'])
      expect(await caches.keys()).toContain('sky-media-v1')
      goOffline()
      expect(await (await get(`${ORIGIN}/assets/Plan-two.js`)).text()).toBe('two:/assets/Plan-two.js')
    })

    it('keeps the previous version when the newest one is installed again', async () => {
      await update('one')
      await update('two')
      await update('two')
      expect(await versionsKept()).toEqual(['sky-v-one', 'sky-v-two'])
    })

    it('keeps the version it came from after a deploy is rolled back', async () => {
      await update('one')
      await update('two')
      await update('one')
      await update('three')
      expect(await versionsKept()).toEqual(['sky-v-one', 'sky-v-three'])
    })
  })

  describe('a device that holds the single cache', () => {
    async function singleCache() {
      const old = await caches.open('sky-rt-v1')
      await old.put(`${ORIGIN}/index.html`, page())
      await old.put(`${ORIGIN}/assets/rack-old.webp`, image('rack'))
      return old
    }

    it('still opens offline when the first whole version does not arrive', async () => {
      await singleCache()
      lost.add('/assets/Plan-one.js')
      expect(await update('one')).toBe(false)
      goOffline()
      expect(await (await openPage()).text()).toBe('<html>Sky</html>')
    })

    it('opens the new version offline, and drops the single cache one version later', async () => {
      await singleCache()
      await update('one')
      expect(await versionsKept()).toEqual(['sky-rt-v1', 'sky-v-one'])
      goOffline()
      expect(await (await openPage()).text()).toBe(pageOf('one'))

      await update('two')
      expect(await versionsKept()).toEqual(['sky-v-one', 'sky-v-two'])
      goOffline()
      expect(await (await get(`${ORIGIN}/assets/rack-old.webp`)).text()).toBe('rack')
    })
  })

  describe('background photos', () => {
    it('keeps a photo already seen, without asking the network again', async () => {
      await update('one')
      vi.mocked(fetch).mockImplementation(async () => image('rack'))
      await get(`${ORIGIN}/assets/rack-one.webp`)
      await settle()
      await update('two')
      await update('three')
      vi.mocked(fetch).mockClear()
      expect(await (await get(`${ORIGIN}/assets/rack-one.webp`)).text()).toBe('rack')
      expect(fetch).not.toHaveBeenCalled()
    })
  })

  describe('an update from a version that mixed pictures with the app files', () => {
    it('still shows the saved pictures offline, under the picture limit', async () => {
      const old = await caches.open('sky-rt-v1')
      await old.put(`${ORIGIN}/index.html`, page())
      for (let i = 0; i < 402; i++) await old.put(`${ORIGIN}/media/images/${String(i).padStart(4, '0')}.jpg`, image('x'))

      await lifecycle('activate')

      expect((await get(`${ORIGIN}/media/images/0001.jpg`)).status).toBe(503)
      expect(await (await get(`${ORIGIN}/media/images/0002.jpg`)).text()).toBe('x')
      expect(await (await openPage()).text()).toBe('<html>Sky</html>')
      expect([...caches.stores.get('sky-rt-v1').keys()]).toEqual([`${ORIGIN}/index.html`])
    })
  })

  describe('an update on a phone with no room to move the pictures', () => {
    it('still takes over the page and shows the saved pictures offline', async () => {
      const old = await caches.open('sky-rt-v1')
      await old.put(`${ORIGIN}/media/images/0027.jpg`, image('jpg-bytes'))
      caches.fullCaches.add('sky-media-v1')

      await lifecycle('activate')

      expect(claim).toHaveBeenCalled()
      expect(await (await get(`${ORIGIN}/media/images/0027.jpg`)).text()).toBe('jpg-bytes')
    })
  })

  describe('requests', () => {
    it('leaves non-GET requests and other origins to the network', async () => {
      expect(await get(`${ORIGIN}/plan`, { method: 'POST', body: 'x' })).toBeUndefined()
      expect(await get('https://example.com/app.js')).toBeUndefined()
    })

    it('leaves the worker script itself to the network', async () => {
      expect(await get(`${ORIGIN}/sw.js`)).toBeUndefined()
      expect(fetch).not.toHaveBeenCalled()
    })

    it('serves a saved hashed file without asking the network', async () => {
      await update('one')
      vi.mocked(fetch).mockClear()
      expect(await (await get(`${ORIGIN}/assets/index-one.js`)).text()).toBe('one:/assets/index-one.js')
      expect(fetch).not.toHaveBeenCalled()
    })

    it('does not answer a missing file with the app page', async () => {
      await update('one')
      goOffline()
      await expect(get(`${ORIGIN}/assets/gone-one.js`)).rejects.toThrow('offline')
    })
  })

  describe('exercise media', () => {
    it('serves local exercise media cache-first, without touching the network', async () => {
      const cache = await caches.open('sky-media-v1')
      await cache.put(`${ORIGIN}/media/images/0027.jpg`, image('jpg-bytes'))
      await cache.put(`${ORIGIN}/media/videos/0027.gif`, image('gif-bytes'))

      expect(await (await get(`${ORIGIN}/media/images/0027.jpg`)).text()).toBe('jpg-bytes')
      expect(await (await get(`${ORIGIN}/media/videos/0027.gif`)).text()).toBe('gif-bytes')
      expect(fetch).not.toHaveBeenCalled()
    })

    it('fetches and caches local exercise media on first sight', async () => {
      fetch.mockImplementation(async () => image('gif-bytes'))
      const res = await get(`${ORIGIN}/media/videos/0499.gif`)
      expect(await res.text()).toBe('gif-bytes')
      await settle()
      expect(await cached('sky-media-v1', `${ORIGIN}/media/videos/0499.gif`)).toBe(true)
    })

    it('does not cache the app page that a missing local media file falls back to', async () => {
      fetch.mockImplementation(async () => page())
      await get(`${ORIGIN}/media/images/0027.jpg`)
      await settle()
      expect(await cached('sky-media-v1', `${ORIGIN}/media/images/0027.jpg`)).toBeFalsy()
    })

    it('leaves CDN images that are not the pinned dataset to the network', async () => {
      expect(await get('https://cdn.jsdelivr.net/gh/exercises-dataset@abc/images/0027.jpg')).toBeUndefined()
    })

    it('caches pinned CDN exercise art on first sight and serves it offline', async () => {
      const url = `${PINNED}/videos/0025.gif`
      fetch.mockImplementation(async () => image('gif-bytes'))
      expect(await (await get(url)).text()).toBe('gif-bytes')
      await settle()
      expect(await cached('sky-media-v1', url)).toBe(true)

      fetch.mockClear()
      fetch.mockImplementation(async () => { throw new TypeError('offline') })
      expect(await (await get(url)).text()).toBe('gif-bytes')
      expect(fetch).not.toHaveBeenCalled()
    })

    it('answers uncached art offline with a 503 the page can fall back from', async () => {
      expect((await get(`${PINNED}/images/9999.jpg`)).status).toBe(503)
      expect((await get(`${ORIGIN}/media/images/9999.jpg`)).status).toBe(503)
    })

    it('still opens offline after more than 400 bundled pictures', async () => {
      await update('one')

      vi.mocked(fetch).mockImplementation(async () => image('x'))
      for (let i = 0; i < 402; i++) {
        await get(`${ORIGIN}/media/images/${String(i).padStart(4, '0')}.jpg`)
        await settle()
      }
      vi.mocked(fetch).mockImplementation(async () => { throw new TypeError('offline') })

      expect(await (await openPage()).text()).toBe(pageOf('one'))
    })

    it('keeps the 400 most recent bundled pictures and shows them offline', async () => {
      const url = i => `${ORIGIN}/media/images/${String(i).padStart(4, '0')}.jpg`
      vi.mocked(fetch).mockImplementation(async () => image('x'))
      for (let i = 0; i < 402; i++) {
        await get(url(i))
        await settle()
      }
      vi.mocked(fetch).mockImplementation(async () => { throw new TypeError('offline') })

      expect((await get(url(0))).status).toBe(503)
      expect((await get(url(1))).status).toBe(503)
      expect(await (await get(url(2))).text()).toBe('x')
      expect(await (await get(url(401))).text()).toBe('x')
    })

    it('keeps the 400 most recent CDN images', async () => {
      fetch.mockImplementation(async () => image('x'))
      for (let i = 0; i < 402; i++) {
        await get(`${PINNED}/images/${String(i).padStart(4, '0')}.jpg`)
        await settle()
      }
      const kept = caches.stores.get('sky-media-v1')
      expect(kept.size).toBe(400)
      expect(kept.has(`${PINNED}/images/0000.jpg`)).toBe(false)
      expect(kept.has(`${PINNED}/images/0401.jpg`)).toBe(true)
    })
  })
})
