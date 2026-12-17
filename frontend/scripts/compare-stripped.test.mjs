import { execFileSync, spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { stripped } from './compare-stripped.mjs'

const JS = `import { round1 } from './units.js'
/** @typedef {import('./types.js').SetRow} SetRow */
/**
 * @param {SetRow} row
 * @returns {number}
 */
export function load(row) {
  return round1(/** @type {number} */ (row.weight) * 2)
}
export const later = () => import('./units.js')
`
const TS = `import { round1 } from './units.ts'
import type { SetRow } from './types.ts'

export interface Load { kg: number }
export function load(row: SetRow): number {
  return round1((row.weight as number) * 2)
}
export const later = () => import('./units.ts')
`

describe('compare-stripped', () => {
  it('sees no difference when only types, comments and import extensions change', () => {
    expect(stripped('a.ts', TS)).toBe(stripped('a.js', JS))
  })

  it.each([
    ['an expression', '* 2', '* 3'],
    ['a fallback', '(row.weight as number)', '(row.weight ?? 0)'],
    ['an import', "from './units.ts'", "from './unit.ts'"],
    ['a string that names a .ts file', 'return round1(', "void './units.ts'; return round1("],
  ])('sees a change to %s', (_, from, to) => {
    expect(TS).toContain(from)
    expect(stripped('a.ts', TS.replace(from, to))).not.toBe(stripped('a.js', JS))
  })

  it('keeps an import that names only types but is not marked as one', () => {
    expect(stripped('a.ts', TS.replace('import type { SetRow }', 'import { type SetRow }'))).not.toBe(stripped('a.js', JS))
  })
})

const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_')))

describe('the compare:stripped command', () => {
  /** @type {string} */
  let root
  afterEach(() => rmSync(root, { recursive: true, force: true }))

  const git = (...args) => execFileSync('git', ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'core.hooksPath=/dev/null', ...args], { cwd: root, env })

  function compare(after) {
    root = mkdtempSync(join(tmpdir(), 'compare-command-'))
    mkdirSync(join(root, 'src'))
    git('init', '-q')
    writeFileSync(join(root, 'src/a.js'), JS)
    git('add', '-A')
    git('commit', '-qm', 'before')
    rmSync(join(root, 'src/a.js'))
    for (const [name, code] of Object.entries(after)) writeFileSync(join(root, 'src', name), code)
    git('add', '-A')
    const r = spawnSync(process.execPath, [join(import.meta.dirname, 'compare-stripped.mjs'), 'HEAD'], { cwd: root, env, encoding: 'utf8' })
    return { code: r.status, out: r.stdout + r.stderr }
  }

  it('passes a file converted with types only', () => {
    const r = compare({ 'a.ts': TS })
    expect(r.out).toContain('1 files compared with HEAD: 0 differ')
    expect(r.code).toBe(0)
  })

  it('fails and shows the line when the code changed, however much of the file did', () => {
    const r = compare({ 'a.ts': 'export const rewritten: number = 1\n' })
    expect(r.code).toBe(1)
    expect(r.out).toContain('+export const rewritten = 1')
  })

  it('fails a removed file that has no converted counterpart', () => {
    const r = compare({ 'b.ts': TS })
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/a.js: added or removed with no counterpart')
  })
})
