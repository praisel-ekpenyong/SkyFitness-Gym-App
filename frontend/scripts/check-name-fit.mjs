import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { brotliDecompressSync } from 'node:zlib'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'
const DIGITS = '0123456789'
const PUNCT = "-/&'.,"
const CHARS = LETTERS + DIGITS + PUNCT
const CHAR_SET = new Set(CHARS)
const KNOWN_TAGS = [
  'cmap', 'head', 'hhea', 'hmtx', 'maxp', 'name', 'OS/2', 'post', 'cvt ', 'fpgm',
  'glyf', 'loca', 'prep', 'CFF ', 'VORG', 'EBDT', 'EBLC', 'gasp', 'hdmx', 'kern',
  'LTSH', 'PCLT', 'VDMX', 'vhea', 'vmtx', 'BASE', 'GDEF', 'GPOS', 'GSUB', 'EBSC',
  'JSTF', 'MATH', 'CBDT', 'CBLC', 'COLR', 'CPAL', 'SVG ', 'sbix', 'acnt', 'avar',
  'bdat', 'bloc', 'bsln', 'cvar', 'fdsc', 'feat', 'fmtx', 'fvar', 'gvar', 'hsty',
  'just', 'lcar', 'mort', 'morx', 'opbd', 'prop', 'trak', 'Zapf', 'Silf', 'Glat',
  'Gloc', 'Feat', 'Sill',
]

const u16 = (b, o) => b.readUInt16BE(o)
const i16 = (b, o) => b.readInt16BE(o)
const u32 = (b, o) => b.readUInt32BE(o)

function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

function base128(buf, pos) {
  let value = 0
  for (let i = 0; i < 5; i++) {
    if (pos + i >= buf.length) throw new Error('truncated WOFF2 directory')
    const byte = buf[pos + i]
    value = value * 128 + (byte & 0x7f)
    if ((byte & 0x80) === 0) return [value, pos + i + 1]
  }
  throw new Error('invalid base128 in WOFF2 directory')
}

function woff2Tables(buf) {
  if (buf.length < 48 || buf.toString('latin1', 0, 4) !== 'wOF2') throw new Error('not a WOFF2 font')
  const numTables = u16(buf, 12)
  const totalCompressed = u32(buf, 20)
  let pos = 48
  const entries = []
  const transformed = new Set()
  for (let i = 0; i < numTables; i++) {
    if (pos >= buf.length) throw new Error('truncated WOFF2 directory')
    const flags = buf[pos++]
    let tag
    if ((flags & 0x3f) === 63) {
      tag = buf.toString('latin1', pos, pos + 4)
      pos += 4
    } else {
      tag = KNOWN_TAGS[flags & 0x3f]
    }
    let dir = base128(buf, pos)
    let length = dir[0]
    pos = dir[1]
    const version = flags >> 6
    const isTransformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0
    if (isTransformed) {
      dir = base128(buf, pos)
      length = dir[0]
      pos = dir[1]
    }
    if (isTransformed) transformed.add(tag)
    entries.push({ tag, length })
  }
  let plain
  try {
    plain = brotliDecompressSync(buf.subarray(pos, pos + totalCompressed))
  } catch {
    throw new Error('cannot decompress the WOFF2 stream')
  }
  const tables = {}
  let off = 0
  for (const entry of entries) {
    tables[entry.tag] = plain.subarray(off, off + entry.length)
    off += entry.length
  }
  return { tables, transformed }
}

function gidFormat4(sub, cp) {
  const segCount = u16(sub, 6) / 2
  const endOff = 14
  const startOff = endOff + 2 * segCount + 2
  const deltaOff = startOff + 2 * segCount
  const rangeOff = deltaOff + 2 * segCount
  for (let i = 0; i < segCount; i++) {
    if (cp > u16(sub, endOff + 2 * i)) continue
    const start = u16(sub, startOff + 2 * i)
    if (cp < start) return 0
    const delta = i16(sub, deltaOff + 2 * i)
    const range = u16(sub, rangeOff + 2 * i)
    if (range === 0) return (cp + delta) & 0xffff
    const at = rangeOff + 2 * i + range + 2 * (cp - start)
    const glyph = u16(sub, at)
    return glyph === 0 ? 0 : (glyph + delta) & 0xffff
  }
  return 0
}

function gidFormat12(sub, cp) {
  const groups = u32(sub, 12)
  let lo = 0
  let hi = groups - 1
  while (lo <= hi) {
    const mid = (lo + hi) >> 1
    const o = 16 + mid * 12
    const start = u32(sub, o)
    const end = u32(sub, o + 4)
    if (cp < start) hi = mid - 1
    else if (cp > end) lo = mid + 1
    else return u32(sub, o + 8) + (cp - start)
  }
  return 0
}

