const BUILD = { version: 'dev', files: ['manifest.json'] }
const VERSION = `sky-v-${BUILD.version}`
const RECORD_CACHE = 'sky-versions'
const SINGLE_CACHE = 'sky-rt-v1'
const MEDIA_CACHE = 'sky-media-v1'
const MEDIA_MAX = 400
const PHOTO_CACHE = 'sky-photos-v1'
const PHOTO_MAX = 40
const CDN_MEDIA_RE = /^https:\/\/cdn\.jsdelivr\.net\/gh\/hasaneyldrm\/exercises-dataset@[0-9a-f]+\/(images|videos)\//

const MEDIA_RE = /\/media\/(images|videos)\//

const PHOTO_RE = /\/assets\/[^/]+\.webp$/

const ASSET_RE = /\.(js|css|png|jpe?g|gif|webp|svg|ico|woff2?|json)$/

const PAGE_ASSET_RE = /(?:src|href)="\.\/(assets\/[^"]+)"/g

const SAVED = { ignoreVary: true }

function isShellOrAsset(url, req) {
  if (req.mode === 'navigate' || req.destination === 'document') return true
  const p = url.pathname
  if (p === '/' || p.endsWith('/index.html') || p === '/manifest.json') return true
  if (p.startsWith('/assets/')) return true
  if (!p.split('/').pop().includes('.')) return true
  return ASSET_RE.test(p)
}

async function save() {
  const res = await fetch('./', { cache: 'no-cache' })
  if (!res.ok) throw new Error(`page: ${res.status}`)
  const html = await res.clone().text()
  const unlisted = [...html.matchAll(PAGE_ASSET_RE)].map(m => m[1]).filter(file => !BUILD.files.includes(file))
  if (unlisted.length) throw new Error(`page belongs to another version: ${unlisted[0]}`)

  const had = await caches.has(VERSION)
  try {
    const cache = await caches.open(VERSION)
    await cache.addAll(BUILD.files)
    await cache.put('index.html', res)
  } catch (err) {
    if (!had) await caches.delete(VERSION)
    throw err
  }
}

self.addEventListener('install', e => {
  e.waitUntil(save().then(() => self.skipWaiting()))
})

async function moveFromSingleCache(pattern, name, max) {
  const from = await caches.open(SINGLE_CACHE)
  const to = await caches.open(name)
  for (const req of await from.keys()) {
    if (!pattern.test(new URL(req.url).pathname)) continue
    await to.put(req, await from.match(req, SAVED))
    await from.delete(req)
  }
  await trim(to, max)
}

async function dropOldVersions() {
  const names = await caches.keys()
  const record = await caches.open(RECORD_CACHE)
  const [last, beforeLast] = await record.match('versions').then(res => res ? res.json() : [])
  const single = names.includes(SINGLE_CACHE) ? SINGLE_CACHE : null
  const previous = last === VERSION ? beforeLast : last || single
  const keep = [VERSION, previous, RECORD_CACHE, MEDIA_CACHE, PHOTO_CACHE]
  await Promise.all(names.filter(name => !keep.includes(name)).map(name => caches.delete(name)))
  await record.put('versions', new Response(JSON.stringify([VERSION, previous])))
}

async function tidy() {
  if (await caches.has(SINGLE_CACHE)) {
    await moveFromSingleCache(MEDIA_RE, MEDIA_CACHE, MEDIA_MAX).catch(() => {})
    await moveFromSingleCache(PHOTO_RE, PHOTO_CACHE, PHOTO_MAX).catch(() => {})
  }
  await dropOldVersions()
}

self.addEventListener('activate', e => {
  e.waitUntil(tidy().catch(() => {}).then(() => self.clients.claim()))
})

const isImage = res => res.ok && /^image\//.test(res.headers?.get?.('content-type') || '')
async function trim(c, max) {
  if (typeof c.keys !== 'function') return
  const keys = await c.keys()
  await Promise.all(keys.slice(0, Math.max(0, keys.length - max)).map(k => c.delete(k)))
}
const pictureFirst = (req, name, max) => caches.open(name).then(c => c.match(req, SAVED).then(async hit =>
  hit || await caches.match(req, SAVED) || fetch(req).then(res => {
    if (isImage(res)) { const copy = res.clone(); c.put(req, copy).then(() => trim(c, max)) }
    return res
  }).catch(() => new Response('', { status: 503, statusText: 'Offline' }))
))

const savedPage = () => caches.open(VERSION)
  .then(c => c.match('index.html', SAVED))
  .then(hit => hit || caches.match('index.html', SAVED))

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  if (CDN_MEDIA_RE.test(e.request.url)) { e.respondWith(pictureFirst(e.request, MEDIA_CACHE, MEDIA_MAX)); return }
  if (url.origin !== location.origin) return
  if (url.pathname.endsWith('/sw.js') || !isShellOrAsset(url, e.request)) return

  if (MEDIA_RE.test(url.pathname)) {
    e.respondWith(pictureFirst(e.request, MEDIA_CACHE, MEDIA_MAX))
  } else if (e.request.mode === 'navigate' || e.request.destination === 'document') {
    e.respondWith(fetch(e.request).catch(async err => await savedPage() || Promise.reject(err)))
  } else if (PHOTO_RE.test(url.pathname)) {
    e.respondWith(pictureFirst(e.request, PHOTO_CACHE, PHOTO_MAX))
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(caches.match(e.request, SAVED).then(hit => hit || fetch(e.request)))
  } else {
    e.respondWith(fetch(e.request).catch(async err => await caches.match(e.request, SAVED) || Promise.reject(err)))
  }
})
