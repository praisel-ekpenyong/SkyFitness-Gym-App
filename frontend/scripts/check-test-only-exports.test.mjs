import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-test-only-exports.mjs')

let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

function project(files, baseline = {}) {
  root = mkdtempSync(join(tmpdir(), 'test-only-exports-'))
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  const sections = 'testOnly' in baseline || 'unimported' in baseline ? baseline : { testOnly: baseline }
  const full = { testOnly: {}, unimported: {}, ...sections }
  writeFileSync(join(root, 'test-only-exports-baseline.json'), JSON.stringify(full, null, 2) + '\n')
  return root
}

function check(...args) {
  const target = root ? ['--root', root] : []
  const r = spawnSync(process.execPath, [script, ...target, ...args], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

const baseline = () => JSON.parse(readFileSync(join(root, 'test-only-exports-baseline.json'), 'utf8'))

describe('check-test-only-exports', () => {
  it('fails when a lib/ export is imported only from a test file', () => {
    project({
      'src/lib/math.js': 'export function add(a, b) { return a + b }\nexport function helper(x) { return x * 2 }\n',
      'src/views/App.jsx': "import { add } from '../lib/math.js'\nexport default () => add(1, 2)\n",
      'src/lib/math.test.js': "import { add, helper } from './math.js'\nadd(1, helper(2))\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/lib/math.js')
    expect(r.out).toContain('helper')
    expect(r.out).not.toContain('add')
  })

  it('flags test-only and unimported exports in src/platform/', () => {
    project({
      'src/platform/mobile.js': 'export const save = 1\nexport const helper = 2\nexport const orphan = 3\n',
      'src/views/App.jsx': "import { save } from '../platform/mobile.js'\nvoid save\n",
      'src/platform/mobile.test.js': "import { save, helper } from './mobile.js'\nvoid [save, helper]\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain("src/platform/mobile.js: export 'helper' is only imported by tests.")
    expect(r.out).toContain("src/platform/mobile.js: export 'orphan' is imported by no file.")
    expect(r.out).not.toContain("'save'")
  })

  it('flags a TypeScript export only a test imports, and leaves exported types alone', () => {
    project({
      'src/lib/math.ts': 'export const add = (a: number) => a\nexport const helper = 1\nexport interface Shape { a: number }\nexport type Id = string\ntype Own = number\nexport type { Own }\n',
      'src/views/App.tsx': "import { add } from '../lib/math.ts'\nexport default () => <p>{add(1)}</p>\n",
      'src/lib/math.test.ts': "import { helper } from './math.ts'\nvoid helper\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toBe("src/lib/math.ts: export 'helper' is only imported by tests. Test through the module's public seam or drop the export.\n")
  })

  it('does not add new platform exports to either baseline section', () => {
    project({
      'src/platform/mobile.js': 'export const helper = 1\nexport const orphan = 2\n',
      'src/platform/mobile.test.js': "import { helper } from './mobile.js'\nvoid helper\n",
    }, { testOnly: {}, unimported: {} })
    const r = check('--write')
    expect(r.code).toBe(1)
    expect(baseline()).toEqual({ testOnly: {}, unimported: {} })
  })

  it('passes when the baseline records the test-only exports', () => {
    project({
      'src/lib/math.js': 'export function add(a, b) { return a + b }\nexport function helper(x) { return x * 2 }\n',
      'src/views/App.jsx': "import { add } from '../lib/math.js'\nexport default () => add(1, 2)\n",
      'src/lib/math.test.js': "import { add, helper } from './math.js'\nadd(1, helper(2))\n",
    }, { 'src/lib/math.js': ['helper'] })
    const r = check()
    expect(r.code).toBe(0)
    expect(r.out).toBe('')
  })

  it('fails a new test-only export even when another in the same file is baselined', () => {
    project({
      'src/lib/math.js': 'export const a = 1\nexport const b = 2\n',
      'src/lib/math.test.js': "import { a, b } from './math.js'\nvoid [a, b]\n",
    }, { 'src/lib/math.js': ['a'] })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/lib/math.js')
    expect(r.out).toContain("'b'")
    expect(r.out).not.toContain("'a'")
  })

  it('fails a stale baseline entry when an export gains a non-test caller or disappears', () => {
    project({
      'src/lib/math.js': 'export const a = 1\n',
      'src/views/App.jsx': "import { a } from '../lib/math.js'\nvoid a\n",
      'src/lib/math.test.js': "import { a } from './math.js'\nvoid a\n",
    }, { 'src/lib/math.js': ['a'], 'src/lib/gone.js': ['old'] })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('stale')
    expect(r.out).toContain('src/lib/math.js')
    expect(r.out).toContain('src/lib/gone.js')
  })

  describe('--write', () => {
    it('lowers stale entries and drops files with no remaining test-only exports', () => {
      project({
        'src/lib/math.js': 'export const a = 1\nexport const b = 2\n',
        'src/views/App.jsx': "import { a } from '../lib/math.js'\nvoid a\n",
        'src/lib/math.test.js': "import { a, b } from './math.js'\nvoid [a, b]\n",
      }, { 'src/lib/math.js': ['a', 'b'], 'src/lib/gone.js': ['old'] })
      const r = check('--write')
      expect(r.code).toBe(0)
      expect(baseline().testOnly).toEqual({ 'src/lib/math.js': ['b'] })
      expect(check().code).toBe(0)
    })

    it('never adds new test-only exports to the baseline', () => {
      project({
        'src/lib/math.js': 'export const a = 1\nexport const b = 2\n',
        'src/lib/math.test.js': "import { a, b } from './math.js'\nvoid [a, b]\n",
      }, { 'src/lib/math.js': ['a'] })
      const r = check('--write')
      expect(r.code).toBe(1)
      expect(baseline().testOnly).toEqual({ 'src/lib/math.js': ['a'] })
    })
  })

  it('recognizes dynamic import(), namespace import, vite.config.js, and scripts/ as non-test callers', () => {
    project({
      'src/lib/paths.js': 'export default { a: 1 }\n',
      'src/lib/writes.js': 'export function save() {}\nexport function remove() {}\n',
      'src/lib/cdn.js': 'export const CDN = "https://example.com"\n',
      'src/lib/probe.js': 'export function scan() {}\n',
      'src/components/Map.jsx': "const load = () => import('../lib/paths.js').then(m => m.default)\nexport default load\n",
      'src/sheets/Form.jsx': "import * as writes from '../lib/writes.js'\nexport const run = () => { writes.save(); writes.remove() }\n",
      'vite.config.js': "import { CDN } from './src/lib/cdn.js'\nexport default { cdn: CDN }\n",
      'scripts/probe.mjs': "import { scan } from '../src/lib/probe.js'\nscan()\n",
      'src/lib/all.test.js': [
        "import paths from './paths.js'",
        "import { save, remove } from './writes.js'",
        "import { CDN } from './cdn.js'",
        "import { scan } from './probe.js'",
        'void [paths, save, remove, CDN, scan]',
      ].join('\n'),
    })
    const r = check()
    expect(r.out).toBe('')
    expect(r.code).toBe(0)
  })

  it('flags re-exported and destructured test-only exports and treats src/test/ as test-only', () => {
    project({
      'src/lib/inner.js': 'export const secret = 1\nexport const shared = 2\n',
      'src/lib/outer.js': "export { secret as leaked, shared } from './inner.js'\nexport const { destructured } = { destructured: 3 }\n",
      'src/views/App.jsx': "import { shared } from '../lib/outer.js'\nvoid shared\n",
      'src/test/helpers.js': "import { leaked, destructured } from '../lib/outer.js'\nvoid [leaked, destructured]\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/lib/outer.js')
    expect(r.out).toContain("'leaked'")
    expect(r.out).toContain("'destructured'")
    expect(r.out).not.toContain("'shared'")
  })

  it('tracks destructured names from await import() without treating all exports as test-only', () => {
    project({
      'src/lib/mod.js': 'export const prod = 1\nexport const testOnly = 2\nexport const unreferenced = 3\n',
      'src/views/App.jsx': "import { prod } from '../lib/mod.js'\nvoid prod\n",
      'src/lib/mod.test.js': "async function run() { const { testOnly } = await import('./mod.js'); void testOnly }\nvoid run\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain("'testOnly'")
    expect(r.out).toContain("'unreferenced'")
    expect(r.out).not.toContain("'prod'")
  })

  it('flags test-only exports even when a non-test caller uses import * as', () => {
    project({
      'src/lib/writes.js': 'export function save() {}\nexport function testOnly() {}\n',
      'src/sheets/Form.jsx': "import * as writes from '../lib/writes.js'\nexport const run = () => writes.save()\n",
      'src/lib/writes.test.js': "import { save, testOnly } from './writes.js'\nsave(); testOnly()\n",
    })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain("'testOnly'")
    expect(r.out).not.toContain("'save'")
  })

  describe('unimported exports', () => {
    const files = {
      'src/lib/math.js': 'export const used = 1\nexport const orphan = 2\n',
      'src/views/App.jsx': "import { used } from '../lib/math.js'\nvoid used\n",
    }

    it('fails an export no file imports', () => {
      project(files)
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain("'orphan'")
      expect(r.out).toContain('imported by no file')
      expect(r.out).not.toContain("'used'")
    })

    it('fails an export that loses its last importer', () => {
      project({
        ...files,
        'src/views/App.jsx': "import { used, orphan } from '../lib/math.js'\nvoid [used, orphan]\n",
      })
      expect(check().code).toBe(0)
      writeFileSync(join(root, 'src/views/App.jsx'), "import { used } from '../lib/math.js'\nvoid used\n")
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain("'orphan'")
    })

    it('passes a baselined unimported export and flags it as stale once imported', () => {
      project(files, { unimported: { 'src/lib/math.js': ['orphan'] } })
      expect(check().code).toBe(0)
      writeFileSync(join(root, 'src/views/App.jsx'), "import { used, orphan } from '../lib/math.js'\nvoid [used, orphan]\n")
      const r = check()
      expect(r.code).toBe(1)
      expect(r.out).toContain('stale')
    })

    it('--write seeds a missing unimported section once, then only lowers it', () => {
      project(files)
      writeFileSync(join(root, 'test-only-exports-baseline.json'), JSON.stringify({ testOnly: {} }))
      expect(check('--write').code).toBe(0)
      expect(baseline().unimported).toEqual({ 'src/lib/math.js': ['orphan'] })
      writeFileSync(join(root, 'src/lib/math.js'), 'export const used = 1\nexport const orphan = 2\nexport const fresh = 3\n')
      expect(check('--write').code).toBe(1)
      expect(baseline().unimported).toEqual({ 'src/lib/math.js': ['orphan'] })
    })
  })

  it('passes the real tree', () => {
    const r = check()
    expect(r.out).toBe('')
    expect(r.code).toBe(0)
  })
})
