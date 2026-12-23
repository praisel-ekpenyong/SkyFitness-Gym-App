import { spawnSync } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join, matchesGlob } from 'node:path'
import { ESLint } from 'eslint'
import { afterEach, describe, expect, it } from 'vitest'

const frontend = join(import.meta.dirname, '..')
const bin = (pkg, name) => join(dirname(createRequire(import.meta.url).resolve(`${pkg}/package.json`)), 'bin', name)

/** @type {string | undefined} */
let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

function project(files) {
  root = mkdtempSync(join(tmpdir(), 'typescript-files-'))
  for (const name of ['.oxlintrc.json', '.oxlintrc.tests.json']) cpSync(join(frontend, name), join(root, name))
  const { compilerOptions } = JSON.parse(readFileSync(join(frontend, 'tsconfig.json'), 'utf8'))
  writeFileSync(join(root, 'tsconfig.json'), JSON.stringify({ compilerOptions: { ...compilerOptions, types: [] }, include: ['src'] }))
  for (const [rel, code] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true })
    writeFileSync(join(root, rel), code)
  }
}

function run(file, ...args) {
  const r = spawnSync(process.execPath, [file, ...args], { cwd: root, encoding: 'utf8' })
  return r.stdout + r.stderr
}

describe('TypeScript files meet the same checks as JavaScript', { timeout: 60000 }, () => {
  it('ESLint: comments, shared selectors, React rules and UI test queries', async () => {
    const eslint = new ESLint({ cwd: frontend })
    const rules = async (code, path) => (await eslint.lintText(code, { filePath: join(frontend, path) }))[0].messages.map(m => m.ruleId ?? m.message)
    expect(await rules('// prose\nexport const a: number = 1\n', 'src/lib/sample.ts')).toEqual(['sky/no-comments'])
    expect(await rules('export const k = (x: number) => x * 2.2046\n', 'src/platform/sample.ts')).toEqual(['no-restricted-syntax'])
    expect(await rules("import { useState } from 'react'\nexport function C({ a }: { a: number }) {\n  const [s, set] = useState<number>(0)\n  set(a)\n  return <p>{s}</p>\n}\n", 'src/views/Sample.tsx')).toEqual(['react-hooks/set-state-in-render'])
    expect(await rules("export const q = (c: Element) => c.querySelector('.row')\n", 'src/views/Sample.test.tsx')).toEqual(['no-restricted-syntax'])
  })

  it('oxlint: the lib/ clock, the platform/ owners and unsafe casts', () => {
    project({
      'src/lib/a.ts': 'export const now = () => Date.now()\nexport const b = (x: unknown) => x as { a: number }\n',
      'src/platform/a.ts': "export const c = () => localStorage.getItem('k')\nexport const d = (x: unknown) => x as { a: number }\n",
      'src/store/a.ts': 'export const e = (x: unknown) => x as { a: number }\n',
      'src/components/a.tsx': 'export const f = (x: unknown) => x as { a: number }\n',
      'src/sheets/a.tsx': 'export const g = (x: unknown) => x as { a: number }\n',
      'src/views/a.tsx': 'export const h = (x: unknown) => x as { a: number }\n',
      'src/App.tsx': 'export const i = (x: unknown) => x as { a: number }\n',
      'src/main.tsx': 'export const j = (x: unknown) => x as { a: number }\n',
      'src/lib/a.test.ts': "import { it } from 'vitest'\nit('asserts nothing', () => {})\n",
    })
    const hits = run(join(import.meta.dirname, 'check-lint-baseline.mjs'), '--root', String(root)).split('\n').filter(l => /^src/.test(l)).map(l => l.split(' has ')[0])
    expect(hits.toSorted()).toEqual([
      'src/App.tsx: typescript/no-unsafe-type-assertion',
      'src/components/a.tsx: typescript/no-unsafe-type-assertion',
      'src/lib/a.test.ts: jest/expect-expect',
      'src/lib/a.ts: eslint/no-restricted-properties',
      'src/lib/a.ts: typescript/no-unsafe-type-assertion',
      'src/main.tsx: typescript/no-unsafe-type-assertion',
      'src/platform/a.ts: eslint/no-restricted-globals',
      'src/platform/a.ts: typescript/no-unsafe-type-assertion',
      'src/sheets/a.tsx: typescript/no-unsafe-type-assertion',
      'src/store/a.ts: typescript/no-unsafe-type-assertion',
      'src/views/a.tsx: typescript/no-unsafe-type-assertion',
    ])
  })

  it.each(['lib/a.ts', 'platform/a.ts', 'store/a.ts', 'components/a.ts', 'sheets/a.ts', 'views/a.ts', 'App.tsx', 'main.tsx'])('oxlint: a new any that %s lets through fails the ratchet', file => {
    project({
      [`src/${file}`]: [
        "const raw = () => JSON.parse('{}')",
        'const take = (n: number) => n',
        'export const passed = () => take(raw())',
        'export const stored = () => { const v: number = raw(); return v }',
        'export const called = () => { raw()() }',
        'export const read = () => { void raw().a }',
        'export const returned = (): number => raw()',
        '',
      ].join('\n'),
    })
    const hits = run(join(import.meta.dirname, 'check-lint-baseline.mjs'), '--root', String(root)).split('\n').filter(l => /^src/.test(l)).map(l => l.split(' has ')[0])
    expect(hits.toSorted()).toEqual([
      `src/${file}: typescript/no-unsafe-argument`,
      `src/${file}: typescript/no-unsafe-assignment`,
      `src/${file}: typescript/no-unsafe-call`,
      `src/${file}: typescript/no-unsafe-member-access`,
      `src/${file}: typescript/no-unsafe-return`,
    ])
  })

  it('tsc: no syntax Node cannot strip, no unmarked type import, and .ts import paths', () => {
    project({
      'src/types.ts': 'export interface A { a: number }\nexport const one = 1\n',
      'src/good.ts': "import type { A } from './types.ts'\nimport { one } from './types.ts'\nexport const a: A = { a: one }\n",
      'src/enum.ts': 'export enum E { A }\n',
      'src/unmarked.ts': "import { A } from './types.ts'\nexport const a: A = { a: 1 }\n",
    })
    const errors = run(bin('typescript-7', 'tsc'), '-p', '.', '--pretty', 'false').split('\n').filter(Boolean).map(l => l.replace(/\(.*error (TS\d+).*/, ' $1'))
    expect(errors.toSorted()).toEqual(['src/enum.ts TS1294', 'src/unmarked.ts TS1484'])
  })

  it('tsc: an icon name, button variant or button size that does not exist, even one worked out in code', () => {
    const fixture = join(import.meta.dirname, 'fixtures', 'strict-names')
    const r = spawnSync(process.execPath, [bin('typescript-7', 'tsc'), '-p', '.', '--pretty', 'false'], { cwd: fixture, encoding: 'utf8' })
    const flagged = [...r.stdout.matchAll(/^((?:right|wrong)\.tsx)\((\d+),/gm)].map(([, file, line]) => `${file}:${line}`)
    const wrong = readFileSync(join(fixture, 'wrong.tsx'), 'utf8').split('\n').flatMap((line, i) => line.startsWith('export') ? [`wrong.tsx:${i + 1}`] : [])
    expect(wrong.length).toBeGreaterThan(0)
    expect(flagged).toEqual(wrong)
  })

  it.each(['lib', 'platform', 'components', 'sheets', 'views'])('Stryker: the %s layer mutates TypeScript and leaves its tests out', async layer => {
    const { default: { mutate } } = await import(`../stryker/${layer}.config.mjs`)
    const mutated = path => mutate.some(p => !p.startsWith('!') && matchesGlob(path, p)) && !mutate.some(p => p.startsWith('!') && matchesGlob(path, p.slice(1)))
    expect(mutated(`src/${layer}/a.ts`)).toBe(true)
    expect(mutated(`src/${layer}/a.test.ts`)).toBe(false)
  })
})
