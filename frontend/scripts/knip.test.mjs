import { spawnSync } from 'node:child_process'
import { cpSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const frontend = resolve(import.meta.dirname, '..')
const NOT_COPIED = new Set(['node_modules', 'dist', 'coverage', '.tmp', '.stryker', 'public/media'].map(path => join(frontend, path)))

/** @type {string} */
let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'knip-'))
  cpSync(frontend, root, { recursive: true, filter: from => !NOT_COPIED.has(from) && !from.includes('.stryker-tmp') })
  symlinkSync(join(frontend, 'node_modules'), join(root, 'node_modules'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const readJson = name => JSON.parse(readFileSync(join(root, name), 'utf8'))
const writeJson = (name, data) => writeFileSync(join(root, name), JSON.stringify(data, null, 2) + '\n')

function lintUnused() {
  const [tool, ...args] = readJson('package.json').scripts['lint:unused'].split(' ')
  const r = spawnSync(process.execPath, [join(frontend, 'node_modules', tool, 'bin', `${tool}.js`), ...args], { cwd: root, encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

describe('npm run lint:unused', () => {
  it('runs in npm run lint', () => {
    expect(readJson('package.json').scripts.lint).toContain('npm run lint:unused')
  })

  it('fails on a new unused file and a new unused dependency, and names each rule', () => {
    expect(lintUnused()).toMatchObject({ code: 0 })
    writeFileSync(join(root, 'src/lib/dead.ts'), 'export const dead = 1\n')
    writeFileSync(join(root, 'scripts/dead.mjs'), 'export const dead = 1\n')
    const manifest = readJson('package.json')
    manifest.dependencies['left-pad'] = '1.3.0'
    manifest.devDependencies['right-pad'] = '1.0.0'
    writeJson('package.json', manifest)
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/Unused files \(2\)\nscripts\/dead\.mjs\s+src\/lib\/dead\.ts/)
    expect(r.out).toMatch(/Unused dependencies \(1\)\nleft-pad/)
    expect(r.out).toMatch(/Unused devDependencies \(1\)\nright-pad/)
  })

  it('fails on a stale baseline entry', () => {
    writeJson('.knip-suppressions.json', { version: 1, suppressions: { 'src/gone.js': { files: { 'src/gone.js': {} } } } })
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toContain('Suppressions file is out of date')
  })

  it('fails on a config entry that no longer matches anything', () => {
    rmSync(join(root, 'public/sw.js'))
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/public\/sw\.js\s+Refine knip\.json/)
  })
})