function cmapLookup(buf) {
  if (!buf) throw new Error('missing cmap table')
  const count = u16(buf, 2)
  let best = null
  for (let i = 0; i < count; i++) {
    const o = 4 + i * 8
    const platform = u16(buf, o)
    const encoding = u16(buf, o + 2)
    const sub = buf.subarray(u32(buf, o + 4))
    const format = u16(sub, 0)
    if (format !== 4 && format !== 12) continue
    const rank = platform === 0 ? 0 : platform === 3 && encoding === 1 ? 1 : 2
    if (!best || rank < best.rank) best = { rank, sub, format }
  }
  if (!best) throw new Error('no format 4 or 12 cmap subtable')
  return cp => best.format === 4 ? gidFormat4(best.sub, cp) : gidFormat12(best.sub, cp)
}

function advances(hmtx, transformed, numHMetrics) {
  const start = transformed ? 1 : 0
  const size = transformed ? 2 : 4
  return gid => u16(hmtx, start + Math.min(gid, numHMetrics - 1) * size)
}

function measureWidths(fontBuf) {
  const { tables, transformed } = woff2Tables(fontBuf)
  for (const tag of ['head', 'maxp', 'hhea', 'hmtx', 'cmap']) {
    if (!tables[tag]) throw new Error(`missing ${tag} table`)
  }
  const upem = u16(tables.head, 18)
  const numGlyphs = u16(tables.maxp, 4)
  const lookup = cmapLookup(tables.cmap)
  const advance = advances(tables.hmtx, transformed.has('hmtx'), u16(tables.hhea, 34))
  const widths = {}
  const missing = []
  for (const ch of CHARS) {
    const gid = lookup(ch.codePointAt(0))
    if (gid === 0 || gid >= numGlyphs) {
      missing.push(ch)
    } else {
      widths[ch] = Math.round(advance(gid) / upem * 1000) / 1000
    }
  }
  if (missing.length) throw new Error(`no glyph for ${missing.join(' ')}`)
  return widths
}

const emText = value => {
  const text = String(value)
  return text.startsWith('0.') ? text.slice(1) : text
}

function keyText(ch) {
  if (/[A-Za-z0-9]/.test(ch)) return ch
  return ch === "'" ? `"${ch}"` : `'${ch}'`
}

function emBlock(widths) {
  const entry = ch => `${keyText(ch)}: ${emText(widths[ch])}`
  const line = chars => chars.split('').map(entry).join(', ') + ','
  const lines = [
    line(LETTERS.slice(0, 13)),
    line(LETTERS.slice(13)),
    line(DIGITS),
    line(PUNCT),
  ]
  return `const EM: Record<string, number> = {\n  ${lines.join('\n  ')}\n}`
}

function tableOf(source) {
  const block = source.match(/const EM: Record<string, number> = \{[\s\S]*?\n\}/)
  if (!block) throw new Error('name-fit EM table not found')
  const values = {}
  for (const m of block[0].matchAll(/(?:'([^']*)'|"([^"]*)"|([A-Za-z0-9]))\s*:\s*([0-9]*\.?[0-9]+)/g)) {
    values[m[1] ?? m[2] ?? m[3]] = Number(m[4])
  }
  return { block: block[0], values }
}

function divergences(widths, committedValues) {
  const lines = []
  for (const ch of CHARS) {
    const table = committedValues[ch]
    if (table !== widths[ch]) {
      lines.push(`${ch}: table ${table === undefined ? 'missing' : emText(table)}, font ${emText(widths[ch])}`)
    }
  }
  for (const key of Object.keys(committedValues)) {
    if (!CHAR_SET.has(key)) lines.push(`${key}: table ${emText(committedValues[key])}, font -`)
  }
  return lines
}

const root = resolve(option('--root') ?? frontend)
const nameFitFile = join(root, 'src/lib/name-fit.ts')
const fontFile = join(root, 'node_modules/@fontsource/special-gothic-expanded-one/files/special-gothic-expanded-one-latin-400-normal.woff2')

try {
  if (!existsSync(fontFile)) throw new Error(`${fontFile}: no such file`)
  let widths
  try {
    widths = measureWidths(readFileSync(fontFile))
  } catch (e) {
    throw new Error(`${fontFile}: ${e.message}`)
  }
  const source = readFileSync(nameFitFile, 'utf8')
  const { block } = tableOf(source)
  const next = process.argv.includes('--write') ? source.replace(block, emBlock(widths)) : source
  if (next !== source) writeFileSync(nameFitFile, next)
  const problems = divergences(widths, tableOf(next).values)
  for (const p of problems) process.stderr.write(`name-fit ${p} — run node scripts/check-name-fit.mjs --write\n`)
  process.exit(problems.length ? 1 : 0)
} catch (e) {
  process.stderr.write(`${e.message}\n`)
  process.exit(1)
}
