import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const LIB = dirname(fileURLToPath(import.meta.url))
const SRC = resolve(LIB, '..')
const BANNED = new Set(['store', 'components', 'sheets', 'views', 'platform'])
const BANNED_PACKAGES = ['react', 'react-dom', 'zustand', '@capacitor']
const BANNED_GLOBALS = ['localStorage', 'sessionStorage', 'document', 'window', 'navigator', 'indexedDB', 'Capacitor']

const GLOBAL_ALLOWLIST = {}

function allowlistProblems(allowlist) {
  const problems = []
  for (const [rel, entry] of Object.entries(allowlist)) {
    const path = join(LIB, rel)
    if (!existsSync(path) || !statSync(path).isFile()) problems.push(`${rel} must be an existing file`)
    if (!entry.reason?.trim()) problems.push(`${rel} must have a reason`)
  }
  return problems
}

const SPECIFIER = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm
const GLOBAL_USE = new RegExp(`(?<![\\w$.])(${BANNED_GLOBALS.join('|')})(?![\\w$])`, 'g')

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.jsx?$/.test(name) && !/\.(test|spec)\./.test(name) ? [path] : []
  })
}

function specifiers(text) {
  return [...text.matchAll(SPECIFIER)].map(m => m[1] || m[2] || m[3])
}

