import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const script = join(import.meta.dirname, 'check-app-javascript.mjs')

/** @type {string | undefined} */
let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

/**
 * @param {string[]} files
 * @param {Record<string, { reason?: string }>} [allowlist]
 */
function check(files, allowlist = {}) {
  const dir = root = mkdtempSync(join(tmpdir(), 'app-javascript-'))
  mkdirSync(join(dir, 'src'))
  for (const file of files) {
    mkdirSync(dirname(join(dir, file)), { recursive: true })
    writeFileSync(join(dir, file), 'export const a = 1\n')
  }
  writeFileSync(join(dir, 'app-javascript-allowlist.json'), JSON.stringify(allowlist))
  const r = spawnSync(process.execPath, [script, '--root', dir], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

describe('check-app-javascript', () => {
  it.each(['a.js', 'views/New.jsx', 'lib/deep/a.mjs', 'lib/a.cjs', 'lib/test/a.js', 'lib/latest.js'])('fails a new src/%s and states the rule', file => {
    expect(check([`src/${file}`])).toEqual({
      code: 1,
      out: `src/${file}: app code is TypeScript. Write a .tsx file if it has JSX, otherwise a .ts file (ADR 0035).\n`,
    })
  })

  it('passes TypeScript, tests, src/test/ and an allowed file', () => {
    const files = [
      'src/a.ts', 'src/views/A.tsx', 'src/styles.css', 'src/data.json',
      'src/a.test.js', 'src/views/A.test.jsx', 'src/lib/a.spec.mjs', 'src/test/helper.js', 'src/test/deep/host.jsx',
      'src/lib/data.js', 'scripts/tool.mjs', 'vite.config.js',
    ]
    expect(check(files, { 'src/lib/data.js': { reason: 'pure data' } })).toEqual({ code: 0, out: '' })
  })

  it.each([
    ['whose file is gone', []],
    ['whose file was converted', ['src/lib/data.ts']],
  ])('fails an allowlist entry %s', (_, files) => {
    expect(check(files, { 'src/lib/data.js': { reason: 'pure data' } })).toEqual({
      code: 1,
      out: 'src/lib/data.js: the allowlist is stale, there is no such file. Drop the entry from app-javascript-allowlist.json.\n',
    })
  })

  it.each([['no reason', {}], ['a blank reason', { reason: ' ' }]])('fails an allowlist entry with %s', (_, entry) => {
    expect(check(['src/lib/data.js'], { 'src/lib/data.js': entry })).toEqual({
      code: 1,
      out: 'src/lib/data.js: the allowlist entry has no reason. Say why the file stays JavaScript in app-javascript-allowlist.json.\n',
    })
  })

  it.each(['src/a.test.js', 'src/test/helper.js', 'src/a.ts', 'scripts/tool.mjs'])('fails an allowlist entry for %s, which needs none', file => {
    expect(check([file], { [file]: { reason: 'none' } })).toEqual({
      code: 1,
      out: `${file}: this file needs no allowlist entry. Drop it from app-javascript-allowlist.json.\n`,
    })
  })

  it('runs in npm run typecheck and passes the real tree', () => {
    const { scripts } = JSON.parse(readFileSync(join(import.meta.dirname, '..', 'package.json'), 'utf8'))
    expect(scripts.typecheck.split(' && ')).toContain('node scripts/check-app-javascript.mjs')
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8' })
    expect(r.stderr).toBe('')
    expect(r.status).toBe(0)
  })
})
