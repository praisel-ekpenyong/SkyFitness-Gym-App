import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const BY_PATH = [
  'tsc-baseline.json', 'lint-baseline.json', 'eslint-suppressions.json', 'eslint-selector-suppressions.json',
  'session-names-baseline.json', 'frontend-state-allowlist.json', 'app-javascript-allowlist.json',
]
const BY_SECTION = 'test-only-exports-baseline.json'

/** @typedef {Record<string, unknown>} Entries */

/**
 * @param {Entries} entries
 * @param {string} from
 * @param {string} to
 * @param {string} where
 */
function moved(entries, from, to, where) {
  if (!Object.hasOwn(entries, from)) return entries
  if (Object.hasOwn(entries, to)) throw new Error(`${where} already records ${to}; moving ${from} there would raise its count.`)
  return Object.fromEntries(Object.entries(entries)
    .map(([path, entry]) => /** @type {[string, unknown]} */ ([path === from ? to : path, entry]))
    .toSorted(([a], [b]) => (a < b ? -1 : 1)))
}

/**
 * @param {string} root
 * @param {string} from
 * @param {string} to
 */
function plan(root, from, to) {
  if (existsSync(join(root, from))) throw new Error(`${from} still exists; rename the file first.`)
  if (!existsSync(join(root, to))) throw new Error(`${to} does not exist.`)
  return [...BY_PATH, BY_SECTION].flatMap(name => {
    const file = join(root, name)
    if (!existsSync(file)) return []
    const data = JSON.parse(readFileSync(file, 'utf8'))
    const next = name === BY_SECTION
      ? Object.fromEntries(Object.entries(data).map(([section, entries]) => [section, moved(entries, from, to, `${name} ${section}`)]))
      : moved(data, from, to, name)
    const text = JSON.stringify(next, null, 2) + '\n'
    return text === JSON.stringify(data, null, 2) + '\n' ? [] : [{ name, file, text }]
  })
}

const args = process.argv.slice(2)
const rootAt = args.indexOf('--root')
const root = rootAt === -1 ? frontend : resolve(args.splice(rootAt, 2)[1])
const [from, to] = args
if (!from || !to || args.length !== 2) {
  process.stderr.write('usage: npm run baseline:move -- <old path> <new path>   paths are relative to frontend/\n')
  process.exit(2)
}
try {
  const writes = plan(root, from, to)
  for (const { file, text } of writes) writeFileSync(file, text)
  process.stdout.write(`${from} -> ${to}: ${writes.map(w => w.name).join(', ') || 'no baseline entries'}\n`)
} catch (err) {
  process.stderr.write(`${err instanceof Error ? err.message : String(err)}\n`)
  process.exit(1)
}
