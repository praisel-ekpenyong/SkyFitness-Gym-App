import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import type { ServerResponse } from 'node:http'
import { FRONTEND, parseArgs } from './lib.mjs'
import { STATES, fixture } from './break-fixtures.ts'
const flags: Record<string, string | undefined> = parseArgs().flags
const port = +(flags.port || 5397)
const root = join(FRONTEND, flags.dir || 'dist')
const TYPES: Record<string, string> = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' }
const send = (res: ServerResponse, type: string, body: string | Buffer) => { res.writeHead(200, { 'content-type': type, 'cache-control': 'no-store' }); res.end(body) }
async function answer(url: string, res: ServerResponse) {
  const p = normalize(decodeURIComponent(url.split('?')[0]))
  try {
    if (p === '/') return send(res, TYPES['.html'], await readFile(join(import.meta.dirname, 'break.html')))
    if (p === '/fixtures.json') return send(res, TYPES['.json'], JSON.stringify(STATES.map(([key, label]) => [key, label])))
    if (p.startsWith('/fixtures/')) return send(res, TYPES['.json'], JSON.stringify(fixture(p.slice(10, -5))))
    if (!p.startsWith('/app/') || p === '/app/sw.js') throw new Error('not served')
    const file = p === '/app/' ? 'index.html' : p.slice(5)
    return send(res, TYPES[extname(file)] || 'application/octet-stream', await readFile(join(root, file)))
  } catch { res.writeHead(404); return res.end() }
}

createServer((req, res) => { void answer(req.url ?? '/', res) })
  .listen(port, '127.0.0.1', () => { process.stdout.write(`http://127.0.0.1:${port}/?data=worst\n`) })
