import { spawnSync } from 'node:child_process'
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'

const here = dirname(fileURLToPath(import.meta.url))
const script = join(here, 'check-session-names.mjs')

let root
afterEach(() => { if (root) rmSync(root, { recursive: true, force: true }); root = undefined })

function project(files, baseline = {}) {
  root = mkdtempSync(join(tmpdir(), 'session-names-'))
  for (const [rel, content] of Object.entries(files)) {
    const full = join(root, rel)
    mkdirSync(dirname(full), { recursive: true })
    writeFileSync(full, content)
  }
  writeFileSync(join(root, 'session-names-baseline.json'), JSON.stringify(baseline, null, 2) + '\n')
}

function check(...args) {
  const r = spawnSync(process.execPath, [script, '--root', root, ...args], { encoding: 'utf8' })
  return { code: r.status, out: r.stdout + r.stderr }
}

const baseline = () => JSON.parse(readFileSync(join(root, 'session-names-baseline.json'), 'utf8'))

describe('check-session-names', () => {
  it('fails when a file gains a disallowed session name', () => {
    project({ 'src/lib/a.js': 'export const lastSession = 1\nexport const activeSession = 2\n' }, { 'src/lib/a.js': 1 })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/lib/a.js')
    expect(r.out).toContain('2')
  })

  it('passes when the count equals the baseline', () => {
    project({ 'src/lib/a.js': 'export const lastSession = 1\n' }, { 'src/lib/a.js': 1 })
    expect(check().code).toBe(0)
  })

  it('allows names inside GLOSSARY terms that contain session', () => {
    project({
      'src/lib/a.js': [
        'const sessionProgress = 1',
        'const SessionBodyWeight = 2',
        'const sessionBodyweight = 3',
        'const sessionBoundary = 4',
        'const sessionMuscleDistribution = 5',
        'const x = { session_progress: 1 }',
        'void [sessionProgress, SessionBodyWeight, sessionBodyweight, sessionBoundary, sessionMuscleDistribution, x]',
      ].join('\n'),
    })
    expect(check().out).toBe('')
  })

  it('does not treat sessionProgressionItems as Session progress', () => {
    project({ 'src/lib/a.js': 'export const sessionProgressionItems = []\n' })
    expect(check().code).toBe(1)
  })

  it('counts names in a TypeScript file, types included', () => {
    project({ 'src/lib/a.ts': 'export interface LastSession { a: number }\nexport const b: number = 1\n' })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('src/lib/a.ts: 1 disallowed')
  })

  it('ignores test files, strings and comments', () => {
    project({
      'src/lib/a.js': "// the session\nexport const label = 'session'\n",
      'src/lib/a.test.js': 'const session = 1\nvoid session\n',
    })
    expect(check().code).toBe(0)
  })

  it('fails a stale baseline entry', () => {
    project({ 'src/lib/a.js': 'export const x = 1\n' }, { 'src/lib/a.js': 3 })
    const r = check()
    expect(r.code).toBe(1)
    expect(r.out).toContain('stale')
  })

  describe('--write', () => {
    it('lowers counts and drops clean files', () => {
      project({ 'src/lib/a.js': 'export const lastSession = 1\n', 'src/lib/b.js': 'export const x = 1\n' },
        { 'src/lib/a.js': 4, 'src/lib/b.js': 2 })
      expect(check('--write').code).toBe(0)
      expect(baseline()).toEqual({ 'src/lib/a.js': 1 })
    })

    it('never raises a count', () => {
      project({ 'src/lib/a.js': 'const session = 1\nvoid session\nvoid session\n' }, { 'src/lib/a.js': 1 })
      expect(check('--write').code).toBe(1)
      expect(baseline()).toEqual({ 'src/lib/a.js': 1 })
    })
  })

  it('passes the real tree', () => {
    root = undefined
    const r = spawnSync(process.execPath, [script], { encoding: 'utf8' })
    expect(r.stderr).toBe('')
    expect(r.status).toBe(0)
  })
})
