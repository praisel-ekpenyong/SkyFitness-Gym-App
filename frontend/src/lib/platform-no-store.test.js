import { describe, expect, it } from 'vitest'
import { readFileSync, readdirSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

// platform/ is the browser and device edge. Store and domain logic stay out of it:
// its Adapters take what they need by injection, so nothing in it imports store/.
const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PLATFORM = join(SRC, 'platform')
const SPECIFIER = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm

function sourceFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return sourceFiles(path)
    return /\.jsx?$/.test(name) && !/\.(test|spec)\./.test(name) ? [path] : []
  })
}

function storeImports(file, text) {
  return [...text.matchAll(SPECIFIER)]
    .map(m => m[1] || m[2] || m[3])
    .filter(spec => spec.startsWith('.') && relative(SRC, resolve(dirname(file), spec)).split(sep)[0] === 'store')
}

describe('platform/ imports no store', () => {
  it('flags a planted store import', () => {
    const file = join(PLATFORM, 'planted.js')
    expect(storeImports(file, "import { useUI } from '../store/useUI.js'")).toEqual(['../store/useUI.js'])
    expect(storeImports(file, "const m = await import('../store/useStore.js')")).toEqual(['../store/useStore.js'])
    expect(storeImports(file, "import { t } from '../lib/i18n.js'\nimport { x } from './mobile.js'")).toEqual([])
  })

  it('has none today', () => {
    const offenders = sourceFiles(PLATFORM).flatMap(file =>
      storeImports(file, readFileSync(file, 'utf8')).map(spec => `${relative(PLATFORM, file)} -> ${spec}`))
    expect(offenders).toEqual([])
  })
})
