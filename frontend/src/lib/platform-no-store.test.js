import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'
import { sourceFiles } from '../test/source-files.js'

const SRC = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const PLATFORM = join(SRC, 'platform')
const SPECIFIER = /\bfrom\s*['"]([^'"]+)['"]|\bimport\s*\(\s*['"]([^'"]+)['"]|^\s*import\s+['"]([^'"]+)['"]/gm

function storeImports(file, text) {
  return [...text.matchAll(SPECIFIER)]
    .map(m => m[1] || m[2] || m[3])
    .filter(spec => spec.startsWith('.') && relative(SRC, resolve(dirname(file), spec)).split(sep)[0] === 'store')
}

describe('platform/ imports no store', () => {
  it('flags a planted store import', () => {
    const file = join(PLATFORM, 'planted.js')
    expect(storeImports(file, "import { useUI } from '../store/useUI.ts'")).toEqual(['../store/useUI.ts'])
    expect(storeImports(file, "const m = await import('../store/useStore.ts')")).toEqual(['../store/useStore.ts'])
    expect(storeImports(file, "import { t } from '../lib/i18n.ts'\nimport { x } from './mobile.js'")).toEqual([])
  })

  it('has none today', () => {
    const offenders = sourceFiles(PLATFORM).flatMap(file =>
      storeImports(file, readFileSync(file, 'utf8')).map(spec => `${relative(PLATFORM, file)} -> ${spec}`))
    expect(offenders).toEqual([])
  })
})
