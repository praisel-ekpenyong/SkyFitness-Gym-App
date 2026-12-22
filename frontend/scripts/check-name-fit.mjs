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
const WEIGHT = 800
const STRETCH = 62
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
const i32 = (b, o) => b.readInt32BE(o)
const f2dot14 = (b, o) => i16(b, o) / 16384
const fixed1616 = (b, o) => i32(b, o) / 65536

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
    const transformed = tag === 'glyf' || tag === 'loca' ? version !== 3 : version !== 0
    if (transformed) {
      dir = base128(buf, pos)
      length = dir[0]
      pos = dir[1]
    }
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
  return tables
}

function fvarAxes(buf) {
  if (!buf) throw new Error('missing fvar table')
  const offset = u16(buf, 4)
  const count = u16(buf, 8)
  const size = u16(buf, 10)
  if (size !== 20) throw new Error(`fvar axis size ${size}, expected 20`)
  const axes = []
  for (let i = 0; i < count; i++) {
    const o = offset + i * size
    axes.push({
      tag: buf.toString('latin1', o, o + 4),
      min: fixed1616(buf, o + 4),
      def: fixed1616(buf, o + 8),
      max: fixed1616(buf, o + 12),
    })
  }
  return axes
}

function normalize(value, axis) {
  if (value === axis.def) return 0
  return value < axis.def
    ? (value - axis.def) / (axis.def - axis.min)
    : (value - axis.def) / (axis.max - axis.def)
}

function avarMaps(buf, axisCount) {
  if (!buf) return null
  if (u32(buf, 0) !== 0x00010000) throw new Error('unsupported avar version')
  if (u16(buf, 6) !== axisCount) throw new Error('avar axis count differs from fvar')
  let pos = 8
  const maps = []
  for (let i = 0; i < axisCount; i++) {
    const n = u16(buf, pos)
    pos += 2
    const points = []
    for (let j = 0; j < n; j++) {
      points.push([f2dot14(buf, pos), f2dot14(buf, pos + 2)])
      pos += 4
    }
    maps.push(points)
  }
  return maps
}

function applyMap(points, value) {
  if (!points || points.length === 0) return value
  if (value <= points[0][0]) return points[0][1]
  const last = points[points.length - 1]
  if (value >= last[0]) return last[1]
  for (let i = 1; i < points.length; i++) {
    const [x1, y1] = points[i]
    if (value <= x1) {
      const [x0, y0] = points[i - 1]
      if (x1 === x0) return y1
      return y0 + (value - x0) * (y1 - y0) / (x1 - x0)
    }
  }
  return value
}

