import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, relative } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { isComponentFile, sourceFiles } from './source-files.js'

const root = mkdtempSync(join(tmpdir(), 'source-files-'))
afterEach(() => rmSync(root, { recursive: true, force: true }))

describe('sourceFiles', () => {
  it('finds JavaScript and TypeScript, and leaves out tests and other files', () => {
    for (const dir of ['lib', 'test']) mkdirSync(join(root, dir))
    for (const name of ['a.js', 'b.jsx', 'lib/c.ts', 'lib/d.tsx', 'lib/c.test.ts', 'b.test.jsx', 'e.spec.tsx', 'f.css', 'test/g.js']) writeFileSync(join(root, name), '')
    expect(sourceFiles(root).map(f => relative(root, f)).toSorted()).toEqual(['a.js', 'b.jsx', 'lib/c.ts', 'lib/d.tsx'])
  })

  it('tells a component file from a plain module', () => {
    expect(['a.jsx', 'a.tsx'].every(isComponentFile)).toBe(true)
    expect(['a.js', 'a.ts', 'a.test.tsx'].some(isComponentFile)).toBe(false)
  })
})
