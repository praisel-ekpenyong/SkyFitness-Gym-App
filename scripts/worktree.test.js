import { execFileSync, spawn, spawnSync } from 'node:child_process'
import { once } from 'node:events'
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const script = resolve(import.meta.dirname, 'worktree.sh')
const env = {
  ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
  GIT_CONFIG_GLOBAL: '/dev/null',
  GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
  GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
}
let base, main, tree

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim()
const worktree = (...args) => spawnSync('sh', [script, ...args], { cwd: main, env, encoding: 'utf8' })

function commitFile(cwd, name) {
  writeFileSync(join(cwd, name), name)
  git(cwd, 'add', name)
  git(cwd, 'commit', '-m', name)
}

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'sky-worktree-'))
  main = join(base, 'main')
  tree = join(main, '.worktrees/fix')
  git(base, 'init', '--bare', '--initial-branch=main', 'origin.git')
  git(base, 'clone', join(base, 'origin.git'), 'main')
  git(main, 'checkout', '-B', 'main')
  mkdirSync(join(main, 'frontend/node_modules'), { recursive: true })
  writeFileSync(join(main, 'frontend/node_modules/kept'), '')
  for (const dir of ['.bin', '.vite', '.vite-temp', '.vitest-cache']) mkdirSync(join(main, 'frontend/node_modules', dir))
  writeFileSync(join(main, '.gitignore'), 'node_modules\n.worktrees/\n')
  git(main, 'add', '.gitignore')
  commitFile(main, 'frontend/app')
  git(main, 'push', '-u', 'origin', 'main')
  const made = worktree('fix')
  if (made.status !== 0) throw new Error(`worktree.sh fix failed:\n${made.stderr}`)
  commitFile(tree, 'fix')
})

afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('worktree.sh <name>', () => {
  it('turns on the repo hooks, so a fresh clone refuses commits in the root checkout', () => {
    expect(git(main, 'config', 'core.hooksPath')).toBe('.githooks')
  })

  it('gives the worktree its own dependencies, so emptying them there leaves the root checkout alone', () => {
    const modules = join(tree, 'frontend/node_modules')
    expect(existsSync(join(modules, 'kept'))).toBe(true)
    for (const name of readdirSync(modules)) rmSync(join(modules, name), { recursive: true })
    expect(existsSync(join(main, 'frontend/node_modules/kept'))).toBe(true)
  })

  it('leaves out the Vite caches, whose files other checkouts add and delete during the copy', () => {
    expect(readdirSync(join(tree, 'frontend/node_modules')).toSorted()).toEqual(['.bin', 'kept'])
  })
})

describe('worktree.sh --done', () => {
  it('updates main and removes a merged worktree and branch, keeping the shared dependencies', () => {
    git(tree, 'push', 'origin', 'HEAD:main')
    const r = worktree('--done', 'fix')
    expect(r.status, r.stderr).toBe(0)
    expect(existsSync(tree)).toBe(false)
    expect(git(main, 'branch', '--list', 'ticket/*')).toBe('')
    expect(existsSync(join(main, 'fix'))).toBe(true)
    expect(existsSync(join(main, 'frontend/node_modules/kept'))).toBe(true)
  })

  it('removes nothing while the branch is unmerged', () => {
    const r = worktree('--done', 'fix')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('not merged')
    expect(existsSync(join(tree, 'fix'))).toBe(true)
    expect(git(main, 'branch', '--list', 'ticket/*')).toContain('ticket/fix')
  })

  it('keeps a merged worktree that still holds uncommitted work', () => {
    git(tree, 'push', 'origin', 'HEAD:main')
    writeFileSync(join(tree, 'unsaved'), '')
    expect(worktree('--done', 'fix').status).not.toBe(0)
    expect(existsSync(join(tree, 'unsaved'))).toBe(true)
    expect(git(main, 'branch', '--list', 'ticket/*')).toContain('ticket/fix')
  })
  it.runIf(existsSync('/proc/self/cwd'))('removes nothing while a program is still in the folder, and names it', async () => {
    git(tree, 'push', 'origin', 'HEAD:main')
    const inside = spawn('sleep', ['60'], { cwd: join(tree, 'frontend'), env, stdio: 'ignore' })
    try {
      await once(inside, 'spawn')
      const r = worktree('--done', 'fix')
      expect(r.status).toBe(1)
      expect(r.stderr).toContain(`${inside.pid} sleep 60`)
      expect(existsSync(join(tree, 'fix'))).toBe(true)
      expect(git(main, 'branch', '--list', 'ticket/*')).toContain('ticket/fix')
    } finally {
      inside.kill()
      await once(inside, 'exit')
    }
    expect(worktree('--done', 'fix').status).toBe(0)
    expect(existsSync(tree)).toBe(false)
  })
})
