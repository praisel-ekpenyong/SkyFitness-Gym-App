import { execFileSync } from 'node:child_process'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..', '..')
const BUDGET = { 'AGENTS.md': 1200, 'DESIGN.md': 2500 }
const DOCS = new Set([
  'AGENTS.md', 'DESIGN.md', 'GLOSSARY.md', 'README.md', 'CHANGELOG.md', 'NOTICE.md', 'SECURITY.md',
  'CODING_STANDARDS.md', 'docs/TESTING_STANDARDS.md', 'docs/STATE_STANDARDS.md', 'docs/EFFECT_STANDARDS.md',
  'docs/INTERFACE_STANDARDS.md', 'docs/DISPLAY_STANDARDS.md', 'docs/DRAFT_GUARD.md', 'docs/architecture.md',
  'docs/agents/issue-tracker.md', 'docs/MOBILE.md', 'docs/SELF_HOSTING.md', 'docs/user-guide.md', '.github/PULL_REQUEST_TEMPLATE.md',
])
const AGENT_TEXT = /\.(md|mdc|mdx)$|(^|\/)(\.cursorrules|\.windsurfrules|llms\.txt)$|^\.(claude|cursor|agents|codex)\/(skills|rules|commands|agents)\//
const unlisted = files => files.filter(f => AGENT_TEXT.test(f) && !DOCS.has(f) && !/^docs\/adr\/[^/]+\.md$/.test(f))

describe('agent-facing text stays small', () => {
  it('adds no doc, rule or skill: write the rule as a lint, type or test', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n')
    expect(unlisted(tracked)).toEqual([])
  })

  it.each(Object.entries(BUDGET))('%s fits %i bytes', (file, max) => {
    expect(readFileSync(resolve(root, file)).length).toBeLessThanOrEqual(max)
  })

  it('flags a new standards doc, wiki page, skill and cursor rule', () => {
    const added = ['docs/NEW_STANDARDS.md', 'wiki/index.md', '.claude/skills/x/SKILL.md', '.cursor/rules/a.mdc']
    expect(unlisted([...added, 'README.md', 'frontend/src/App.jsx'])).toEqual(added)
  })
})
