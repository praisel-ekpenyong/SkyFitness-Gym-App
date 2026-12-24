import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-name-fit.mjs')
const frontend = join(here, '..')
const latinFont = join(frontend, 'node_modules/@fontsource/special-gothic-expanded-one/files/special-gothic-expanded-one-latin-400-normal.woff2')
const latinExtFont = join(frontend, 'node_modules/@fontsource/special-gothic-expanded-one/files/special-gothic-expanded-one-latin-ext-400-normal.woff2')
const committed = readFileSync(join(frontend, 'src/lib/name-fit.ts'), 'utf8')

let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

const fontInRoot = () => join(root, 'node_modules/@fontsource/special-gothic-expanded-one/files/special-gothic-expanded-one-latin-400-normal.woff2')

function project(nameFit = committed, font = latinFont) {
  root = mkdtempSync(join(tmpdir(), 'name-fit-'))
  const lib = join(root, 'src/lib')
  mkdirSync(lib, { recursive: true })
  mkdirSync(dirname(fontInRoot()), { recursive: true })
  writeFileSync(join(lib, 'name-fit.ts'), nameFit)
  if (font) copyFileSync(font, fontInRoot())
  return join(lib, 'name-fit.ts')
}

function check(...args) {
  const r = spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

function altered(from, to) {
  const next = committed.replace(from, to)
  if (next === committed) throw new Error(`pattern not found: ${from}`)
  return next
}

describe('check-name-fit', () => {
  it('passes when the committed table matches the shipped font', () => {
    project()
    expect(check().code).toBe(0)
  })

  it('fails and lists the glyph when a committed value is altered', () => {
    const file = project(altered('A: .9,', 'A: .901,'))
    const before = readFileSync(file, 'utf8')
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('A')
    expect(r.out).toContain('.901')
    expect(r.out).toContain('font .9')
    expect(readFileSync(file, 'utf8')).toBe(before)
  })

  it('lists every diverging glyph', () => {
    project(altered('A: .9,', 'A: .901,').replace('8: .867,', '8: .868,'))
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('A')
    expect(r.out).toContain('8')
  })

  it('fails when a glyph is missing from the table', () => {
    project(altered('B: .819, ', ''))
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('B')
  })

  it('fails on an unparseable font and writes nothing', () => {
    const file = project()
    writeFileSync(fontInRoot(), 'not a font')
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('special-gothic-expanded-one-latin-400-normal.woff2')
    expect(readFileSync(file, 'utf8')).toBe(committed)
  })

  it('fails when the font has no glyph for a table character', () => {
    project(committed, latinExtFont)
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('B')
  })

  it('fails when the font file is missing', () => {
    project(committed, null)
    expect(check().code).toBe(1)
  })

  describe('--write', () => {
    it('restores altered values and then passes', () => {
      const file = project(altered('A: .9,', 'A: .901,'))
      expect(check('--write').code).toBe(0)
      expect(readFileSync(file, 'utf8')).toBe(committed)
      expect(check().code).toBe(0)
    })

    it('is idempotent', () => {
      const file = project(altered('A: .9,', 'A: .901,'))
      check('--write')
      const once = readFileSync(file, 'utf8')
      expect(check('--write').code).toBe(0)
      expect(readFileSync(file, 'utf8')).toBe(once)
    })

    it('refuses to write when the font cannot be parsed', () => {
      const file = project(altered('A: .9,', 'A: .901,'))
      writeFileSync(fontInRoot(), 'not a font')
      expect(check('--write').code).toBe(1)
      expect(readFileSync(file, 'utf8')).toContain('A: .901,')
    })
  })

  it('passes the real tree', () => {
    root = undefined
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8' })
    expect(r.stderr).toBe('')
    expect(r.status).toBe(0)
  })
})
