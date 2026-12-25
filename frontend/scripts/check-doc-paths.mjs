import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = [
  'CODING_STANDARDS.md', 'docs/DISPLAY_STANDARDS.md', 'docs/EFFECT_STANDARDS.md',
  'docs/INTERFACE_STANDARDS.md', 'docs/STATE_STANDARDS.md', 'docs/TESTING_STANDARDS.md',
  'docs/DRAFT_GUARD.md', 'GLOSSARY.md', 'AGENTS.md',
]
const PREFIXES = ['frontend/', 'docs/', '.github/', '.githooks/']
const SOURCE_PATH = /^(lib|views|sheets|components|store|platform)\/[\w./-]+\.(js|jsx|ts|tsx|mjs|css)(:\d+)?$/
const SOURCE_NAME = /^[\w-][\w.-]*\.(js|jsx|ts|tsx|mjs)(:\d+)?$/
const SKIPPED = new Set(['node_modules', 'dist', '.git', '.worktrees', '.claude', 'android', 'ios'])
const GENERATED = new Set(['frontend/public/media/'])
const LINK = /\]\(([^)\s]+)\)/g
const TICK = /`([^`]+)`/g
const LINE_NUMBER = /\.(?:[cm]?[jt]sx?|css|html|json|sh)`?(?::\d+|#L\d+)|\blines? \d+/
const COMMIT = /(?<![#\w])(?=[0-9a-f]*\d)(?=\d*[a-f])[0-9a-f]{7,40}(?!\w)/

/** @param {string} name */
function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const root = resolve(option('--root') ?? resolve(frontend, '..'))
const problems = []

/** @param {string} dir @returns {string[]} */
const namesUnder = dir => readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
  if (!entry.isDirectory()) return [entry.name]
  return SKIPPED.has(entry.name) ? [] : namesUnder(join(dir, entry.name))
})
const names = new Set(namesUnder(root))

for (const doc of DOCS) {
  const path = join(root, doc)
  if (!existsSync(path)) continue
  const lines = readFileSync(path, 'utf8').split('\n')
  for (let i = 0; i < lines.length; i++) {
    const line = LINE_NUMBER.exec(lines[i])
    if (line) problems.push(`${doc}:${i + 1}: ${line[0]} is a line number, and the code under it moves; name the function instead`)
    const commit = COMMIT.exec(lines[i])
    if (commit) problems.push(`${doc}:${i + 1}: ${commit[0]} is a commit, and a clone may not hold it; say what the commit fixed instead`)
    for (const m of lines[i].matchAll(LINK)) {
      const target = m[1].split('#')[0]
      if (!target || ['http://', 'https://', 'mailto:'].some(prefix => target.startsWith(prefix))) continue
      if (!existsSync(join(dirname(path), target))) {
        problems.push(`${doc}:${i + 1}: link ${target} does not exist`)
      }
    }
    for (const m of lines[i].matchAll(TICK)) {
      const token = m[1].trim().split(/\s+/)[0]
      if (SOURCE_NAME.test(token)) {
        if (!names.has(token.replace(/:\d+$/, ''))) problems.push(`${doc}:${i + 1}: file ${token} does not exist; name the file as it is now`)
        continue
      }
      const short = SOURCE_PATH.test(token)
      if (!short && !PREFIXES.some(prefix => token.startsWith(prefix))) continue
      if (token.includes('*') || token.includes('<') || GENERATED.has(token)) continue
      const target = token.replace(/:\d+$/, '')
      if (!existsSync(join(root, short ? 'frontend/src' : '', target))) {
        problems.push(`${doc}:${i + 1}: path ${token} does not exist`)
      }
    }
  }
}

for (const p of problems) process.stderr.write(`${p}\n`)
process.exit(problems.length ? 1 : 0)
