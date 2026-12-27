import { chmodSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { findBrowser } from './lib.mjs'

let bin = ''
beforeEach(() => {
  bin = mkdtempSync(join(tmpdir(), 'sky-browser-'))
  vi.stubEnv('SKY_BROWSER', '')
  vi.stubEnv('PATH', bin)
})
afterEach(() => {
  vi.unstubAllEnvs()
  rmSync(bin, { recursive: true, force: true })
})

const install = (/** @type {string} */ name) => {
  const path = join(bin, name)
  writeFileSync(path, '')
  chmodSync(path, 0o755)
  return path
}

describe('findBrowser', () => {
  it.each(['brave-origin', 'brave-browser'])('finds %s on PATH', name => {
    const path = install(name)
    expect(findBrowser()).toBe(path)
  })

  it('takes Chromium before Brave', () => {
    install('brave-origin')
    const chromium = install('chromium')
    expect(findBrowser()).toBe(chromium)
  })
})
