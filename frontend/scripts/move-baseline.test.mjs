import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'

const script = join(import.meta.dirname, 'move-baseline.mjs')
const OLD = 'src/lib/a.js'
const NEW = 'src/lib/a.ts'

/** @type {string} */
let root
afterEach(() => rmSync(root, { recursive: true, force: true }))

function project(files, baselines) {
  root = mkdtempSync(join(tmpdir(), 'move-baseline-'))
  mkdirSync(join(root, 'src/lib'), { recursive: true })
  for (const file of files) writeFileSync(join(root, file), '')
  for (const [name, data] of Object.entries(baselines)) writeFileSync(join(root, name), JSON.stringify(data, null, 2) + '\n')
}

function move() {
  const r = spawnSync(process.execPath, [script, '--root', root, OLD, NEW], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

const read = name => JSON.parse(readFileSync(join(root, name), 'utf8'))

describe('move-baseline', () => {
  it('moves the entry to the new path in every baseline, with its counts unchanged', () => {
    const entries = {
      'tsc-baseline.json': 3,
      'lint-baseline.json': { 'eslint/complexity': { big: 20 }, 'unicorn/no-array-sort': 2 },
      'eslint-suppressions.json': { 'no-restricted-syntax': { count: 1 } },
      'eslint-selector-suppressions.json': { 'no-restricted-syntax': { 'Say it': 1 } },
      'session-names-baseline.json': 4,
      'frontend-state-allowlist.json': { count: 5, reason: 'r' },
      'app-javascript-allowlist.json': { reason: 'r' },
    }
    const exportsFile = 'test-only-exports-baseline.json'
    project([NEW], {
      ...Object.fromEntries(Object.entries(entries).map(([name, entry]) => [name, { [OLD]: entry, 'src/lib/b.js': entry }])),
      [exportsFile]: { testOnly: { [OLD]: ['one'] }, unimported: { [OLD]: ['two'] } },
    })
    expect(move().code).toBe(0)
    for (const [name, entry] of Object.entries(entries)) expect(read(name), name).toEqual({ [NEW]: entry, 'src/lib/b.js': entry })
    expect(read(exportsFile)).toEqual({ testOnly: { [NEW]: ['one'] }, unimported: { [NEW]: ['two'] } })
  })

  it('refuses to add to a path that already has an entry, and writes nothing', () => {
    const tsc = { [OLD]: 1 }
    const lint = { [OLD]: { r: 1 }, [NEW]: { r: 1 } }
    project([NEW], { 'tsc-baseline.json': tsc, 'lint-baseline.json': lint })
    const r = move()
    expect(r.code).toBe(1)
    expect(r.out).toContain('would raise its count')
    expect(read('tsc-baseline.json')).toEqual(tsc)
    expect(read('lint-baseline.json')).toEqual(lint)
  })

  it('refuses while the old file still exists, or when the new one does not', () => {
    project([OLD, NEW], { 'tsc-baseline.json': { [OLD]: 1 } })
    expect(move().out).toContain('still exists')
    rmSync(join(root, OLD))
    rmSync(join(root, NEW))
    const r = move()
    expect(r.code).toBe(1)
    expect(r.out).toContain('does not exist')
    expect(read('tsc-baseline.json')).toEqual({ [OLD]: 1 })
  })
})
