const BUILD = { version: 'dev', files: ['manifest.json'] }
const VERSION = `sky-v-${BUILD.version}`
const RECORD_CACHE = 'sky-versions'
const SINGLE_CACHE = 'sky-rt-v1'
const MEDIA_CACHE = 'sky-media-v1'
const MEDIA_MAX = 400
const PHOTO_CACHE = 'sky-photos-v1'
const PHOTO_MAX = 40
const PAGE_WAIT_MS = 2000
const CDN_MEDIA_RE = /^https:\/\/cdn\.jsdelivr\.net\/gh\/hasaneyldrm\/exercises-dataset@[0-9a-f]+\/(images|videos)\//

const MEDIA_RE = /\/media\/(images|videos)\//

const PHOTO_RE = /\/assets\/[^/]+\.webp$/

const ASSET_RE = /\.(js|css|png|jpe?g|gif|webp|svg|ico|woff2?|json)$/

const PAGE_ASSET_RE = /(?:src|href)="\.\/(assets\/[^"]+)"/g

const SAVED = { ignoreVary: true }

const isPage = req => req.mode === 'navigate' || req.destination === 'document'

function isShellOrAsset(url, req) {
  if (isPage(req)) return true
  const p = url.pathname
  if (p === '/' || p.endsWith('/index.html') || p === '/manifest.json') return true
  if (p.startsWith('/assets/')) return true
  if (!p.split('/').pop().includes('.')) return true
  return ASSET_RE.test(p)
}

async function download(file) {
  const res = await fetch(file, { cache: 'no-cache' })
  if (!res.ok || /^text\/html/.test(res.headers.get('content-type') || '')) throw new Error(`${file}: ${res.status}`)
  return [file, new Response(await res.arrayBuffer(), res)]
}

async function save() {
  const res = await fetch('./', { cache: 'no-cache' })
  if (!res.ok) throw new Error(`page: ${res.status}`)
  const html = await res.clone().text()
  const named = [...html.matchAll(PAGE_ASSET_RE)].map(m => m[1])
  const listsAssets = BUILD.files.some(file => file.startsWith('assets/'))
  if ((listsAssets && !named.length) || named.some(file => !BUILD.files.includes(file))) throw new Error('page: not this version')

  const files = await Promise.all(BUILD.files.map(download))
  const had = await caches.has(VERSION)
  try {
    const cache = await caches.open(VERSION)
    for (const [file, saved] of files) await cache.put(file, saved)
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
  await record.put('versions', new Response(JSON.stringify([VERSION, previous])))
  await Promise.all(names.filter(name => !keep.includes(name)).map(name => caches.delete(name)))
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
function keepPicture(req, res, name, max) {
  if (!isImage(res)) return
  const copy = res.clone()
  caches.open(name).then(c => c.put(req, copy).then(() => trim(c, max))).catch(() => {})
}
const savedPicture = (req, name) => caches.open(name)
  .then(c => c.match(req, SAVED))
  .then(hit => hit || caches.match(req, SAVED))
  .catch(() => undefined)
const pictureFirst = async (req, name, max) => await savedPicture(req, name) || fetch(req).then(res => {
  keepPicture(req, res, name, max)
  return res
}).catch(() => new Response('', { status: 503, statusText: 'Offline' }))

const fromSaved = req => caches.open(VERSION)
  .then(c => c.match(req, SAVED))
  .then(hit => hit || caches.match(req, SAVED))
  .catch(() => undefined)

const whole = async res => res.status === 200 ? new Response(await res.arrayBuffer(), res) : res

function openPage(req) {
  const network = fetch(req).then(whole)
  const saved = () => fromSaved('index.html')
  const orSaved = async err => await saved() || Promise.reject(err)
  if (new URL(req.url).searchParams.has('latest')) return network.catch(orSaved)
  let timer
  const late = new Promise(resolve => { timer = setTimeout(resolve, PAGE_WAIT_MS) }).then(saved)
  return Promise.race([network, late.then(hit => hit || network)])
    .catch(orSaved)
    .finally(() => clearTimeout(timer))
}

self.addEventListener('fetch', e => {
  const url = new URL(e.request.url)
  if (e.request.method !== 'GET') return
  if (CDN_MEDIA_RE.test(e.request.url)) { e.respondWith(pictureFirst(e.request, MEDIA_CACHE, MEDIA_MAX)); return }
  if (url.origin !== location.origin) return
  if (url.pathname.endsWith('/sw.js') || !isShellOrAsset(url, e.request)) return

  if (MEDIA_RE.test(url.pathname)) {
    e.respondWith(pictureFirst(e.request, MEDIA_CACHE, MEDIA_MAX))
  } else if (isPage(e.request)) {
    e.respondWith(openPage(e.request))
  } else if (PHOTO_RE.test(url.pathname)) {
    e.respondWith(pictureFirst(e.request, PHOTO_CACHE, PHOTO_MAX))
  } else if (url.pathname.startsWith('/assets/')) {
    e.respondWith(fromSaved(e.request).then(hit => hit || fetch(e.request)))
  } else {
    e.respondWith(fetch(e.request).catch(async err => await fromSaved(e.request) || Promise.reject(err)))
  }
})
