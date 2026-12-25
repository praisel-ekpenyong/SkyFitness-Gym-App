import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-ts-comments.mjs')
const fixtures = join(here, 'fixtures', 'ts-comments')

function run(root) {
  return spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
}

describe('ts-comment check', () => {
  it('passes a tree with no ts directives', () => {
    const r = run(join(fixtures, 'clean'))
    expect(r.status, r.stderr).toBe(0)
  })

  it('fails a .js file that opts out of tsc, naming the file and line', () => {
    const r = run(join(fixtures, 'bad'))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('bad.js:1')
    expect(r.stderr).toContain('bad.js:3')
    expect(r.stderr).toContain('bad.js:6')
  })

  it('skips the copy of the source that a stopped mutation run leaves behind', () => {
    const root = mkdtempSync(join(tmpdir(), 'ts-comments-'))
    try {
      mkdirSync(join(root, '.stryker-tmp-lib/sandbox-1'), { recursive: true })
      writeFileSync(join(root, '.stryker-tmp-lib/sandbox-1/a.ts'), ['//', '@ts-nocheck'].join(' ') + '\n')
      const r = run(root)
      expect(r.status, r.stderr).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it.each(['a.test.js', 'tool.mjs', 'a.ts', 'a.tsx'])('fails %s, since every source file is type-checked', name => {
    const root = mkdtempSync(join(tmpdir(), 'ts-comments-'))
    try {
      writeFileSync(join(root, name), ['//', '@ts-nocheck'].join(' ') + '\n')
      const r = run(root)
      expect(r.status).toBe(1)
      expect(r.stderr).toContain(`${name}:1`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
