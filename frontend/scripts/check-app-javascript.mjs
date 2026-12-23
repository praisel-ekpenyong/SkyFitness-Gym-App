import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join, relative, resolve, sep } from 'node:path'

const JAVASCRIPT = /\.[cm]?jsx?$/
const TEST = /\.(?:test|spec)\.[^/]+$|^src\/test\//
const ALLOWLIST = 'app-javascript-allowlist.json'

const rootAt = process.argv.indexOf('--root')
const root = resolve(rootAt === -1 ? join(import.meta.dirname, '..') : process.argv[rootAt + 1])
const allowlistFile = join(root, ALLOWLIST)
const allowlist = existsSync(allowlistFile) ? JSON.parse(readFileSync(allowlistFile, 'utf8')) : {}
const allowed = Object.keys(allowlist)
const found = readdirSync(join(root, 'src'), { recursive: true, withFileTypes: true })
  .filter(entry => !entry.isDirectory())
  .map(entry => relative(root, join(entry.parentPath, entry.name)).split(sep).join('/'))
  .filter(path => JAVASCRIPT.test(path) && !TEST.test(path))
  .toSorted()

const problems = [
  ...found.filter(path => !allowed.includes(path))
    .map(path => `${path}: app code is TypeScript. Write a .tsx file if it has JSX, otherwise a .ts file (ADR 0035).`),
  ...allowed.filter(path => found.includes(path) && !(typeof allowlist[path]?.reason === 'string' && allowlist[path].reason.trim()))
    .map(path => `${path}: the allowlist entry has no reason. Say why the file stays JavaScript in ${ALLOWLIST}.`),
  ...allowed.filter(path => !found.includes(path))
    .map(path => existsSync(join(root, path))
      ? `${path}: this file needs no allowlist entry. Drop it from ${ALLOWLIST}.`
      : `${path}: the allowlist is stale, there is no such file. Drop the entry from ${ALLOWLIST}.`),
]
for (const p of problems) process.stderr.write(`${p}\n`)
process.exit(problems.length ? 1 : 0)
