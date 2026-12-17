import { existsSync, readFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const DOCS = [
  'CODING_STANDARDS.md', 'docs/DISPLAY_STANDARDS.md', 'docs/EFFECT_STANDARDS.md',
  'docs/INTERFACE_STANDARDS.md', 'docs/STATE_STANDARDS.md', 'docs/TESTING_STANDARDS.md',
]
const PREFIXES = ['frontend/', 'docs/', '.github/', '.githooks/']
const LINK = /\]\(([^)\s]+)\)/g
const TICK = /`([^`]+)`/g

/** @param {string} name */
function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const root = resolve(option('--root') ?? resolve(frontend, '..'))
const problems = []

for (const doc of DOCS) {
  const path = join(root, doc)
  if (!existsSync(path)) continue
  const lines = readFileSync(path, 'utf8').split('\n')
  for (let i = 0; i < lines.length; i++) {
    for (const m of lines[i].matchAll(LINK)) {
      const target = m[1].split('#')[0]
      if (!target || ['http://', 'https://', 'mailto:'].some(prefix => target.startsWith(prefix))) continue
      if (!existsSync(join(dirname(path), target))) {
        problems.push(`${doc}:${i + 1}: link ${target} does not exist`)
      }
    }
    for (const m of lines[i].matchAll(TICK)) {
      const token = m[1].trim().split(/\s+/)[0]
      if (!PREFIXES.some(prefix => token.startsWith(prefix))) continue
      if (token.includes('*') || token.includes('<')) continue
      const target = token.replace(/:\d+$/, '')
      if (!existsSync(join(root, target))) {
        problems.push(`${doc}:${i + 1}: path ${token} does not exist`)
      }
    }
  }
}

for (const p of problems) process.stderr.write(`${p}\n`)
process.exit(problems.length ? 1 : 0)