function coordsFor(axes, avarBuf) {
  const wanted = { wght: WEIGHT, wdth: STRETCH }
  if (!axes.some(a => a.tag === 'wght') || !axes.some(a => a.tag === 'wdth')) {
    throw new Error('font has no wght/wdth axis')
  }
  const maps = avarMaps(avarBuf, axes.length)
  return axes.map((axis, i) => {
    const user = wanted[axis.tag]
    const normalized = user === undefined ? 0 : normalize(user, axis)
    return maps ? applyMap(maps[i], normalized) : normalized
  })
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

function regionScalar(coords, region) {
  let scalar = 1
  for (let i = 0; i < coords.length; i++) {
    const [start, peak, end] = region[i]
    if (peak === 0) continue
    const coord = coords[i]
    if (coord < start || coord > end) return 0
    if (coord < peak) scalar *= (coord - start) / (peak - start)
    else if (coord > peak) scalar *= (end - coord) / (end - peak)
  }
  return scalar
}

function varRegions(buf, storeOff, coords) {
  const listOff = storeOff + u32(buf, storeOff + 2)
  const axisCount = u16(buf, listOff)
  const regionCount = u16(buf, listOff + 2)
  if (axisCount !== coords.length) throw new Error('variation region axis count differs from fvar')
  const regions = []
  let pos = listOff + 4
  for (let r = 0; r < regionCount; r++) {
    const axes = []
    for (let a = 0; a < axisCount; a++) {
      axes.push([f2dot14(buf, pos), f2dot14(buf, pos + 2), f2dot14(buf, pos + 4)])
      pos += 6
    }
    regions.push(axes)
  }
  return regions.map(region => regionScalar(coords, region))
}

function varData(buf, off) {
  const itemCount = u16(buf, off)
  let numShorts = u16(buf, off + 2)
  const regionCount = u16(buf, off + 4)
  const longWords = (numShorts & 0x8000) !== 0
  numShorts &= 0x7fff
  let pos = off + 6
  const regionIndexes = []
  for (let i = 0; i < regionCount; i++) {
    regionIndexes.push(u16(buf, pos))
    pos += 2
  }
  const wide = longWords ? i32 : i16
  const bigSize = longWords ? 4 : 2
  const smallSize = longWords ? 2 : 1
  const readSmall = longWords ? i16 : (b, o) => b.readInt8(o)
  const nBig = Math.min(regionCount, numShorts)
  const nSmall = Math.max(regionCount, numShorts) - nBig
  const items = []
  for (let row = 0; row < itemCount; row++) {
    const values = []
    for (let c = 0; c < nBig; c++) {
      values.push(wide(buf, pos))
      pos += bigSize
    }
    for (let c = 0; c < nSmall; c++) {
      values.push(readSmall(buf, pos))
      pos += smallSize
    }
    items.push(values.slice(0, regionCount))
  }
  return { regionIndexes, items }
}

function deltaMap(buf, off) {
  if (off === 0) return null
  const format = buf.readUInt8(off)
  if (format !== 0 && format !== 1) throw new Error(`unsupported DeltaSetIndexMap format ${format}`)
  const entryFormat = buf.readUInt8(off + 1)
  const count = format === 0 ? u16(buf, off + 2) : u32(buf, off + 2)
  let pos = off + (format === 0 ? 4 : 6)
  const innerBits = 1 + (entryFormat & 0x0f)
  const innerMask = (1 << innerBits) - 1
  const outerMask = 0xffffffff - innerMask
  const outerShift = 16 - innerBits
  const entrySize = 1 + ((entryFormat & 0x30) >> 4)
  const values = []
  for (let i = 0; i < count; i++) {
    const raw = buf.readUIntBE(pos, entrySize)
    values.push((((raw & outerMask) << outerShift) | (raw & innerMask)) >>> 0)
    pos += entrySize
  }
  return values
}

function advanceDeltas(hvarBuf, coords) {
  if (!hvarBuf) throw new Error('missing HVAR table')
  const storeOff = u32(hvarBuf, 4)
  if (u16(hvarBuf, storeOff) !== 1) throw new Error('unsupported VarStore format')
  const scalars = varRegions(hvarBuf, storeOff, coords)
  const varDataCount = u16(hvarBuf, storeOff + 6)
  const varDatas = []
  for (let i = 0; i < varDataCount; i++) {
    varDatas.push(varData(hvarBuf, storeOff + u32(hvarBuf, storeOff + 8 + i * 4)))
  }
  const map = deltaMap(hvarBuf, u32(hvarBuf, 8))
  return gid => {
    if (!map || gid >= map.length) return 0
    const varIdx = map[gid]
    const data = varDatas[varIdx >> 16]
    if (!data) return 0
    const item = data.items[varIdx & 0xffff]
    if (!item) return 0
    let delta = 0
    for (let i = 0; i < data.regionIndexes.length; i++) {
      delta += scalars[data.regionIndexes[i]] * item[i]
    }
    return delta
  }
}

function measureWidths(fontBuf) {
  const tables = woff2Tables(fontBuf)
  for (const tag of ['head', 'maxp', 'hhea', 'hmtx', 'fvar', 'cmap', 'HVAR']) {
    if (!tables[tag]) throw new Error(`missing ${tag} table`)
  }
  const upem = u16(tables.head, 18)
  const numGlyphs = u16(tables.maxp, 4)
  const numHMetrics = u16(tables.hhea, 34)
  const lookup = cmapLookup(tables.cmap)
  const axes = fvarAxes(tables.fvar)
  const coords = coordsFor(axes, tables.avar)
  const delta = advanceDeltas(tables.HVAR, coords)
  const baseAdvance = gid => gid < numHMetrics
    ? u16(tables.hmtx, gid * 4)
    : u16(tables.hmtx, (numHMetrics - 1) * 4)
  const widths = {}
  const missing = []
  for (const ch of CHARS) {
    const gid = lookup(ch.codePointAt(0))
    if (gid === 0 || gid >= numGlyphs) {
      missing.push(ch)
    } else {
      widths[ch] = Math.round((baseAdvance(gid) + delta(gid)) / upem * 1000) / 1000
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
const fontFile = join(root, 'node_modules/@fontsource-variable/archivo/files/archivo-latin-wdth-normal.woff2')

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
