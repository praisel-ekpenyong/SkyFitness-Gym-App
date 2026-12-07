import { parseSync } from '@babel/core'
import { existsSync, readdirSync, readFileSync, statSync, writeFileSync } from 'node:fs'
import { dirname, join, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

const frontend = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const SOURCE_EXT = /\.(?:[cm]?js|jsx)$/
const TEST_FILE = /\.(?:test|spec)\.(?:[cm]?js|jsx)$/
const SKIP_DIRS = new Set(['node_modules', '.git', 'dist', 'android', 'ios', 'public', 'coverage', 'fixtures'])
const AST_META_KEYS = new Set(['loc', 'start', 'end', 'extra'])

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
    return SOURCE_EXT.test(entry.name) ? [full] : []
  })
}

function collectFiles(root) {
  const found = ['src', 'scripts'].map(d => join(root, d)).flatMap(walkFiles)
  const viteConfig = join(root, 'vite.config.js')
  if (existsSync(viteConfig)) found.push(viteConfig)
  return found
}

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null
  const base = resolve(dirname(fromFile), spec)
  const candidates = [
    base, `${base}.js`, `${base}.jsx`, `${base}.mjs`,
    join(base, 'index.js'), join(base, 'index.jsx'),
  ]
  return candidates.find(cand => existsSync(cand) && statSync(cand).isFile()) ?? null
}

function walkAst(root, visit) {
  function step(node, parent, grandparent) {
    if (!node || typeof node !== 'object') return
    if (Array.isArray(node)) {
      for (const item of node) step(item, parent, grandparent)
      return
    }
    if (visit(node, parent, grandparent) === false) return
    for (const [key, value] of Object.entries(node)) {
      if (!AST_META_KEYS.has(key) && value && typeof value === 'object') {
        step(value, node, parent)
      }
    }
  }
  step(root, null, null)
}

function collectPatternNames(pattern, out) {
  if (!pattern) return
  if (pattern.type === 'Identifier') out.add(pattern.name)
  else if (pattern.type === 'ObjectPattern') {
    for (const prop of pattern.properties) {
      collectPatternNames(prop.type === 'RestElement' ? prop.argument : prop.value, out)
    }
  } else if (pattern.type === 'ArrayPattern') {
    for (const elem of pattern.elements) collectPatternNames(elem, out)
  } else if (pattern.type === 'RestElement') collectPatternNames(pattern.argument, out)
  else if (pattern.type === 'AssignmentPattern') collectPatternNames(pattern.left, out)
}

function addDeclaredNames(decl, out) {
  if (!decl) return
  if (decl.id) collectPatternNames(decl.id, out)
  for (const d of decl.declarations ?? []) collectPatternNames(d.id, out)
}

function collectExports(program) {
  const ex = new Set()
  for (const node of program.body) {
    if (node.type === 'ExportDefaultDeclaration') ex.add('default')
    else if (node.type === 'ExportNamedDeclaration') {
      addDeclaredNames(node.declaration, ex)
      for (const s of node.specifiers) ex.add(s.exported.name ?? s.exported.value)
    }
  }
  return ex
}

function objectPatternKeys(pattern) {
  if (pattern?.type !== 'ObjectPattern') return null
  const names = []
  for (const prop of pattern.properties) {
    if (prop.type === 'RestElement' || prop.computed) return null
    const key = prop.key?.name ?? prop.key?.value
    if (!key) return null
    names.push(String(key))
  }
  return names
}

function dynamicImportUsage(node, parent, grandparent) {
  if (node.type !== 'CallExpression' || node.callee?.type !== 'Import') return null
  const arg = node.arguments[0]
  if (arg?.type !== 'StringLiteral') return null
  const isAwaitedDecl = parent?.type === 'AwaitExpression'
    && grandparent?.type === 'VariableDeclarator'
    && grandparent.init === parent
  const names = isAwaitedDecl ? objectPatternKeys(grandparent.id) : null
  return names ? { spec: arg.value, names, star: false } : { spec: arg.value, names: [], star: true }
}

function collectDynamicImports(program) {
  const found = []
  walkAst(program, (node, parent, grandparent) => {
    const usage = dynamicImportUsage(node, parent, grandparent)
    if (usage) found.push(usage)
  })
  return found
}

function isNonReferenceIdentifier(node, parent) {
  if (parent?.type === 'ImportNamespaceSpecifier') return true
  if (parent?.type === 'MemberExpression' && !parent.computed && parent.property === node) return true
  return parent?.type === 'ObjectProperty' && !parent.computed && !parent.shorthand && parent.key === node
}

function namespaceUsage(program, localName) {
  const names = []
  let star = false
  walkAst(program, (node, parent) => {
    if (node.type !== 'Identifier' || node.name !== localName) return true
    if (isNonReferenceIdentifier(node, parent)) return true
    if (parent?.type === 'MemberExpression' && !parent.computed && parent.object === node && parent.property.type === 'Identifier') {
      names.push(parent.property.name)
      return true
    }
    star = true
    return false
  })
  return { names: star ? [] : names, star }
}

function specifierUsage(program, node, isNamespace, readName) {
  const names = []
  let star = false
  for (const s of node.specifiers) {
    if (isNamespace(s)) {
      const ns = s.type === 'ImportNamespaceSpecifier' ? namespaceUsage(program, s.local.name) : { names: [], star: true }
      star ||= ns.star
      names.push(...ns.names)
    } else {
      names.push(readName(s))
    }
  }
  return { spec: node.source.value, names, star }
}

