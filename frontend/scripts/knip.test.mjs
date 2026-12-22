import { spawnSync } from 'node:child_process'
import { cpSync, existsSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const frontend = resolve(import.meta.dirname, '..')
const env = Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_') && name !== 'FORCE_COLOR'))

function filesInGit() {
  const r = spawnSync('git', ['ls-files', '-z', '--cached', '--others', '--exclude-standard'], { cwd: frontend, env, encoding: 'utf8' })
  if (r.status !== 0) throw new Error(`git ls-files failed: ${r.stderr}`)
  return r.stdout.split('\0').filter(path => path && existsSync(join(frontend, path)))
}

/** @type {string} */
let root
beforeEach(() => {
  root = mkdtempSync(join(tmpdir(), 'knip-'))
  for (const path of filesInGit()) cpSync(join(frontend, path), join(root, path))
  symlinkSync(join(frontend, 'node_modules'), join(root, 'node_modules'))
})
afterEach(() => rmSync(root, { recursive: true, force: true }))

const readJson = name => JSON.parse(readFileSync(join(root, name), 'utf8'))
const writeJson = (name, data) => writeFileSync(join(root, name), JSON.stringify(data, null, 2) + '\n')

function lintUnused() {
  const [tool, ...args] = readJson('package.json').scripts['lint:unused'].split(' ')
  const r = spawnSync(process.execPath, [join(frontend, 'node_modules', tool, 'bin', `${tool}.js`), ...args], { cwd: root, env, encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

describe('npm run lint:unused', { timeout: 60000 }, () => {
  it('runs in npm run lint', () => {
    expect(readJson('package.json').scripts.lint.split(' && ')).toContain('npm run lint:unused')
  })

  it('fails on a new unused file and a new unused dependency, and names each rule', () => {
    writeFileSync(join(root, 'src/lib/dead.ts'), 'export const dead = 1\n')
    writeFileSync(join(root, 'scripts/dead.mjs'), 'export const dead = 1\n')
    const manifest = readJson('package.json')
    manifest.dependencies['left-pad'] = '1.3.0'
    manifest.devDependencies['right-pad'] = '1.0.0'
    writeJson('package.json', manifest)
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toContain('Unused files (2)')
    expect(r.out).toContain('src/lib/dead.ts')
    expect(r.out).toContain('scripts/dead.mjs')
    expect(r.out).toMatch(/Unused dependencies \(1\)\nleft-pad/)
    expect(r.out).toMatch(/Unused devDependencies \(1\)\nright-pad/)
  })

  it('fails on a stale baseline entry', () => {
    writeJson('.knip-suppressions.json', { version: 1, suppressions: { 'src/gone.js': { files: { 'src/gone.js': {} } } } })
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toContain('Suppressions file is out of date')
    expect(r.out).not.toContain('Unused')
  })

  it('fails on a config entry that no longer matches anything', () => {
    rmSync(join(root, 'public/sw.js'))
    const r = lintUnused()
    expect(r.code).toBe(1)
    expect(r.out).toMatch(/public\/sw\.js\s+Refine knip\.json/)
    expect(r.out).not.toContain('Unused')
  })
})
