import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-doc-counts.mjs')
const ID = 'lint-baseline.json#eslint/complexity'
const marker = (source, key, claim) => `<!-- ratchet: ${source}#${key} -->${claim}<!-- /ratchet -->`
const claim = text => marker('lint-baseline.json', 'eslint/complexity', text)
const baseline = { 'src/a.js': { 'eslint/complexity': 3 }, 'src/b.js': { 'eslint/complexity': 2 } }
const manifest = { 'CODING_STANDARDS.md': { [ID]: 1 } }

/** @param {{ line?: string, otherLine?: string | null, data?: Record<string, object>, recorded?: Record<string, Record<string, number>> }} [options] */
function fixture({ line = '', otherLine = null, data = baseline, recorded = manifest } = {}) {
  const root = mkdtempSync(join(tmpdir(), 'sky-doc-counts-'))
  mkdirSync(join(root, 'frontend'))
  mkdirSync(join(root, 'docs'))
  writeFileSync(join(root, 'CODING_STANDARDS.md'), `${line}\n`)
  if (otherLine) writeFileSync(join(root, 'docs', 'TESTING_STANDARDS.md'), `${otherLine}\n`)
  writeFileSync(join(root, 'frontend', 'lint-baseline.json'), JSON.stringify(data))
  writeFileSync(join(root, 'frontend', 'doc-counts.json'), JSON.stringify(recorded))
  return root
}

function run(root, ...args) {
  return spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' })
}

function check(options) {
  const root = fixture(options)
  try {
    return run(root)
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

function doc(root, name = 'CODING_STANDARDS.md') {
  return readFileSync(join(root, name), 'utf8')
}

describe('doc count ratchet', () => {
  it('passes when a marked claim matches its baseline', () => {
    const r = check({ line: claim('5 hits in 2 files') })
    expect(r.status, r.stderr).toBe(0)
  })

  it('counts the functions a complexity entry records, not their sizes', () => {
    const data = { 'src/a.js': { 'eslint/complexity': { one: 68, two: 20 } }, 'src/b.js': { 'eslint/complexity': { three: 16 } } }
    const right = check({ line: claim('3 functions in 2 files'), data })
    expect(right.status, right.stderr).toBe(0)
    const wrong = check({ line: claim('104 functions in 2 files'), data })
    expect(wrong.status).toBe(1)
    expect(wrong.stderr).toContain('lint-baseline.json has 3')
  })

  it('adds up the counts an ESLint selector entry records', () => {
    const id = 'eslint-selector-suppressions.json#Say it'
    const root = fixture({
      line: marker('eslint-selector-suppressions.json', 'Say it', '5 hits in 2 files'),
      recorded: { 'CODING_STANDARDS.md': { [id]: 1 } },
    })
    writeFileSync(join(root, 'frontend', 'eslint-selector-suppressions.json'), JSON.stringify({
      'src/a.js': { 'no-restricted-syntax': { 'Say it': 4 } }, 'src/b.js': { 'no-restricted-syntax': { 'Say it': 1 } },
    }))
    try {
      const r = run(root)
      expect(r.status, r.stderr).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('fails when the hit count is stale', () => {
    const r = check({ line: claim('4 hits in 2 files') })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('CODING_STANDARDS.md')
    expect(r.stderr).toContain('eslint/complexity')
    expect(r.stderr).toContain('records 4')
  })

  it('fails when the file count is stale', () => {
    const r = check({ line: claim('5 hits in 3 files') })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('records 3')
  })

  it('fails when a marker names an unknown source', () => {
    const r = check({ line: marker('nope.json', 'eslint/complexity', '5 hits in 2 files') })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('unknown source')
  })

  it('fails when a marked key has no entry in the baseline', () => {
    const r = check({ line: marker('lint-baseline.json', 'eslint/missing-rule', '5 hits in 2 files') })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('no recorded count')
  })

  it('fails when every marker is removed from a doc', () => {
    const r = check({ line: 'No markers here.' })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('expected 1 time(s), found 0')
  })

  it('fails when a marker is not recorded in the manifest', () => {
    const r = check({ line: claim('5 hits in 2 files'), recorded: {} })
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('is not in doc-counts.json')
  })

  it('records a new marker in the manifest with --write', () => {
    const root = fixture({ line: claim('5 hits in 2 files'), recorded: {} })
    try {
      expect(run(root, '--write').status).toBe(0)
      expect(JSON.parse(doc(root, join('frontend', 'doc-counts.json'))))
        .toEqual({ 'CODING_STANDARDS.md': { [ID]: 1 } })
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('does not bless marker removal with --write', () => {
    const root = fixture({ line: 'No markers here.' })
    try {
      expect(run(root, '--write').status).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('preserves the unit word when rewriting', () => {
    const root = fixture({ line: claim('4 functions in 1 files') })
    try {
      expect(run(root, '--write').status).toBe(0)
      expect(doc(root)).toBe(`${claim('5 functions in 2 files')}\n`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('rewrites a stale claim to the real counts with --write', () => {
    const root = fixture({ line: claim('4 hits in 1 files') })
    try {
      const r = run(root, '--write')
      expect(r.status, r.stderr).toBe(0)
      expect(doc(root)).toBe(`${claim('5 hits in 2 files')}\n`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('refreshes one doc even when another has a bad marker', () => {
    const root = fixture({
      line: claim('4 hits in 1 files'),
      otherLine: marker('nope.json', 'eslint/complexity', '5 hits in 2 files'),
    })
    try {
      expect(run(root, '--write').status).toBe(1)
      expect(doc(root)).toBe(`${claim('5 hits in 2 files')}\n`)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('drops a ratchet that reached 0 from the manifest with --write and names its marker', () => {
    const root = fixture({ line: claim('5 hits in 2 files'), data: {} })
    try {
      const r = run(root, '--write')
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('CODING_STANDARDS.md:1')
      expect(r.stderr).toContain('reached 0')
      expect(JSON.parse(doc(root, join('frontend', 'doc-counts.json')))).toEqual({ 'CODING_STANDARDS.md': {} })
      writeFileSync(join(root, 'CODING_STANDARDS.md'), 'No markers here.\n')
      expect(run(root).status).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })

  it('checks array-valued test-only-exports-baseline.json counts', () => {
    const id = 'test-only-exports-baseline.json#*'
    const root = fixture({
      line: marker('test-only-exports-baseline.json', '*', '3 hits in 2 files'),
      recorded: { 'CODING_STANDARDS.md': { [id]: 1 } },
    })
    writeFileSync(join(root, 'frontend', 'test-only-exports-baseline.json'), JSON.stringify({
      testOnly: { 'src/lib/a.js': ['one', 'two'], 'src/lib/b.js': ['three'] },
      unimported: { 'src/lib/c.js': ['four'] },
    }))
    try {
      expect(run(root).status).toBe(0)
      writeFileSync(join(root, 'CODING_STANDARDS.md'), `${marker('test-only-exports-baseline.json', '*', '2 hits in 2 files')}\n`)
      expect(run(root).status).toBe(1)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
