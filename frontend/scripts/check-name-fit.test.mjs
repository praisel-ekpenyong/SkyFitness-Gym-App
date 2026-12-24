import { spawnSync } from 'node:child_process'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { brotliCompressSync, brotliDecompressSync } from 'node:zlib'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-name-fit.mjs')
const frontend = join(here, '..')
const shippedFont = join(frontend, 'src/assets/fonts/special-gothic-expanded-one.woff2')
const committed = readFileSync(join(frontend, 'src/lib/name-fit.ts'), 'utf8')

let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

const fontInRoot = () => join(root, 'src/assets/fonts/special-gothic-expanded-one.woff2')

function project(nameFit = committed, font = shippedFont) {
  root = mkdtempSync(join(tmpdir(), 'name-fit-'))
  const lib = join(root, 'src/lib')
  mkdirSync(lib, { recursive: true })
  mkdirSync(dirname(fontInRoot()), { recursive: true })
  writeFileSync(join(lib, 'name-fit.ts'), nameFit)
  if (font) copyFileSync(font, fontInRoot())
  return join(lib, 'name-fit.ts')
}

function withoutLetter(font, letter) {
  const code = letter.charCodeAt(0)
  const packed = font.readUInt32BE(20)
  const at = [0, 1, 2, 3].map(pad => font.length - packed - pad).find(from => {
    try { return brotliDecompressSync(font.subarray(from, from + packed)).length > 0 } catch { return false }
  })
  const plain = brotliDecompressSync(font.subarray(at, at + packed))
  let cut = 0
  for (let o = 0; o + 16 < plain.length; o += 2) {
    const wide = plain.readUInt16BE(o + 6)
    if (plain.readUInt16BE(o) !== 4 || plain.readUInt16BE(o + 4) !== 0 || wide === 0 || wide % 2 || o + 16 + wide * 4 > plain.length) continue
    if (plain.readUInt16BE(o + 12 + wide) !== 0xffff || plain.readUInt16BE(o + 14 + wide) !== 0) continue
    for (let i = 0; i < wide; i += 2) {
      const start = o + 16 + wide + i
      if (plain.readUInt16BE(o + 14 + i) >= code && plain.readUInt16BE(start) <= code) { plain.writeUInt16BE(code + 1, start); cut++ }
    }
  }
  if (cut === 0) throw new Error(`no map entry for ${letter}`)
  const stream = brotliCompressSync(plain)
  const head = Buffer.from(font.subarray(0, at))
  head.writeUInt32BE(stream.length, 20)
  return Buffer.concat([head, stream])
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
    expect(r.out).toContain('special-gothic-expanded-one.woff2')
    expect(readFileSync(file, 'utf8')).toBe(committed)
  })

  it('fails when the font has no glyph for a table character', () => {
    project()
    writeFileSync(fontInRoot(), withoutLetter(readFileSync(shippedFont), 'B'))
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
