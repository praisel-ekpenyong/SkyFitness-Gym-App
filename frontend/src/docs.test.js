import { existsSync, mkdirSync, mkdtempSync, readdirSync, writeFileSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import { resolve, join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { existsIn, findBrokenRefs } from './docs-paths.js'

const adrDir = resolve(import.meta.dirname, '..', '..', 'docs', 'adr')

describe('ADRs', () => {
  const files = (existsSync(adrDir) ? readdirSync(adrDir) : []).filter(f => f.endsWith('.md') && f !== 'README.md')

  it('are named NNNN-slug.md', () => {
    expect(files.filter(f => !/^\d{4}-[a-z0-9-]+\.md$/.test(f))).toEqual([])
  })

  it('never share a number', () => {
    const byNumber = {}
    for (const f of files) (byNumber[f.slice(0, 4)] ||= []).push(f)
    expect(Object.values(byNumber).filter(list => list.length > 1)).toEqual([])
  })
})

const root = resolve(import.meta.dirname, '..', '..')

const ALLOW = ['frontend/.tmp/review/', 'frontend/.tmp/verify/', 'frontend/.tmp/verify/runs/', 'frontend/dist', 'frontend/dist/', 'frontend/node_modules', 'frontend/public/media/']

const HISTORICAL = new Set([
  'docs/adr/0004-dual-write-storage.md: lib/storage.js',
  'docs/adr/0027-admit-is-the-single-way-a-profile-comes-in.md: lib/storage.js',
  'docs/adr/0006-active-workout-lifecycle.md: lib/finish-workout.js',
  'docs/adr/0007-row-construction-single-home.md: lib/warmup.js',
  'docs/adr/0007-row-construction-single-home.md: lib/workout-sets.js',
  'docs/adr/0007-row-construction-single-home.md: lib/workout-model.js',
  'docs/adr/0019-read-time-unit-normalization-across-history.md: lib/progression.js::workoutsFor',
  'docs/adr/0019-read-time-unit-normalization-across-history.md: lib/stats-selectors.js::selectExerciseStats',
  'docs/adr/0029-rest-duration-per-exercise.md: lib/workout-model.js',
  'docs/adr/0030-routine-domain-behind-act-routine.md: sheets/catalogue.jsx',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/eslint.config.js',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/eslint-suppressions.json',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/eslint-selector-suppressions.json',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/scripts/eslint-inline-config.test.mjs',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/scripts/check-eslint-selectors.mjs',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/scripts/check-eslint-selectors.test.mjs',
  'docs/adr/0034-oxlint-and-eslint-with-per-tool-ratchets.md: frontend/scripts/env-lint.test.mjs',
])

describe('docs paths', () => {
  it('flag a missing link or path as file:line and ignore fenced code', () => {
    const dir = mkdtempSync(join(tmpdir(), 'docs-'))
    mkdirSync(join(dir, 'frontend/src/lib'), { recursive: true })
    mkdirSync(join(dir, 'frontend/src/sheets'), { recursive: true })
    mkdirSync(join(dir, 'docs'))
    writeFileSync(join(dir, 'frontend/src/lib/real.js'), '')
    writeFileSync(join(dir, 'frontend/src/sheets/volume.jsx'), '')
    writeFileSync(join(dir, 'docs/other.md'), '')
    const doc = join(dir, 'docs/a.md')
    writeFileSync(doc, [
      'Good: [x](other.md#top), `lib/real.js`, `frontend/src/lib/real.js`, `src/lib/real.js`.',
      'Bad link: [y](gone.md)',
      'Bad path: `lib/gone.js`',
      'Line suffix: `sheets/volume.jsx:39`, `lib/real.js:12-14`.',
      'Bad folder: `views/gone.jsx`, `views/volume.jsx:39`',
      'External: [z](https://example.com/docs/x.md)',
      '```',
      'git diff docs/ignored.md  `lib/ignored.js`',
      '```',
    ].join('\n'))
    expect(findBrokenRefs([doc], dir)).toEqual([
      'docs/a.md:2: gone.md',
      'docs/a.md:3: lib/gone.js',
      'docs/a.md:5: views/gone.jsx',
      'docs/a.md:5: views/volume.jsx',
    ])
  })

  it('flag a path that exists on disk but is not tracked, as CI has no copy of it', () => {
    const dir = mkdtempSync(join(tmpdir(), 'docs-'))
    mkdirSync(join(dir, 'docs'))
    mkdirSync(join(dir, 'frontend/.tmp'), { recursive: true })
    writeFileSync(join(dir, 'frontend/.tmp/local.txt'), '')
    writeFileSync(join(dir, 'docs/other.md'), '')
    const doc = join(dir, 'docs/a.md')
    writeFileSync(doc, 'Tracked: [x](other.md), `docs/`. Ignored: `frontend/.tmp/local.txt`')
    const tracked = existsIn(['docs/a.md', 'docs/other.md'], dir)
    expect(findBrokenRefs([doc], dir, [], tracked)).toEqual(['docs/a.md:1: frontend/.tmp/local.txt'])
  })

  it('point at tracked files in the repo markdown docs', () => {
    const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).split('\n').filter(Boolean)
    const files = tracked.filter(f => f.endsWith('.md') && !f.startsWith('.taste-skill/') && f !== 'CHANGELOG.md')
      .map(f => resolve(root, f))
    const broken = findBrokenRefs(files, root, ALLOW, existsIn(tracked, root))
    const withoutLine = b => b.replace(/:\d+: /, ': ')
    const excused = new Set([...HISTORICAL].filter(h => tracked.includes(h.split(': ')[0])))
    expect(broken.filter(b => !excused.has(withoutLine(b)))).toEqual([])
    expect([...excused].filter(h => !broken.some(b => withoutLine(b) === h))).toEqual([])
  })
})