function escapesLib(file, spec) {
  if (spec.startsWith('.')) {
    const [top] = relative(SRC, resolve(dirname(file), spec)).split(sep)
    return BANNED.has(top)
  }
  const parts = spec.replace(/^[@~]\//, '').split('/')
  const srcAt = parts.indexOf('src')
  const top = srcAt === -1 ? parts[0] : parts[srcAt + 1]
  return BANNED.has(top)
}

function isBannedPackage(spec) {
  return BANNED_PACKAGES.some(pkg => spec === pkg || spec.startsWith(`${pkg}/`))
}

function splitSource(text) {
  let out = ''
  let lit = ''
  let i = 0
  const braces = []
  const blank = s => s.replace(/[^\n]/g, ' ')
  const skipString = quote => {
    let j = i + 1
    while (j < text.length && text[j] !== quote && text[j] !== '\n') j += text[j] === '\\' ? 2 : 1
    out += blank(text.slice(i, j + 1))
    lit += text.slice(i, j + 1)
    i = j + 1
  }
  const skipTemplate = () => {
    let j = i
    while (j < text.length) {
      if (text[j] === '\\') { j += 2; continue }
      if (text[j] === '`') { out += blank(text.slice(i, j + 1)); lit += text.slice(i, j) + ' '; i = j + 1; return }
      if (text[j] === '$' && text[j + 1] === '{') {
        out += blank(text.slice(i, j + 2)); lit += text.slice(i, j) + '  '; i = j + 2; braces.push(0); return
      }
      j++
    }
    out += blank(text.slice(i)); lit += text.slice(i); i = text.length
  }
  while (i < text.length) {
    const c = text[i], n = text[i + 1]
    if (c === '/' && n === '/') {
      const end = text.indexOf('\n', i)
      const stop = end === -1 ? text.length : end
      out += blank(text.slice(i, stop)); lit += blank(text.slice(i, stop)); i = stop
    } else if (c === '/' && n === '*') {
      const end = text.indexOf('*/', i + 2)
      const stop = end === -1 ? text.length : end + 2
      out += blank(text.slice(i, stop)); lit += blank(text.slice(i, stop)); i = stop
    } else if (c === '"' || c === "'") {
      skipString(c)
    } else if (c === '`') {
      i++; out += ' '; lit += ' '; skipTemplate()
    } else if (braces.length && c === '{') {
      braces[braces.length - 1]++; out += c; lit += ' '; i++
    } else if (braces.length && c === '}') {
      if (braces[braces.length - 1] === 0) { braces.pop(); out += ' '; lit += ' '; i++; skipTemplate() }
      else { braces[braces.length - 1]--; out += c; lit += ' '; i++ }
    } else {
      out += c; lit += c === '\n' ? c : ' '; i++
    }
  }
  return { code: out, literals: lit }
}

const codeOnly = text => splitSource(text).code

function bannedGlobals(text) {
  return [...codeOnly(text).matchAll(GLOBAL_USE)].map(m => m[1])
}

// A CSS custom property or a hex colour inside a string or template: styling that belongs to
// components/, styles/ or the platform/ print edge. Comments are not scanned, so an issue
// reference like (#335) never trips it; `&#123;` (an HTML character reference) is not a colour.
const CSS_IN_STRING = /var\(--|(?<![\w&])#(?:[0-9a-fA-F]{8}|[0-9a-fA-F]{6}|[0-9a-fA-F]{3,4})(?![\w-])/g

function cssStrings(text) {
  return [...splitSource(text).literals.matchAll(CSS_IN_STRING)].map(m => m[0])
}

describe('the purity checks themselves', () => {
  it('flags framework and platform packages', () => {
    expect(['react', 'react-dom/client', 'react/jsx-runtime', 'zustand', '@capacitor/core'].every(isBannedPackage)).toBe(true)
    expect(['reactive', 'zustand-lite', 'vitest', './react.js'].some(isBannedPackage)).toBe(false)
  })

  it('flags browser globals used as code', () => {
    expect(bannedGlobals('const w = window.innerWidth')).toEqual(['window'])
    expect(bannedGlobals('if (typeof navigator !== "undefined") x()')).toEqual(['navigator'])
    expect(bannedGlobals('localStorage.getItem(k); indexedDB.open(n)')).toEqual(['localStorage', 'indexedDB'])
    expect(bannedGlobals('const s = `${document.title}!`')).toEqual(['document'])
  })

  it('ignores comments, strings, template text and property names', () => {
    const quiet = [
      '// reads window size',
      '/* the document view */',
      "const a = 'window.open'",
      'const b = "document"',
      'const c = `print the document ${n} times`',
      'opts.window = 3; ctx.navigator.share()',
      'const documents = []; const windowed = 1',
    ].join('\n')
    expect(bannedGlobals(quiet)).toEqual([])
  })

  it('flags a CSS variable or a hex colour in a string or template', () => {
    expect(cssStrings("const c = 'var(--x)'")).toEqual(['var(--'])
    expect(cssStrings('const c = "#aabbcc"')).toEqual(['#aabbcc'])
    expect(cssStrings('const css = `a { color: #abc; background: #aabbccdd }`')).toEqual(['#abc', '#aabbccdd'])
    expect(cssStrings('const s = `${x} b { fill: var(--accent) }`')).toEqual(['var(--'])
  })

  it('ignores comments, code, SVG path data and character references', () => {
    const quiet = [
      '// colour was #aabbcc, see (#335)',
      '/* var(--x) */',
      "const p = 'M272.91 422.84c-18.95-17.19-22-57-12.64-78.79z'",
      "const e = '&#123;'",
      "const id = 'set#1'",
      'const v = cssVar(x)',
    ].join('\n')
    expect(cssStrings(quiet)).toEqual([])
  })
})

describe('lib/ stays pure and owns no browser or UI edge', () => {
  it('imports nothing from store/, components/, sheets/, views/ or platform/', () => {
    const offenders = sourceFiles(LIB).flatMap(file =>
      specifiers(readFileSync(file, 'utf8'))
        .filter(spec => escapesLib(file, spec))
        .map(spec => `${relative(LIB, file)} -> ${spec}`)
    )
    expect(offenders).toEqual([])
  })

  it('imports no React, React DOM, Zustand or Capacitor package', () => {
    const offenders = sourceFiles(LIB).flatMap(file =>
      specifiers(readFileSync(file, 'utf8'))
        .filter(isBannedPackage)
        .map(spec => `${relative(LIB, file)} -> ${spec}`)
    )
    expect(offenders).toEqual([])
  })

  it(`uses none of ${BANNED_GLOBALS.join(', ')}`, () => {
    const offenders = sourceFiles(LIB).flatMap(file => {
      const rel = relative(LIB, file).split(sep).join('/')
      const allowed = GLOBAL_ALLOWLIST[rel]?.globals ?? []
      return [...new Set(bannedGlobals(readFileSync(file, 'utf8')))]
        .filter(name => !allowed.includes(name))
        .map(name => `${rel} uses ${name}`)
    })
    expect(offenders).toEqual([])
  })

  it('holds no CSS variable or hex colour string (styling lives outside lib/)', () => {
    const offenders = sourceFiles(LIB).flatMap(file =>
      [...new Set(cssStrings(readFileSync(file, 'utf8')))].map(hit => `${relative(LIB, file)} has ${hit}`))
    expect(offenders).toEqual([])
  })

  it('scans body-paths.js, whose SVG path strings carry no colour, with no exemption', () => {
    expect(sourceFiles(LIB).map(f => relative(LIB, f))).toContain('body-paths.js')
    expect(cssStrings(readFileSync(join(LIB, 'body-paths.js'), 'utf8'))).toEqual([])
  })

  it('allowlists only files that exist, each with a reason', () => {
    expect(allowlistProblems(GLOBAL_ALLOWLIST)).toEqual([])
  })

  it('accepts an allowlisted file that exists and has a reason', () => {
    expect(allowlistProblems({ 'dates.js': { reason: 'clock owner' } })).toEqual([])
  })

  it('rejects an allowlist entry for a file that does not exist', () => {
    expect(allowlistProblems({ 'no-such-file.js': { reason: 'x' } }))
      .toEqual(['no-such-file.js must be an existing file'])
  })

  it('rejects an allowlist entry with a blank reason', () => {
    expect(allowlistProblems({ 'dates.js': { reason: '  ' } }))
      .toEqual(['dates.js must have a reason'])
  })
})
