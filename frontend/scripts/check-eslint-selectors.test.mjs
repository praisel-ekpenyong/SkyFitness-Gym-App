import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { spawnSync } from 'node:child_process'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-eslint-selectors.mjs')
const fixtures = join(here, 'fixtures', 'eslint-selectors')

function run(root) {
  return spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
}

describe('eslint selector ratchet', () => {
  it('passes when a suppressed hit is the recorded selector', () => {
    const r = run(join(fixtures, 'pass'))
    expect(r.status, r.stderr).toBe(0)
  })

  it('fails when a file swaps its suppressed selector for another', () => {
    const r = run(join(fixtures, 'fail'))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('swapped.js')
    expect(r.stderr).toContain('banned selector')
  })

  it('fails when a recorded selector no longer occurs', () => {
    const r = run(join(fixtures, 'stale'))
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('clean.js')
    expect(r.stderr).toContain('stale')
  })

  it('leaves an unsorted baseline untouched with --write', () => {
    const root = mkdtempSync(join(tmpdir(), 'sky-selector-write-'))
    try {
      cpSync(join(fixtures, 'pass'), root, { recursive: true })
      writeFileSync(join(root, 'zlast.js'), 'allowed()\n')
      writeFileSync(join(root, 'eslint-suppressions.json'), JSON.stringify({
        'zlast.js': { 'no-restricted-syntax': { count: 1 } }, 'allowed.js': { 'no-restricted-syntax': { count: 1 } },
      }))
      const recorded = `${JSON.stringify({
        'zlast.js': { 'no-restricted-syntax': { 'allowed selector': 1 } },
        'allowed.js': { 'no-restricted-syntax': { 'allowed selector': 1 } },
      }, null, 2)}\n`
      writeFileSync(join(root, 'eslint-selector-suppressions.json'), recorded)
      const r = spawnSync(process.execPath, [script, '--root', root, '--write'], { encoding: 'utf8' })
      expect(r.status, r.stderr).toBe(0)
      expect(readFileSync(join(root, 'eslint-selector-suppressions.json'), 'utf8')).toBe(recorded)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
