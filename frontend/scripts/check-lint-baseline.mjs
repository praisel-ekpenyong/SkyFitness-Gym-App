import { execFile } from 'node:child_process'
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, matchesGlob, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const oxlintBin = join(dirname(createRequire(import.meta.url).resolve('oxlint/package.json')), 'bin', 'oxlint')

function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

const PATTERNS_CONFIG = '.oxlintrc.patterns.json'

/** @param {string} code */
const ruleName = code => code.replace(/^([^(]+)\((.+)\)$/, '$1/$2')

/**
 * @param {string} root
 * @param {string} config
 * @param {string[]} args
 * @param {string} cwd
 * @param {string} target
 * @returns {Promise<string>}
 */
function oxlint(root, config, args, cwd, target) {
  return new Promise((done, fail) => {
    execFile(process.execPath, [oxlintBin, ...args, '--format', 'json', '-c', join(root, config), target], { cwd, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') fail(error)
      else if (!stdout.trim()) fail(new Error(`oxlint reported nothing (exit ${error?.code ?? 0}):\n${stderr}`))
      else done(stdout)
    })
  })
}

/** @typedef {{ code?: string, filename: string, message: string, labels?: { span?: { line?: number } }[] }} Diagnostic */

/**
 * @param {string} root
 * @param {string} config
 * @param {string[]} args
 * @returns {Promise<Hit[]>}
 */
async function run(root, config, args, cwd = root, target = '.') {
  if (!existsSync(join(root, config)) || !existsSync(join(cwd, target))) return []
  const output = await oxlint(root, config, args, cwd, target)
  /** @type {{ diagnostics: Diagnostic[] }} */
  let report
  try { report = JSON.parse(output) } catch {
    throw new Error(`oxlint did not report JSON:\n${output}`)
  }
  return report.diagnostics.map(d => {
    if (!d.code) throw new Error(`oxlint error without a rule, cannot be baselined: ${d.filename}: ${d.message}`)
    return {
      path: relative(root, resolve(cwd, d.filename)).split(sep).join('/'),
      rule: ruleName(d.code),
      line: d.labels?.[0]?.span?.line,
      message: d.message,
    }
  })
}

/**
 * @param {string} root
 * @returns {Promise<Hit[]>}
 */
async function lint(root) {
  if (!existsSync(join(root, '.oxlintrc.json'))) throw new Error(`${root} has no .oxlintrc.json`)
  return (await Promise.all([
    run(root, '.oxlintrc.json', ['--type-aware']),
    run(root, '.oxlintrc.tests.json', ['--no-error-on-unmatched-pattern']),
    run(root, '.oxlintrc.tests.json', ['--no-error-on-unmatched-pattern'], dirname(root), 'scripts'),
    run(root, PATTERNS_CONFIG, []),
  ])).flat()
}

const SOURCE = /\.(?:[cm]?js|jsx|[cm]?ts|tsx)$/
const SKIP = new Set(['node_modules', '.git'])
const DISABLE = /(?:\/\/\s*|\/\*\s*)(?:(?:eslint|oxlint)-(?:disable|enable)|eslint\s+[\w@/-]+\s*:)/

/**
 * @param {string} root
 * @param {(rel: string) => boolean} ignored
 * @returns {string[]}
 */
function sourceFiles(root, ignored, dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap(d => {
    const full = join(dir, d.name)
    const rel = relative(root, full).split(sep).join('/')
    if (SKIP.has(d.name) || d.name.startsWith('.stryker-tmp') || ignored(rel) || ignored(rel + '/')) return []
    if (d.isDirectory()) return sourceFiles(root, ignored, full)
    return SOURCE.test(d.name) ? [rel] : []
  })
}

/** @param {string} root */
function disableComments(root) {
  const config = existsSync(join(root, PATTERNS_CONFIG)) ? PATTERNS_CONFIG : '.oxlintrc.json'
  const rc = JSON.parse(readFileSync(join(root, config), 'utf8').replace(/^\s*\/\/.*$/gm, ''))
  const patterns = rc.ignorePatterns ?? []
  /** @param {string} rel */
  const ignored = rel => patterns.some((/** @type {string} */ p) => matchesGlob(rel, p))
  return sourceFiles(root, ignored).flatMap(path =>
    readFileSync(join(root, path), 'utf8').split('\n').flatMap((text, i) => (DISABLE.test(text) ? [{ kind: /** @type {const} */ ('disable'), path, line: i + 1 }] : [])))
}

const COMPLEXITY = 'eslint/complexity'
const PATTERNS = 'sky/patterns'

/** @typedef {{ path: string, rule: string, line: number | undefined, message: string }} Hit */
/** @typedef {{ path: string, rule: string, name: string | undefined, value: number }} Entry */
/** @typedef {Map<string, Entry & { hits: Hit[] }>} Measured */
/** @typedef {Record<string, Record<string, number | Record<string, number>>>} Baseline */

/** @param {Pick<Entry, 'path' | 'rule' | 'name'>} entry */
const keyOf = ({ path, rule, name }) => JSON.stringify([path, rule, name])

/** @param {Hit} hit */
function sizeOf({ path, line, message }) {
  const m = /^(?:[^`]*`(.+)`|[^`]+) has a complexity of (\d+)\./.exec(message)
  if (!m) throw new Error(`cannot read the complexity of ${path}:${line} from oxlint's message: ${message}`)
  return { name: m[1] ?? '(unnamed)', value: Number(m[2]) }
}

/** @param {Hit[]} hits */
function measure(hits) {
  /** @type {Measured} */
  const found = new Map()
  /**
   * @param {Hit} hit
   * @param {string | undefined} name
   * @param {number} value
   */
  const add = (hit, name, value) => {
    const key = keyOf({ ...hit, name })
    const entry = found.get(key) ?? { path: hit.path, rule: hit.rule, name, value: 0, hits: [] }
    entry.value += value
    entry.hits.push(hit)
    found.set(key, entry)
  }
  const sized = hits.filter(h => h.rule === COMPLEXITY).map(hit => ({ hit, ...sizeOf(hit) }))
  for (const { hit, name, value } of sized.toSorted((a, b) => b.value - a.value)) {
    let unique = name
    for (let n = 2; found.has(keyOf({ ...hit, name: unique })); n++) unique = `${name} ${n}`
    add(hit, unique, value)
  }
  for (const hit of hits) if (hit.rule !== COMPLEXITY) add(hit, hit.rule === PATTERNS ? hit.message : undefined, 1)
  return found
}

/**
 * @param {Baseline} baseline
 * @returns {Entry[]}
 */
function entriesOf(baseline) {
  return Object.entries(baseline).flatMap(([path, rules]) => Object.entries(rules).flatMap(([rule, recorded]) => (
    typeof recorded === 'number'
      ? [{ path, rule, name: undefined, value: recorded }]
      : Object.entries(recorded).map(([name, value]) => ({ path, rule, name, value })))))
}

/**
 * @param {Measured} actual
 * @param {Baseline} recorded
 */
function compare(actual, recorded) {
  const allowed = new Map(entriesOf(recorded).map(e => [keyOf(e), e.value]))
  const over = [...actual].flatMap(([key, e]) => (e.value > (allowed.get(key) ?? 0) ? [{ ...e, kind: /** @type {const} */ ('new'), allowed: allowed.get(key) ?? 0 }] : []))
  const stale = entriesOf(recorded).flatMap(e => {
    const value = actual.get(keyOf(e))?.value ?? 0
    return value < e.value ? [{ ...e, kind: /** @type {const} */ ('stale'), value, allowed: e.value }] : []
  })
  return [...over, ...stale]
}

/**
 * @param {Measured} actual
 * @param {Baseline} recorded
 */
function lowerBaseline(actual, recorded) {
  /** @type {Baseline} */
  const next = {}
  /**
   * @param {string} a
   * @param {string} b
   */
  const byKey = (a, b) => (a < b ? -1 : a > b ? 1 : 0)
  for (const e of entriesOf(recorded).toSorted((a, b) => byKey(a.path, b.path) || byKey(a.rule, b.rule))) {
    const value = Math.min(e.value, actual.get(keyOf(e))?.value ?? 0)
    if (value === 0) continue
    const rules = (next[e.path] ??= {})
    const sizes = rules[e.rule] ?? {}
    if (e.name === undefined || typeof sizes === 'number') rules[e.rule] = value
    else rules[e.rule] = { ...sizes, [e.name]: value }
  }
  return next
}

const root = resolve(option('--root') ?? frontend)
const baselineFile = join(root, 'lint-baseline.json')
/** @type {Baseline} */
let recorded = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {}
const actual = measure(await lint(root))
if (process.argv.includes('--write')) {
  recorded = lowerBaseline(actual, recorded)
  writeFileSync(baselineFile, JSON.stringify(recorded, null, 2) + '\n')
}
const problems = [...compare(actual, recorded), ...disableComments(root)]

const LOWER = 'Run npm run lint:baseline to lower it.'

/** @param {(typeof problems)[number]} p */
function linesFor(p) {
  if (p.kind === 'disable') return [`${p.path}:${p.line}: a disable comment is not allowed (ADR 0034). Fix the hit, or let the baseline hold it.`]
  const counted = p.name === undefined ? p.rule : p.rule === PATTERNS ? `${p.rule} "${p.name}"` : undefined
  if (p.kind === 'stale') {
    if (counted) return [`${p.path}: ${counted} is stale, the baseline records ${p.allowed} hits but there are ${p.value}. ${LOWER}`]
    const now = p.value ? `it is ${p.value}` : 'it is within the limit, renamed or gone'
    return [`${p.path}: ${p.rule} \`${p.name}\` is stale, the baseline records ${p.allowed} but ${now}. ${LOWER}`]
  }
  if (counted) {
    return [`${p.path}: ${counted} has ${p.value} hits, the baseline allows ${p.allowed}. Fix the new hits:`, ...p.hits.map(h => `  ${h.path}:${h.line} ${h.message}`)]
  }
  const what = p.allowed ? `grew from ${p.allowed} to ${p.value}` : `is ${p.value}, over the limit, and not in the baseline`
  return [`${p.path}:${p.hits[0].line}: ${p.rule} \`${p.name}\` ${what}. Split it.`]
}

for (const p of problems) for (const line of linesFor(p)) console.error(line)
process.exit(problems.length ? 1 : 0)
