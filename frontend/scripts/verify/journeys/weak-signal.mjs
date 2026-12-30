import { once } from 'node:events'
import { createServer, request } from 'node:http'

export const serviceWorkers = 'allow'

/**
 * @typedef {object} Drive
 * @property {import('@playwright/test').Page} page
 * @property {import('@playwright/test').BrowserContext} context
 * @property {string} base
 * @property {import('@playwright/test').Expect} expect
 * @property {(label: string, fn: () => Promise<void>) => Promise<void>} step
 * @property {(msg: string) => void} note
 */

/** @param {Drive} drive */
export default async ({ page, context, base, step, expect, note }) => {
  let answering = true
  /** @type {(string | undefined)[]} */
  const held = []
  const server = createServer((req, res) => {
    if (!answering) { held.push(req.url); return }
    req.pipe(request(new URL(req.url ?? '/', base), { method: req.method, headers: req.headers }, answer => {
      res.writeHead(answer.statusCode ?? 502, answer.headers)
      answer.pipe(res)
    }))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  const { port } = /** @type {import('node:net').AddressInfo} */ (server.address())
  const site = `http://127.0.0.1:${port}/`
  const today = page.getByRole('button', { name: 'Start workout' })

  const installed = context.waitForEvent('serviceworker')

  try {
    await step('first-open', async () => {
      await page.goto(site + '#/home')
      await expect(today).toBeVisible()
      const worker = await installed
      await expect.poll(() => worker.evaluate('self.clients.matchAll().then(pages => pages.length)')).toBe(1)
    })

    await step('weak-signal', async () => {
      answering = false
      const from = Date.now()
      await page.reload({ waitUntil: 'commit' })
      await expect(today).toBeVisible()
      note(`Today appeared after ${Date.now() - from} ms, with ${held.length} requests unanswered`)
      expect(held).toContain('/')
    })
  } finally {
    server.closeAllConnections()
    server.close()
  }
}