function staticImportsOf(program) {
  const usages = []
  for (const node of program.body) {
    if (node.type === 'ImportDeclaration') {
      usages.push(specifierUsage(
        program,
        node,
        s => s.type === 'ImportNamespaceSpecifier',
        s => (s.type === 'ImportDefaultSpecifier' ? 'default' : (s.imported.name ?? s.imported.value)),
      ))
    } else if (node.type === 'ExportAllDeclaration' && node.source) {
      usages.push({ spec: node.source.value, names: [], star: true })
    } else if (node.type === 'ExportNamedDeclaration' && node.source) {
      usages.push(specifierUsage(
        program,
        node,
        s => s.type === 'ExportNamespaceSpecifier',
        s => s.local.name ?? s.local.value,
      ))
    }
  }
  return usages
}

function parseFile(file) {
  const code = readFileSync(file, 'utf8')
  return parseSync(code, {
    filename: file,
    sourceType: 'module',
    parserOpts: { plugins: ['jsx'] },
  }).program
}

function recordUsage(usageByFile, target, isTest, names, star) {
  let rec = usageByFile.get(target)
  if (!rec) {
    rec = { nonTestNames: new Set(), nonTestStar: false, testNames: new Set(), testStar: false }
    usageByFile.set(target, rec)
  }
  if (star) {
    if (isTest) rec.testStar = true
    else rec.nonTestStar = true
  }
  const bucket = isTest ? rec.testNames : rec.nonTestNames
  for (const n of names) bucket.add(n)
}

function summarize(exportsByFile, usageByFile) {
  const testOnly = {}
  const unimported = {}
  for (const [rel, ex] of [...exportsByFile.entries()].toSorted((a, b) => a[0].localeCompare(b[0]))) {
    const rec = usageByFile.get(rel)
    const orphans = []
    const testNames = []
    for (const name of [...ex].toSorted()) {
      const inNonTest = rec && (rec.nonTestStar || rec.nonTestNames.has(name))
      const inTest = rec && (rec.testStar || rec.testNames.has(name))
      if (inNonTest) continue
      if (inTest) testNames.push(name)
      else orphans.push(name)
    }
    if (testNames.length) testOnly[rel] = testNames
    if (orphans.length) unimported[rel] = orphans
  }
  return { testOnly, unimported }
}

function analyze(root) {
  const trackedDirs = ['lib', 'platform'].map(dir => join(root, 'src', dir) + sep)
  const exportsByFile = new Map()
  const usageByFile = new Map()

  for (const file of collectFiles(root)) {
    const rel = toPosix(relative(root, file))
    const isTest = TEST_FILE.test(file) || rel.startsWith('src/test/')
    const program = parseFile(file)

    if (trackedDirs.some(dir => file.startsWith(dir)) && !isTest) exportsByFile.set(rel, collectExports(program))

    const usages = [...staticImportsOf(program), ...collectDynamicImports(program)]
    for (const { spec, names, star } of usages) {
      const target = resolveImport(file, spec)
      if (target && trackedDirs.some(dir => target.startsWith(dir))) {
        recordUsage(usageByFile, toPosix(relative(root, target)), isTest, names, star)
      }
    }
  }

  return summarize(exportsByFile, usageByFile)
}

const SECTIONS = {
  testOnly: { label: 'only imported by tests', fix: "Test through the module's public seam or drop the export." },
  unimported: { label: 'imported by no file', fix: 'Drop the export, or import it where it is used.' },
}

function compareSection(section, actual, recorded) {
  const { label, fix } = SECTIONS[section]
  const problems = []
  for (const [path, names] of Object.entries(actual)) {
    const allowed = new Set(recorded[path] ?? [])
    for (const name of names) {
      if (!allowed.has(name)) problems.push(`${path}: export '${name}' is ${label}. ${fix}`)
    }
  }
  for (const [path, recordedNames] of Object.entries(recorded)) {
    const actualSet = new Set(actual[path] ?? [])
    const stale = recordedNames.filter(name => !actualSet.has(name))
    if (stale.length) {
      problems.push(`${path}: ${section} exports baseline is stale (${stale.join(', ')}). Run npm run lint:exports:baseline to lower it.`)
    }
  }
  return problems
}

function lowerSection(actual, recorded) {
  const next = {}
  for (const path of Object.keys(recorded).toSorted()) {
    const actualSet = new Set(actual[path] ?? [])
    const kept = recorded[path].filter(name => actualSet.has(name)).toSorted()
    if (kept.length) next[path] = kept
  }
  return next
}

// A baseline without an `unimported` section has never recorded one: --write seeds it
// once from the tree, and every later --write only lowers it.
function nextBaseline(actual, recorded) {
  return {
    testOnly: lowerSection(actual.testOnly, recorded.testOnly ?? {}),
    unimported: recorded.unimported ? lowerSection(actual.unimported, recorded.unimported) : actual.unimported,
  }
}

const root = resolve(option('--root') ?? frontend)
const baselineFile = join(root, 'test-only-exports-baseline.json')
let recorded = existsSync(baselineFile) ? JSON.parse(readFileSync(baselineFile, 'utf8')) : {}
const actual = analyze(root)
if (process.argv.includes('--write')) {
  recorded = nextBaseline(actual, recorded)
  writeFileSync(baselineFile, JSON.stringify(recorded, null, 2) + '\n')
}
const problems = Object.keys(SECTIONS).flatMap(section => compareSection(section, actual[section], recorded[section] ?? {}))
for (const p of problems) process.stderr.write(`${p}\n`)
process.exit(problems.length ? 1 : 0)
