import { execFileSync, spawnSync } from 'node:child_process'
import { chmodSync, cpSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'

const hook = resolve(import.meta.dirname, '../.githooks/pre-commit')
let base, main, tree, env

const git = (cwd, ...args) => execFileSync('git', args, { cwd, env, encoding: 'utf8', stdio: 'pipe' }).trim()
const commit = (cwd, failing = '') => spawnSync('git', ['commit', '-m', 'change'], { cwd, env: { ...env, FAILING: failing }, encoding: 'utf8' })
const lastLine = text => text.trim().split('\n').at(-1)

beforeEach(() => {
  base = mkdtempSync(join(tmpdir(), 'sky-pre-commit-'))
  main = join(base, 'main')
  tree = join(base, 'tree')
  const bin = join(base, 'bin')
  mkdirSync(bin)
  for (const tool of ['node', 'npm', 'npx']) {
    writeFileSync(join(bin, tool), '#!/bin/sh\nfor word in $FAILING; do case "$*" in *"$word"*) echo "broken $word"; exit 1 ;; esac; done\n')
    chmodSync(join(bin, tool), 0o755)
  }
  env = {
    ...Object.fromEntries(Object.entries(process.env).filter(([name]) => !name.startsWith('GIT_'))),
    PATH: `${bin}:${process.env.PATH}`,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_AUTHOR_NAME: 'Test', GIT_AUTHOR_EMAIL: 'test@example.com',
    GIT_COMMITTER_NAME: 'Test', GIT_COMMITTER_EMAIL: 'test@example.com',
  }
  git(base, 'init', '--initial-branch=main', 'main')
  mkdirSync(join(main, 'frontend/src/test'), { recursive: true })
  mkdirSync(join(main, 'frontend/scripts'))
  mkdirSync(join(main, 'scripts'))
  for (const dir of ['frontend/src/test', 'frontend/scripts', 'scripts']) writeFileSync(join(main, dir, 'keep'), '')
  cpSync(hook, join(main, '.githooks/pre-commit'))
  git(main, 'add', '.')
  git(main, 'commit', '-m', 'start')
  git(main, 'config', 'core.hooksPath', '.githooks')
  git(main, 'worktree', 'add', '-b', 'fix', tree)
  for (const cwd of [main, tree]) {
    writeFileSync(join(cwd, 'frontend/src/app'), 'changed')
    git(cwd, 'add', '.')
  }
})

afterEach(() => rmSync(base, { recursive: true, force: true }))

describe('pre-commit hook', () => {
  it('commits quietly when every check passes', () => {
    const r = commit(tree)
    expect(r.status, r.stderr).toBe(0)
    expect(r.stderr).not.toContain('COMMIT REFUSED')
    expect(git(tree, 'log', '-1', '--format=%s')).toBe('change')
  })

  it('reports every failed check at once and ends by saying the commit was refused', () => {
    const r = commit(tree, 'check-lint-baseline typecheck')
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('broken check-lint-baseline')
    expect(r.stderr).toContain('broken typecheck')
    expect(lastLine(r.stderr)).toBe('COMMIT REFUSED: failed lint types. Nothing was committed.')
    expect(git(tree, 'log', '-1', '--format=%s')).toBe('start')
  })

  it('ends the same way when a test fails', () => {
    const r = commit(tree, 'vitest')
    expect(r.status).toBe(1)
    expect(lastLine(r.stderr)).toBe('COMMIT REFUSED: failed tests. Nothing was committed.')
  })

  it('refuses the shared root checkout', () => {
    const r = commit(main)
    expect(r.status).toBe(1)
    expect(r.stderr).toContain('scripts/worktree.sh')
    expect(lastLine(r.stderr)).toBe('COMMIT REFUSED: shared root checkout. Nothing was committed.')
  })
})
