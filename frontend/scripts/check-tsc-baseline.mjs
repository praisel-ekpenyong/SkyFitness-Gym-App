import { execFile } from 'node:child_process'
import { existsSync, readFileSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const tscBin = join(dirname(createRequire(import.meta.url).resolve('typescript-7/package.json')), 'bin', 'tsc')

const TEST = /\.(?:test|spec)\.[^/]+$|(?:^|\/)src\/test\//
const PROJECTS = [
  { config: 'tsconfig.json', owns: () => true },
  { config: 'tsconfig.scripts.json', owns: path => !path.startsWith('src/') && !TEST.test(path) },
  { config: 'tsconfig.tests.json', owns: path => TEST.test(path) },
]

const DIAG_LINE = /^([^\r\n]+?)\((\d+),(\d+)\): error (TS\d+): (.*)$/

function option(name) {
  const i = process.argv.indexOf(name)
  return i === -1 ? undefined : process.argv[i + 1]
}

function runTsc(root, config) {
  const args = [tscBin, '-p', join(root, config), '--pretty', 'false']
  return new Promise((done, fail) => {
    execFile(process.execPath, args, { cwd: root, encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }, (error, stdout, stderr) => {
      if (error && typeof error.code !== 'number') fail(error)
      else done({ status: error ? error.code : 0, output: stdout + (stderr ? '\n' + stderr : '') })
    })
  })
}

async function typecheck(root, { config, owns }) {
  const { status, output } = await runTsc(root, config)
  const hits = []
  for (const line of output.split(/\r?\n/)) {
    const m = DIAG_LINE.exec(line)
    if (m) {
      hits.push({
        path: relative(root, resolve(root, m[1])).split(sep).join('/'),
        line: Number(m[2]),
        code: m[4],
        message: m[5],
      })
    } else if (/^error TS\d+:/.test(line)) {
      throw new Error(`tsc reported a global error on ${config} that cannot be baselined:\n${line}`)
    }
  }
  if (status !== 0 && hits.length === 0) {
    throw new Error(`tsc failed without file diagnostics on ${config} (exit ${status}):\n${output.trim()}`)
  }
  return hits.filter(h => owns(h.path))
}

function countHits(hits) {
  const counts = {}
  for (const { path } of hits) counts[path] = (counts[path] ?? 0) + 1
  return counts
}

function compare(actual, recorded) {
  const problems = []
  for (const [path, count] of Object.entries(actual)) {
    const allowed = recorded[path] ?? 0
    if (count > allowed) problems.push({ kind: 'new', path, count, allowed })
  }
  for (const [path, allowed] of Object.entries(recorded)) {
    const count = actual[path] ?? 0
    if (count < allowed) problems.push({ kind: 'stale', path, count, allowed })
  }
  return problems
}

function lowerBaseline(actual, recorded) {
  const next = {}
  for (const path of Object.keys(recorded).toSorted()) {
    const count = Math.min(recorded[path], actual[path] ?? 0)
    if (count > 0) next[path] = count
  }
  return next
}

const root = resolve(option('--root') ?? frontend)
const baselineFile = join(root, 'tsc-baseline.json')
let recorded = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {}
const projects = PROJECTS.filter(({ config }) => config === 'tsconfig.json' || existsSync(join(root, config)))
const hits = (await Promise.all(projects.map(project => typecheck(root, project)))).flat()
const actual = countHits(hits)
if (process.argv.includes('--write')) {
  recorded = lowerBaseline(actual, recorded)
  writeFileSync(baselineFile, JSON.stringify(recorded, null, 2) + '\n')
}
const problems = compare(actual, recorded)

for (const p of problems) {
  if (p.kind === 'stale') {
    process.stderr.write(`${p.path}: tsc baseline is stale, it records ${p.allowed} errors but there are ${p.count}. Run npm run typecheck:baseline to lower it.\n`)
    continue
  }
  process.stderr.write(`${p.path}: has ${p.count} tsc errors, the baseline allows ${p.allowed}. Fix the new errors:\n`)
  for (const h of hits.filter(h => h.path === p.path)) process.stderr.write(`  ${p.path}:${h.line} ${h.code}: ${h.message}\n`)
}
process.exit(problems.length ? 1 : 0)
