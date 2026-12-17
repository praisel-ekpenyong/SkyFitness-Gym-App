import { execFileSync, spawnSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { minifySync, transformSync } from 'rolldown/experimental'

const RELATIVE_TS = /^(\s*(?:import|export)\b.*\bfrom |\s*import )"(\.[^"]+)\.ts(x?)"/gm
const DYNAMIC_TS = /\bimport\("(\.[^"]+)\.ts(x?)"\)/g

/**
 * @param {string} name
 * @param {string} code
 */
export function stripped(name, code) {
  const js = transformSync(name, code, { jsx: 'preserve', target: 'esnext', typescript: { onlyRemoveTypeImports: true } })
  if (js.errors.length) throw new Error(`${name}: ${js.errors[0].message}`)
  const printed = minifySync(name.replace(/\.ts(x?)$/, '.js$1'), js.code, {
    compress: false, mangle: false, codegen: { removeWhitespace: false },
  })
  if (printed.errors.length) throw new Error(`${name}: ${printed.errors[0].message}`)
  return printed.code.replace(RELATIVE_TS, '$1"$2.js$3"').replace(DYNAMIC_TS, 'import("$1.js$2")')
}

const SOURCE = /\.[jt]sx?$/
const TEST = /\.(?:test|spec)\./

/** @param {string} ref */
function changedFiles(ref) {
  const parts = execFileSync('git', ['diff', '--relative', '--no-renames', '--name-status', '-z', ref, '--', 'src'], { encoding: 'utf8' }).split('\0')
  /** @type {Record<string, string[]>} */
  const by = { A: [], D: [], M: [] }
  for (let i = 0; i + 1 < parts.length; i += 2) {
    if (SOURCE.test(parts[i + 1]) && !TEST.test(parts[i + 1])) by[parts[i]].push(parts[i + 1])
  }
  const renamed = by.D.flatMap(from => {
    const to = from.replace(/\.js(x?)$/, '.ts$1')
    return to !== from && by.A.includes(to) ? [{ from, to }] : []
  })
  const paired = new Set(renamed.flatMap(({ from, to }) => [from, to]))
  return {
    pairs: [...by.M.map(path => ({ from: path, to: path })), ...renamed],
    unpaired: [...by.A, ...by.D].filter(path => !paired.has(path)),
  }
}

/**
 * @param {string} before
 * @param {string} after
 */
function unifiedDiff(before, after) {
  const dir = mkdtempSync(join(tmpdir(), 'compare-stripped-'))
  try {
    writeFileSync(join(dir, 'before'), before)
    writeFileSync(join(dir, 'after'), after)
    return spawnSync('git', ['diff', '--no-index', '--no-prefix', 'before', 'after'], { cwd: dir, encoding: 'utf8' }).stdout
  } finally {
    rmSync(dir, { recursive: true, force: true })
  }
}

/** @param {string} ref */
function main(ref) {
  const { pairs, unpaired } = changedFiles(ref)
  let differing = 0
  for (const { from, to } of pairs) {
    const before = stripped(from, execFileSync('git', ['show', `${ref}:./${from}`], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
    const after = stripped(to, readFileSync(to, 'utf8'))
    if (before === after) continue
    differing++
    process.stdout.write(`${from} -> ${to}\n${unifiedDiff(before, after)}\n`)
  }
  for (const path of unpaired) process.stdout.write(`${path}: added or removed with no counterpart, so not compared.\n`)
  process.stdout.write(`${pairs.length} files compared with ${ref}: ${differing} differ once types and comments are stripped, ${unpaired.length} not compared.\n`)
  process.exit(differing + unpaired.length ? 1 : 0)
}

if (process.argv[1] && resolve(process.argv[1]) === import.meta.filename) main(process.argv[2] ?? 'origin/main')
