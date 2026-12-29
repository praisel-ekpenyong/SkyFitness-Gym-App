import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { versionOf } from './sw-version.ts'

describe('the files a build lists for the service worker', () => {
  let dist
  const write = (name, body = name) => writeFileSync(join(dist, name), body)

  beforeEach(() => {
    dist = mkdtempSync(join(tmpdir(), 'sky-sw-'))
    mkdirSync(join(dist, 'assets'))
    for (const name of ['assets/index-a.js', 'assets/index-b.css', 'assets/gothic-c.woff2', 'assets/rack-d.webp', 'assets/mark-e.svg', 'assets/404.html', 'manifest.json', 'icon-180.png', 'index.html', 'sw.js']) write(name)
  })
  afterEach(() => rmSync(dist, { recursive: true, force: true }))

  it('lists code, styles, fonts, drawings and the install files, and leaves the photos out', () => {
    expect(versionOf(dist).files).toEqual(['assets/gothic-c.woff2', 'assets/index-a.js', 'assets/index-b.css', 'assets/mark-e.svg', 'icon-180.png', 'manifest.json'])
  })

  it('names a new version when only the page changes, so the saved page is replaced', () => {
    const before = versionOf(dist).version
    write('index.html', 'another title')
    expect(versionOf(dist).version).not.toBe(before)
  })

  it('names a new version when a listed file changes, and not when a photo does', () => {
    const before = versionOf(dist).version
    write('assets/rack-d.webp', 'another photo')
    expect(versionOf(dist).version).toBe(before)
    write('manifest.json', 'renamed')
    expect(versionOf(dist).version).not.toBe(before)
  })
})
