import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-lint-baseline.mjs')
const fixture = join(here, 'fixtures', 'lint-baseline')
const RULE = 'typescript/no-floating-promises'

let root
afterEach(() => rmSync(root, { recursive: true, force: true }))

function project(baseline) {
  root = mkdtempSync(join(tmpdir(), 'lint-baseline-'))
  cpSync(fixture, root, { recursive: true })
  if (baseline !== undefined) writeFileSync(join(root, 'lint-baseline.json'), JSON.stringify(baseline))
  return root
}

function check(...args) {
  const r = spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

const baseline = () => JSON.parse(readFileSync(join(root, 'lint-baseline.json'), 'utf8'))

describe('check-lint-baseline', () => {
  it('fails a known hit against an empty baseline', () => {
    project({})
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('hit.js')
    expect(r.out).toContain(RULE)
  })

  it('passes when the baseline records exactly the hits', () => {
    project({ 'hit.js': { [RULE]: 2 } })
    expect(check().code).toBe(0)
  })

  it('fails a stale entry: a baseline above the real count', () => {
    project({ 'hit.js': { [RULE]: 3 } })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('stale')
  })

  it('fails a stale entry for a file that no longer exists', () => {
    project({ 'hit.js': { [RULE]: 2 }, 'gone.js': { [RULE]: 1 } })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('gone.js')
  })

  describe('--write', () => {
    it('lowers a stale count and drops entries that no longer occur', () => {
      project({ 'hit.js': { [RULE]: 3 }, 'gone.js': { [RULE]: 1 } })
      expect(check('--write').code).toBe(0)
      expect(baseline()).toEqual({ 'hit.js': { [RULE]: 2 } })
      expect(check().code).toBe(0)
    })

    it('never raises a count: new hits stay out of the baseline and still fail', () => {
      project({ 'hit.js': { [RULE]: 1 } })
      const r = check('--write')
      expect(r.code).toBe(1)
      expect(baseline()).toEqual({ 'hit.js': { [RULE]: 1 } })
    })

    it('never adds a file that was not in the baseline', () => {
      project({})
      expect(check('--write').code).toBe(1)
      expect(baseline()).toEqual({})
    })
  })

  describe('complexity, recorded per function', () => {
    const COMPLEXITY = 'eslint/complexity'
    const body = complexity => `(x) {\n${Array.from({ length: complexity - 1 }, (_, i) => `  if (x === ${i}) return ${i * 2}\n`).join('')}  return -1\n}`
    const named = (name, complexity) => `export function ${name}${body(complexity)}\n`
    const unnamed = complexity => `[1].map(function ${body(complexity)})\n`

    function complex(source, sizes) {
      project({ 'hit.js': { [RULE]: 2 }, ...(sizes && { 'big.js': { [COMPLEXITY]: sizes } }) })
      const rc = JSON.parse(readFileSync(join(root, '.oxlintrc.json'), 'utf8'))
      rc.rules[COMPLEXITY] = ['error', { max: 15, variant: 'modified' }]
      writeFileSync(join(root, '.oxlintrc.json'), JSON.stringify(rc))
      writeFileSync(join(root, 'big.js'), source)
    }
    const recorded = () => baseline()['big.js']?.[COMPLEXITY]

    it('passes when every function is recorded at its size', () => {
      complex(named('big', 20) + named('bigger', 30), { big: 20, bigger: 30 })
      expect(check()).toEqual({ code: 0, out: '' })
    })

    it('fails a function that grows, with the number of hits unchanged, and --write does not raise it', () => {
      complex(named('big', 21), { big: 20 })
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('big.js:1')
      expect(r.out).toContain('`big` grew from 20 to 21')
      expect(check('--write').code).toBe(1)
      expect(recorded()).toEqual({ big: 20 })
    })

    it('fails a function that shrinks but stays over the limit, and --write lowers it', () => {
      complex(named('big', 18), { big: 20 })
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('`big` is stale, the baseline records 20 but it is 18')
      expect(check('--write').code).toBe(0)
      expect(recorded()).toEqual({ big: 18 })
    })

    it('fails a function back within the limit, and --write drops it', () => {
      complex(named('big', 15), { big: 20 })
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('`big` is stale')
      expect(check('--write').code).toBe(0)
      expect(baseline()).toEqual({ 'hit.js': { [RULE]: 2 } })
    })

    it('fails a new function that takes the place of a fixed one, with and without --write', () => {
      complex(named('fixed', 5) + named('fresh', 16), { fixed: 20 })
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('`fresh` is 16')
      expect(r.out).toContain('`fixed` is stale')
      expect(check('--write').code).toBe(1)
      expect(recorded()).toBeUndefined()
    })

    it('fails a function in a file with no entry, and --write does not add it', () => {
      complex(named('big', 16))
      expect(check().code).toBe(1)
      expect(check('--write').code).toBe(1)
      expect(recorded()).toBeUndefined()
    })

    it('does not read an old count as a size', () => {
      complex(named('big', 16), 1)
      expect(check().code).toBe(1)
      expect(check('--write').code).toBe(1)
      expect(recorded()).toBeUndefined()
    })

    it('keeps unnamed functions apart, largest first, wherever they sit in the file', () => {
      const sizes = { '(unnamed)': 25, '(unnamed) 2': 18 }
      complex(unnamed(18) + unnamed(25), sizes)
      expect(check()).toEqual({ code: 0, out: '' })
      writeFileSync(join(root, 'big.js'), `\n\n${unnamed(25)}${unnamed(18)}`)
      expect(check()).toEqual({ code: 0, out: '' })
      writeFileSync(join(root, 'big.js'), unnamed(25) + unnamed(19))
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('`(unnamed) 2` grew from 18 to 19')
    })

    it('keeps functions that share a name apart', () => {
      complex(`export const a = { run${body(18)} }\nexport const b = { run${body(25)} }\n`, { run: 25, 'run 2': 18 })
      expect(check()).toEqual({ code: 0, out: '' })
      writeFileSync(join(root, 'lint-baseline.json'), JSON.stringify({ 'hit.js': { [RULE]: 2 }, 'big.js': { [COMPLEXITY]: { run: 25 } } }))
      expect(check().out).toContain('`run 2` is 18')
    })
  })

  describe('sky/patterns, recorded per message', () => {
    const PATTERNS = 'sky/patterns'
    const KG = "No `|| 'kg'` fallback: read the Profile unit with profileUnit; other units go through lib/units.ts (sanitizeUnit, entryUnit)."
    const MODULO = 'Format durations and times through lib/format.ts or lib/dates.ts, not `% 60`.'
    const kg = "export const u = x => x || 'kg'\n"
    const modulo = 'export const m = s => s % 60\n'

    function withPatterns(source, recorded) {
      project({ 'hit.js': { [RULE]: 2 }, ...(recorded && { 'src/a.test.js': { [PATTERNS]: recorded } }) })
      for (const name of ['.oxlintrc.patterns.json', 'lint-rules']) cpSync(join(here, '..', name), join(root, name), { recursive: true })
      mkdirSync(join(root, 'src'))
      writeFileSync(join(root, 'src', 'a.test.js'), source)
    }

    it('passes when each message is recorded at its count', () => {
      withPatterns(kg + modulo + modulo.replace('m =', 'n ='), { [KG]: 1, [MODULO]: 2 })
      expect(check()).toEqual({ code: 0, out: '' })
    })

    it('fails a file that swaps one pattern for another, with and without --write', () => {
      withPatterns(modulo, { [KG]: 1 })
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain(`${PATTERNS} "${MODULO}" has 1 hits, the baseline allows 0`)
      expect(r.out).toContain(`${PATTERNS} "${KG}" is stale`)
      expect(check('--write').code).toBe(1)
      expect(baseline()).toEqual({ 'hit.js': { [RULE]: 2 } })
    })

    it('fails a pattern in a file with no entry', () => {
      withPatterns(kg)
      expect(check().code).toBe(1)
    })

    it.each([
      ['a disable comment', `// ${'eslint'}-disable-next-line sky/patterns\n`],
      ['an inline rule setting', `/* ${'eslint'} sky/patterns: 'off' */\n`],
    ])('fails %s in a test file', (_name, comment) => {
      withPatterns(`${comment}export const x = 1\n`)
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('src/a.test.js:1')
      expect(r.out).toContain('disable comment')
    })
  })

  describe('disable comments', () => {
    const passing = { 'hit.js': { [RULE]: 2 } }
    const comment = kind => `// ${kind}-disable-next-line ${RULE}\n`

    it.each(['oxlint', 'eslint'])('fails a %s disable comment, even with the baseline exact', kind => {
      project(passing)
      writeFileSync(join(root, 'quiet.js'), `${comment(kind)}export const x = 1\n`)
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('quiet.js:1')
      expect(r.out).toContain('disable comment')
    })

    it('fails a block disable comment for the whole file', () => {
      project(passing)
      writeFileSync(join(root, 'quiet.js'), `/* ${'oxlint'}-disable */\nexport const x = 1\n`)
      expect(check().code).toBe(1)
    })

    it('skips the copy of the source that a stopped mutation run leaves behind', () => {
      project(passing)
      mkdirSync(join(root, '.stryker-tmp-lib/sandbox-1'), { recursive: true })
      writeFileSync(join(root, '.stryker-tmp-lib/sandbox-1/quiet.js'), `${comment('oxlint')}export const x = 1\n`)
      const r = check()
      expect(r.code, r.out).toBe(0)
    })

    it('ignores the words in a string or a file oxlint ignores', () => {
      project(passing)
      writeFileSync(join(root, 'words.js'), "export const s = 'oxlint-disable'\n")
      const rc = JSON.parse(readFileSync(join(root, '.oxlintrc.json'), 'utf8'))
      writeFileSync(join(root, '.oxlintrc.json'), JSON.stringify({ ...rc, ignorePatterns: ['skip/**'] }))
      mkdirSync(join(root, 'skip'))
      writeFileSync(join(root, 'skip', 'quiet.js'), `${comment('oxlint')}export const x = 1\n`)
      expect(check().code).toBe(0)
    })
  })

  describe('test files', () => {
    const passing = { 'hit.js': { [RULE]: 2 } }
    const realTestConfig = readFileSync(join(here, '..', '.oxlintrc.tests.json'), 'utf8')

    function withTest(source) {
      project(passing)
      writeFileSync(join(root, '.oxlintrc.tests.json'), realTestConfig)
      const rc = JSON.parse(readFileSync(join(root, '.oxlintrc.json'), 'utf8'))
      writeFileSync(join(root, '.oxlintrc.json'), JSON.stringify({ ...rc, ignorePatterns: [...(rc.ignorePatterns ?? []), '**/*.test.*', 'src/test/**'] }))
      writeFileSync(join(root, 'weak.test.js'), source)
    }

    it('fails a test with no assertion', () => {
      withTest("import { it } from 'vitest'\nit('does a thing', () => {})\n")
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('weak.test.js')
      expect(r.out).toContain('jest/expect-expect')
    })

    it('fails an assertion that a branch can skip', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => {\n  const x = [1]\n  if (x.length) expect(x[0]).toBe(1)\n})\n")
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('jest/no-conditional-expect')
    })

    it('fails a focused test', () => {
      withTest("import { it, expect } from 'vitest'\nit.only('checks it', () => { expect(1).toBe(1) })\n")
      expect(check().out).toContain('jest/no-focused-tests')
    })

    it('fails a test that leaves a variable unused', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { const spare = 1; expect(1).toBe(1) })\n")
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('eslint/no-unused-vars')
    })

    it('fails a test that sets one key twice, so the first value is never tested', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect({ a: 1, a: 2 }).toEqual({ a: 2 }) })\n")
      expect(check().out).toContain('eslint/no-dupe-keys')
    })

    it('fails an expect with no matcher, which can never fail', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect(1 === 2) })\n")
      expect(check().out).toContain('jest/valid-expect')
    })

    it('holds the shared test helpers to the same rules', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect(1).toBe(1) })\n")
      mkdirSync(join(root, 'src/test'), { recursive: true })
      writeFileSync(join(root, 'src/test/helper.js'), 'export const both = { a: 1, a: 2 }\n')
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('src/test/helper.js: eslint/no-dupe-keys has 1 hit')
    })

    it('reaches the test files in scripts/ beside the linted folder', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect(1).toBe(1) })\n")
      const inner = join(root, 'frontend')
      const files = readdirSync(root)
      mkdirSync(inner)
      for (const name of files) renameSync(join(root, name), join(inner, name))
      mkdirSync(join(root, 'scripts'))
      writeFileSync(join(root, 'scripts/weak.test.js'), "import { it } from 'vitest'\nit('does a thing', () => {})\n")
      const r = spawnSync(process.execPath, [script, '--root', inner], { encoding: 'utf8' })
      expect(r.status).toBe(1)
      expect(r.stderr).toContain('../scripts/weak.test.js: jest/expect-expect has 1 hit')
    })

    it('leaves app code to the app rules', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect(1).toBe(1) })\n")
      writeFileSync(join(root, 'app.js'), 'export const xs = new Array(3)\n')
      const r = check()
      expect(r.code, r.out).toBe(0)
    })

    it('passes a test that asserts', () => {
      withTest("import { it, expect } from 'vitest'\nit('checks it', () => { expect(1).toBe(1) })\n")
      expect(check().code).toBe(0)
    })
  })
})
