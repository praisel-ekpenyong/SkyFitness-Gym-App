import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-doc-paths.mjs')

function fixture(line, files = []) {
  const root = mkdtempSync(join(tmpdir(), 'sky-doc-paths-'))
  mkdirSync(join(root, 'docs'), { recursive: true })
  writeFileSync(join(root, 'CODING_STANDARDS.md'), `${line}\n`)
  for (const file of files) {
    mkdirSync(join(root, dirname(file)), { recursive: true })
    writeFileSync(join(root, file), '')
  }
  return root
}

function check(line, files) {
  const root = fixture(line, files)
  try {
    return spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' })
  } finally {
    rmSync(root, { recursive: true, force: true })
  }
}

describe('doc path check', () => {
  it('passes when a markdown link and a backticked path exist', () => {
    const r = check('[ADR](./docs/adr/0001-x.md) and `frontend/src/a.js`', ['docs/adr/0001-x.md', 'frontend/src/a.js'])
    expect(r.status, r.stderr).toBe(0)
  })

  it('fails when a markdown link target is missing', () => {
    const r = check('[ADR](./docs/adr/0001-x.md)')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('CODING_STANDARDS.md:1')
    expect(r.stderr).toContain('docs/adr/0001-x.md')
    expect(r.stderr).toContain('does not exist')
  })

  it('fails when a backticked frontend path is missing', () => {
    const r = check('Runs: `frontend/scripts/nope.mjs`')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('frontend/scripts/nope.mjs')
  })

  it('passes commands, placeholders, external and anchor links', () => {
    const line = '`frontend/scripts/a.mjs --write` `frontend/src/b.js` `frontend/.stryker/<layer>/` [web](https://example.com/x) [anchor](#top)'
    const r = check(line, ['frontend/scripts/a.mjs', 'frontend/src/b.js'])
    expect(r.status, r.stderr).toBe(0)
  })

  it('fails when a doc names a source file by an old name, short path or bare', () => {
    const r = check('`Modals.jsx` and `lib/units.js`', ['frontend/src/components/Modals.tsx', 'frontend/src/lib/units.ts'])
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('Modals.jsx')
    expect(r.stderr).toContain('lib/units.js')
  })

  it('passes a short path and a bare name that exist, and the downloaded media folder', () => {
    const r = check('`Modals.tsx` `lib/units.ts` `frontend/public/media/`', ['frontend/src/components/Modals.tsx', 'frontend/src/lib/units.ts'])
    expect(r.status, r.stderr).toBe(0)
  })

  it.each([
    '`frontend/src/b.js:20`', '`b.js:20-24`', 'b.js:20', '`b.js` (line 20)', '`b.js` (lines 20 and 31)', '[b](./frontend/src/b.js#L20)',
  ])('fails a line number, since the code under it moves: %s', line => {
    const r = check(line, ['frontend/src/b.js'])
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('CODING_STANDARDS.md:1')
    expect(r.stderr).toContain('name the function')
  })

  it.each(['`6972de7`', 'fixed in 6972de7', '`8b448060`', '2ce7f7927bc0d6ee1a5dc1e3bf6bb9e8c4b5a1f0'])('fails a commit reference, since a clone may not hold it: %s', line => {
    const r = check(line)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('CODING_STANDARDS.md:1')
    expect(r.stderr).toContain('say what the commit fixed')
  })

  it('passes numbers, dates, colours, issue links and words that only look like one', () => {
    const r = check('6247 errors, 20261225, `#0c0e12ff`, #122, `1234567`, effaced, one line, `localhost:5173`, `(getDay() + 6) % 7`')
    expect(r.status, r.stderr).toBe(0)
  })

  it('leaves the ADRs alone, since they record what was true on their date', () => {
    const root = fixture('text', ['docs/adr/0001-x.md'])
    try {
      writeFileSync(join(root, 'docs/adr/0001-x.md'), '`b.js:20` `6972de7`\n')
      expect(spawnSync(process.execPath, [script, '--root', root], { encoding: 'utf8' }).status).toBe(0)
    } finally {
      rmSync(root, { recursive: true, force: true })
    }
  })
})
