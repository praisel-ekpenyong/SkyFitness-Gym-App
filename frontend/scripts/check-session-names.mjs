// Ratchet: GLOSSARY rule "session" is allowed in code only inside GLOSSARY terms
// that contain it (Session progress, Session body weight, Session boundary,
// Session muscle distribution). Elsewhere code says Workout or Active workout.
// Counts identifier occurrences in non-test src files; counts may only fall.
import { parseSync } from '@babel/core'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_EXT = /\.(?:[cm]?js|jsx)$/
const TEST_FILE = /\.(?:test|spec)\.(?:[cm]?js|jsx)$/
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'fixtures', 'test'])
const AST_META_KEYS = new Set(['loc', 'start', 'end', 'extra'])
const IDENTIFIER_TYPES = new Set(['Identifier', 'JSXIdentifier', 'PrivateName'])
// Words that may follow "session" inside a GLOSSARY term.
const ALLOWED_AFTER = [
  ['progress'],
  ['body', 'weight'],
  ['bodyweight'],
  ['boundary'],
  ['muscle', 'distribution'],
]

function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const toPosix = p => p.split(sep).join('/')

function walkFiles(dir) {
  if (!existsSync(dir)) return []
  return readdirSync(dir, { withFileTypes: true }).flatMap(entry => {
    if (SKIP_DIRS.has(entry.name)) return []
    const full = join(dir, entry.name)
    if (entry.isDirectory()) return walkFiles(full)
    return SOURCE_EXT.test(entry.name) && !TEST_FILE.test(entry.name) ? [full] : []
  })
}

function words(name) {
  return name
    .replaceAll(/([a-z0-9])([A-Z])/g, '$1 $2')
    .replaceAll(/([A-Z]+)([A-Z][a-z])/g, '$1 $2')
    .split(/[\s_$]+/)
    .filter(Boolean)
    .map(w => w.toLowerCase())
}

// Counts the "session" words in one identifier that sit outside a GLOSSARY term.
// Plurals ("sessions") are never a glossary term, so they count.
function disallowedSessionWords(name) {
  const ws = words(name)
  let count = 0
  ws.forEach((w, i) => {
    if (w !== 'session' && w !== 'sessions') return
    const allowed = w === 'session'
      && ALLOWED_AFTER.some(rest => rest.every((r, j) => ws[i + 1 + j] === r))
    if (!allowed) count++
  })
  return count
}

function countFile(file) {
  const program = parseSync(readFileSync(file, 'utf8'), {
    filename: file,
    sourceType: 'module',
    parserOpts: { plugins: ['jsx'] },
  }).program
  let total = 0
  const step = node => {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) { node.forEach(step); return }
    if (IDENTIFIER_TYPES.has(node.type)) total += disallowedSessionWords(node.name ?? node.id?.name ?? '')
    for (const [key, value] of Object.entries(node)) {
      if (!AST_META_KEYS.has(key) && value && typeof value === 'object') step(value)
    }
  }
  step(program)
  return total
}

function analyze(root) {
  const actual = {}
  for (const file of walkFiles(join(root, 'src')).toSorted()) {
    const n = countFile(file)
    if (n) actual[toPosix(relative(root, file))] = n
  }
  return actual
}

function compare(actual, recorded) {
  const problems = []
  for (const [path, n] of Object.entries(actual)) {
    const allowed = recorded[path] ?? 0
    if (n > allowed) {
      problems.push(`${path}: ${n} disallowed "session" names, baseline allows ${allowed}. Say Workout or Active workout (GLOSSARY: session is allowed only inside Session progress, Session body weight and the other terms that contain it).`)
    }
  }
  for (const [path, allowed] of Object.entries(recorded)) {
    const n = actual[path] ?? 0
    if (n < allowed) {
      problems.push(`${path}: session-names baseline is stale (records ${allowed}, found ${n}). Run npm run lint:session-names:baseline to lower it.`)
    }
  }
  return problems
}

function lowerBaseline(actual, recorded) {
  const next = {}
  for (const path of Object.keys(recorded).toSorted()) {
    const n = Math.min(recorded[path], actual[path] ?? 0)
    if (n > 0) next[path] = n
  }
  return next
}

const root = resolve(option('--root') ?? frontend)
const baselineFile = join(root, 'session-names-baseline.json')
let recorded = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {}
const actual = analyze(root)
if (process.argv.includes('--write')) {
  recorded = lowerBaseline(actual, recorded)
  writeFileSync(baselineFile, JSON.stringify(recorded, null, 2) + '\n')
}
const problems = compare(actual, recorded)
for (const p of problems) process.stderr.write(`${p}\n`)
process.exit(problems.length ? 1 : 0)
