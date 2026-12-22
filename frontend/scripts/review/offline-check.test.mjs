import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const script = join(import.meta.dirname, 'offline-check.mjs')

let empty
afterEach(() => { if (empty) rmSync(empty, { recursive: true, force: true }); empty = undefined })

describe('offline check browser', () => {
  it('stops before building and names SKY_BROWSER when no browser is found', () => {
    empty = mkdtempSync(join(tmpdir(), 'no-browser-'))
    const r = spawnSync(process.execPath, [script], {
      encoding: 'utf8', cwd: empty, env: { PATH: empty, HOME: empty, PLAYWRIGHT_BROWSERS_PATH: empty },
    })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('No browser found. Set SKY_BROWSER=/path/to/chromium')
  })
})
