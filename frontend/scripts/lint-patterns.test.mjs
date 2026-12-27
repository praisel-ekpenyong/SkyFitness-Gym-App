import { execFile } from 'node:child_process'
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { PATTERNS } from '../lint-rules/patterns.mjs'

const frontend = join(import.meta.dirname, '..')
const oxlint = join(dirname(createRequire(import.meta.url).resolve('oxlint/package.json')), 'bin', 'oxlint')
const CONFIG = '.oxlintrc.patterns.json'

const VIEW = 'src/views/sample.jsx'
const SHEET = 'src/sheets/sample.jsx'
const LIB = 'src/lib/sample.js'
const TEST = 'src/lib/sample.test.js'
const UI_TEST = 'src/views/sample.test.jsx'
const HARNESS = 'src/test/sample.jsx'

const now = 'export const now = () => new Date()\n'
const utcKey = 'export const k = date => date.toISOString().slice(0, 10)\n'
const pad = "export const k = n => String(n).padStart(2, '0')\n"
const modulo = 'export const s = seconds % 60\n'
const readEnv = 'export const a = import.meta.env.VITE_X\nexport const b = process.env.X\n'
const lockedSheet = "openSheet(render, { kind: 'full', locked: true })\n"
const PARSE = 'readDecimal'
const LOG = 'muscleSnapshot'
const UTC = 'todayISO() or isoOf()'
const DAY = 'parseDay()'
const PAD = 'monthKey()'
const CLOCK = 'clock as an argument'
const SLICE = 'Subscribe to a slice'
const FRESH = 'returns no fresh'
const WRITE = 'Only lib/ and store/'
const LOCK = 'do not lock it'
const HELPER = 'src/test/ is for tests only'
const SNAPSHOT = 'snapshot tests'
const INTERNAL = 'not lib/active-* internals'
const QUERY = 'Find elements by role'
const CLASS = 'Do not assert on a CSS class'
const MOCK = 'Do not vi.mock our own modules'
const ENV = 'Read import.meta.env only'
const PROCESS = 'Read process.env only'
const SHIM = 'Do not shim CommonJS'
const COPY = 'never "&"'
const UNITS = 'lib/units.ts'
const DATES = 'lib/dates.ts'

/** @type {[name: string, path: string, code: string, ...messages: string[]][]} */
const PATTERN_CASES = [
  ['an environment read', VIEW, 'export const a = import.meta.env.MODE\nexport const b = process.env.X\n', ENV, PROCESS],
  ['useStore reading MODE', 'src/store/useStore.ts', 'export const a = import.meta.env.MODE\n'],
  ['useStore reading DEV', 'src/store/useStore.ts', 'export const a = import.meta.env.DEV\n', 'Only import.meta.env.MODE'],
  ['useStore reading a custom setting', 'src/store/useStore.ts', 'export const a = import.meta.env.VITE_X\n', 'Only import.meta.env.MODE'],
  ['Modals reading DEV', 'src/components/Modals.tsx', 'export const a = import.meta.env.DEV\n'],
  ['Modals reading MODE', 'src/components/Modals.tsx', 'export const a = import.meta.env.MODE\n', 'Only import.meta.env.DEV'],
  ['Modals reading a custom setting', 'src/components/Modals.tsx', 'export const a = import.meta.env.VITE_X\n', 'Only import.meta.env.DEV'],
  ['env.ts reading the environment', 'src/lib/env.ts', readEnv],
  ['a test reading the environment', UI_TEST, readEnv],
  ['the test harness reading the environment', HARNESS, readEnv],
  ...[UI_TEST, HARNESS].map(path => /** @type {[string, string, string, ...string[]]} */ ([
    `the shared patterns in ${path}`, path, "const __dirname = 1\nexport const a = s % 60\nexport const b = u || 'kg'\nvi.mock('./x.js')\nvi.doMock('./x.js')\n",
    SHIM, '% 60', "|| 'kg'", MOCK, MOCK,
  ])),
  ['doMock of an own module', UI_TEST, "vi.doMock('../store/useStore.ts')\n", MOCK],
  ['doMock of the platform boundary', UI_TEST, "vi.doMock('../platform/sound.js')\n"],

  ['a bare useStore()', VIEW, 'const { S } = useStore()', SLICE],
  ['a bare useUI()', VIEW, 'const { closeSheet } = useUI()', SLICE],
  ['an object returned from a selector', VIEW, 'const a = useStore(s => ({ x: s.S.x }))', FRESH],
  ['an array returned from a selector', VIEW, 'const a = useStore(s => [s.S.x])', FRESH],
  ['a fallback [] in a selector', VIEW, 'const a = useStore(s => s.S.active || [])', FRESH],
  ['a fallback {} in a selector', VIEW, 'const a = useUI(s => s.map ?? {})', FRESH],
  ['a selector reading a slice', VIEW, 'const u = useStore(s => s.S.unit)'],
  ['a selector reading an action', VIEW, 'const f = useStore(s => s.actProfile)'],
  ['a selector with a hoisted fallback', VIEW, 'const E = []; const a = useStore(s => s.S.list || E)'],

  ['a view writing s.active', VIEW, 'edit(s => { s.active = null })', WRITE],
  ['a view writing s.routines', VIEW, 'edit(s => { s.routines = [] })', WRITE],
  ['a write through another draft name', VIEW, 'edit(S => { S.active = null })', WRITE],
  ['a computed write', VIEW, "edit(s => { s['active'] = null })", WRITE],
  ['a write through the state slice', VIEW, 'edit(s => { s.S.active = null })', WRITE],
  ['a view replacing the Training log', VIEW, 's.workouts = []\n', WRITE],
  ['a view pushing a Workout', VIEW, 's.workouts.push(w)\n', WRITE],
  ['a view reading the Training log', VIEW, 'const n = s.workouts.length\n'],
  ['a new lib/ module replacing the Training log', LIB, 's.workouts = [...s.workouts, w]\n', LOG],
  ['a new lib/ module pushing a Workout', LIB, 's.workouts.push(w)\n', LOG],
  ['the store writing the Training log by computed key', 'src/store/sample.js', "s['workouts'] = []\n", LOG],
  ['finishing a workout appending to the Training log', 'src/lib/active-finish.ts', 's.workouts.push(w)\n'],
  ['lib/ reading the Training log', LIB, 'const days = s.workouts.map(w => w.date)\n'],

  ['an app file importing a test helper', 'src/sample.jsx', "import { seedProfile } from './test/seed-profile.js'", HELPER],
  ['a view importing a test helper', VIEW, "import { seedProfile } from '../test/seed-profile.js'", HELPER],
  ['lib/ re-exporting a test helper', 'src/lib/sample.ts', "export { seedProfile } from '../test/seed-profile.js'", HELPER],
  ['the store re-exporting every test helper', 'src/store/sample.js', "export * from '../test/seed-profile.js'", HELPER],
  ['a sheet loading a test helper', SHEET, "export const load = () => import('../test/seed-profile.js')", HELPER],
  ['a test importing a test helper', UI_TEST, "import { seedProfile } from '../test/seed-profile.js'"],

  ['toMatchSnapshot', TEST, 'expect(view).toMatchSnapshot()\n', SNAPSHOT],
  ['toMatchInlineSnapshot', TEST, "expect(view).toMatchInlineSnapshot(`'x'`)\n", SNAPSHOT],
  ['toMatchFileSnapshot', TEST, "await expect(view).toMatchFileSnapshot('out.txt')\n", SNAPSHOT],
  ['toThrowErrorMatchingSnapshot', TEST, 'expect(() => run()).toThrowErrorMatchingSnapshot()\n', SNAPSHOT],
  ['toThrowErrorMatchingInlineSnapshot', TEST, "expect(() => run()).toThrowErrorMatchingInlineSnapshot(`'err'`)\n", SNAPSHOT],
  ['an explicit assertion', TEST, "expect(view.textContent).toBe('Push')\n"],
  ['a static import of active-finish.js', TEST, "import { buildCompletedWorkout } from './active-finish.js'\n", INTERNAL],
  ['a static import of active-finish.ts', TEST, "import { completeActiveWorkout } from './active-finish.ts'\n", INTERNAL],
  ['a static import of active-act.js', TEST, "import { act } from '../lib/active-act.js'\n", INTERNAL],
  ['a dynamic import of active-session.js', TEST, "const m = await import('./active-session.js')\n", INTERNAL],
  ['a dynamic import of active-session.ts', TEST, "const m = await import('./active-session.ts')\n", INTERNAL],
  ['an import of active-workout.js', TEST, "import { act, activeWorkoutView } from './active-workout.js'\n"],

  ['a class selector', UI_TEST, "container.querySelector('.sheet')\n", QUERY],
  ['a nested class selector', UI_TEST, "container.querySelectorAll('li .row')\n", QUERY],
  ['an id selector', UI_TEST, "document.querySelector('#timer')\n", QUERY],
  ['a class attribute selector', UI_TEST, "container.querySelector('[class~=done]')\n", QUERY],
  ['a class on a tag', UI_TEST, "container.querySelector('img.thumb')\n", QUERY],
  ['an id on a tag', UI_TEST, "document.querySelector('div#timer')\n", QUERY],
  ['a class after an attribute', UI_TEST, "container.querySelector('[data-exidx=\"0\"].ss-ex')\n", QUERY],
  ['a class beside SVG path data', UI_TEST, "container.querySelector('svg.icn path[d*=\"M12 20.4c\"]')\n", QUERY],
  ['a class inside :not()', UI_TEST, "container.querySelector('button:not(.done)')\n", QUERY],
  ['a class in a template string', UI_TEST, 'container.querySelector(`.row-${i}`)\n', QUERY],
  ['a class after a placeholder', UI_TEST, 'container.querySelector(`${tag}.thumb`)\n', QUERY],
  ['a placeholder class on a tag', UI_TEST, 'container.querySelector(`li.${kind}`)\n', QUERY],
  ['a placeholder id on a tag', UI_TEST, 'container.querySelector(`li#${id}`)\n', QUERY],
  ['closest by class', UI_TEST, "button.closest('.extools')\n", QUERY],
  ['matches by class', UI_TEST, "button.matches('.done')\n", QUERY],
  ['a class selector in a TypeScript test', 'src/views/sample.test.tsx', "export const q = (c: Element) => c.querySelector('.row')\n", QUERY],
  ['the class attribute', UI_TEST, "expect(button.getAttribute('class')).toContain('done')\n", CLASS],
  ['toHaveClass', UI_TEST, "expect(button).toHaveClass('done')\n", CLASS],
  ['classList', UI_TEST, "expect(button.classList.contains('done')).toBe(true)\n", CLASS],
  ['className', UI_TEST, "expect(button.className).toContain('done')\n", CLASS],
  ['a role attribute selector', UI_TEST, "container.querySelector('[role=\"checkbox\"]')\n"],
  ['a tag selector', UI_TEST, "container.querySelector('button')\n"],
  ['a dot inside an attribute value', UI_TEST, "container.querySelector('img[src$=\".jpg\"]')\n"],
  ['a label in a template string', UI_TEST, 'container.querySelector(`[aria-label="${name}"]`)\n'],
  ['two placeholders in an attribute value', UI_TEST, 'container.querySelector(`[aria-label="${a} #${n}"]`)\n'],
  ['a dot between placeholders in an attribute value', UI_TEST, 'container.querySelector(`[data-v="${a}.${b}"]`)\n'],
  ['closest by role', UI_TEST, "button.closest('[role=\"group\"]')\n"],
  ['another attribute', UI_TEST, "button.getAttribute('aria-pressed')\n"],
  ['a lookup by role', UI_TEST, "within(container).getByRole('button', { name: 'Add note' })\n"],
  ['classList in a test that is not a UI test', TEST, "sheet.classList.add('open')\n"],

  ['new Date() in lib/', LIB, now, CLOCK],
  ['new Date() in a TypeScript lib/ file', 'src/lib/sample.ts', 'export const now = (): Date => new Date()\n', CLOCK],
  ['new Date() in a TypeScript test', 'src/lib/sample.test.ts', 'export const now = (): Date => new Date()\n'],
  ['a Date built from an argument or from parts', LIB, 'export const at = ms => new Date(ms)\nexport const u = new Date(2020, 0, 1)\n'],
  ['new Date() in dates.ts', 'src/lib/dates.ts', now],
  ['new Date() in format.ts', 'src/lib/format.ts', now],
  ['new Date() in a test', TEST, now],
  ['new Date() in the store', 'src/store/sample.js', now],
  ['the shared patterns in lib/ beside the clock', LIB, `${utcKey}export const b = d => new Date(d)\nexport const c = () => useStore()\nexport const e = () => useStore(s => [s.a])\n${now}`, UTC, DAY, SLICE, FRESH, CLOCK],

  ['toISOString().slice for a day key', LIB, utcKey, UTC],
  ['new Date(w.d) on a day', LIB, 'export const t = w => new Date(w.d).getTime()\n', DAY],
  ['new Date(d) on a day', LIB, 'export const t = d => new Date(d).getTime()\n', DAY],
  ['a day read with parseDay', LIB, "import { parseDay } from './dates.js'\nexport const t = d => parseDay(d)\n"],
  ['a day key padded by hand', SHEET, "export const k = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0')\n", PAD, PAD],
  ['a month key padded by hand', LIB, "export const k = (y, m) => `${y}-${String(m).padStart(2, '0')}`\n", PAD],
  ['padding in dates.ts', 'src/lib/dates.ts', pad],
  ['padding in format.ts', 'src/lib/format.ts', pad],
  ['a UTC day key in plans/scenarios.js', 'src/lib/plans/scenarios.js', utcKey],
  ['a UTC day key in another plans/ file', 'src/lib/plans/sample.js', utcKey, UTC],

  ...[
    ['LB_TO_KG', 'const k = x * LB_TO_KG\n', 'units'],
    ['the 2.2046 literal', 'const k = x * 2.2046\n', 'units'],
    ['the 0.4535 literal', 'const k = x * 0.4535\n', 'units'],
    ['one-decimal rounding', 'const r = Math.round(x * 10) / 10\n', 'units'],
    ['the Monday-first weekday', 'const d = (new Date().getDay() + 6) % 7\n', 'dates'],
  ].flatMap(([name, code, owner]) => /** @type {[string, string, string, ...string[]][]} */ ([
    [`${name} outside its owner`, VIEW, code, owner === 'units' ? UNITS : DATES],
    [`${name} inside its owner`, `src/lib/${owner}.ts`, code],
  ])),
  ['a pounds factor in TypeScript', 'src/platform/sample.ts', 'export const k = (x: number) => x * 2.2046\n', UNITS],
  ["a fallback to 'kg'", VIEW, "const u = unit || 'kg'\n", 'profileUnit'],
  ["a fallback to 'kg' in units.ts", 'src/lib/units.ts', "const u = unit || 'kg'\n"],
  ['a plain modulo 7', VIEW, 'const r = padded.length % 7\n'],
  ['a % 60 duration in a view', VIEW, modulo, 'lib/format.ts or lib/dates.ts'],
  ['a % 60 duration in format.ts', 'src/lib/format.ts', modulo],
  ['a % 60 duration in dates.ts', 'src/lib/dates.ts', modulo],

  ['a new locked sheet', VIEW, lockedSheet, LOCK],
  ['a sheet locked by a condition', SHEET, 'useUI.getState().openSheet(render, { locked: !!required })\n', LOCK],
  ['a sheet locked after it opens', VIEW, 'const sheet = openSheet(render)\nsheet.lock(true)\n', LOCK],
  ['the finish summary locking its sheet', 'src/sheets/session.tsx', lockedSheet],
  ['a sheet that says it is not locked', VIEW, 'openSheet(render, { locked: false })\n'],
  ['a sheet with no locked option', VIEW, "openSheet(render, { label: t('Edit set') })\n"],
  ['a second Epley', LIB, 'export const e = (w, r) => w * (1 + r / 30)\n', 'do not rewrite Epley'],
  ['Epley in onerm.ts', 'src/lib/onerm.ts', 'export const e = (w, r) => w * (1 + r / 30)\n'],
  ['an ampersand in copy', VIEW, "t('Sets & reps')\n", COPY],
  ['three dots in copy', VIEW, "t('Loading...')\n", COPY],
  ['an ellipsis and "and" in copy', VIEW, "t('Search sets and reps…')\n"],
  ['an ampersand in a t() argument', VIEW, "t('{0} sets', a && b)\n"],
  ['git without cwd in a test', TEST, "execFileSync('git', ['ls-files'])\n", 'Pass cwd'],
  ['git with cwd in a test', TEST, "execFileSync('git', ['ls-files'], { cwd: root })\n"],
  ['git that can write, without env, in a test', TEST, "execFileSync('git', ['init'], { cwd: dir })\n", 'Pass an env without the GIT_* variables'],
  ['git that can write, with the hook env, in a test', TEST, "execFileSync('git', ['init'], { cwd: dir, env: process.env })\n", 'Pass an env without the GIT_* variables'],
  ['git in one string, without env, in a test', TEST, "execSync('git init', { cwd: dir })\n", 'Pass an env without the GIT_* variables'],
  ['git that can write, with a clean env, in a test', TEST, "execFileSync('git', args, { cwd: dir, env })\n"],
  ['parseFloat in the app', VIEW, 'const n = parseFloat(text)\n', PARSE],
  ['Number.parseInt in the app', VIEW, 'const n = Number.parseInt(text)\n', PARSE],
  ['parseFloat in a test', TEST, 'const n = parseFloat(text)\n'],
  ['a command whose result is dropped', VIEW, 'act({ type: 1 })\n', 'A command can be refused'],
  ['an arrow that returns a command to an event', VIEW, 'const tap = () => s.actProfile({ type: 1 })\n', 'A command can be refused'],
  ['a command whose result is read', VIEW, 'const { ok } = act({ type: 1 })\n'],
]

const component = (/** @type {string} */ hooks, /** @type {string} */ body) => `import { ${hooks} } from 'react'\nexport function Sample({ a, b, p }: { a: number; b: number; p: { x: number } }) {\n${body}\n}\n`
/** @type {[rule: string, code: string, ...others: string[]][]} */
const REACT_CASES = [
  ['set-state-in-effect', component('useEffect, useState', 'const [s, set] = useState(0)\nuseEffect(() => { set(1) }, [])\nreturn <p>{s}</p>')],
  ['no-deriving-state-in-effects', component('useEffect, useState', 'const [s, set] = useState(0)\nuseEffect(() => { set(a + b) }, [a, b])\nreturn <p>{s}</p>'), 'set-state-in-effect'],
  ['set-state-in-render', component('useState', 'const [s, set] = useState(0)\nset(a)\nreturn <p>{s}</p>')],
  ['immutability', component('useState', 'p.x = 2\nreturn <p>{p.x}</p>')],
  ['preserve-manual-memoization', "import { useCallback, useState } from 'react'\nexport function useSample(n: number) {\n  const list: number[] = []\n  useState(0)\n  list.push(n)\n  return useCallback(() => [list], [list])\n}\n"],
  ['globals', 'let g = 0\nexport function Sample() {\n  g = 1\n  return <p>{g}</p>\n}\n'],
  ['static-components', 'export function Sample() {\n  const Inner = () => <b />\n  return <Inner />\n}\n'],
  ['purity', 'export function Sample() {\n  return <p>{Math.random()}</p>\n}\n'],
  ['refs', component('useRef', 'const r = useRef(0)\nreturn <p>{r.current}</p>')],
  ['memo-dependencies', component('useMemo', 'const m = useMemo(() => ({ v: a + b }), [a])\nreturn <p>{m.v}</p>')],
]

const PLAIN = 'export const a = 1\n'
/** @type {[name: string, code: string, flagged: boolean, path?: string][]} */
const COMMENT_CASES = [
  ['a line comment', `// plain prose\n${PLAIN}`, true],
  ['a block comment', `/* plain prose */\n${PLAIN}`, true],
  ['a line comment in TypeScript', '// plain prose\nexport const a: number = 1\n', true, 'src/lib/sample.ts'],
  ['a line comment in a test', `// plain prose\n${PLAIN}`, true, TEST],
  ['a JSDoc block with a sentence', '/**\n * Doubles x.\n * @param {number} x\n */\nexport const f = x => x * 2\n', true],
  ['a JSDoc tag with a description', '/** @param {number} x - the input */\nexport const f = x => x\n', true],
  ['prose that starts with eslint', `// eslint is gone\n${PLAIN}`, true],
  ['a JSDoc type', `/** @type {number} */\n${PLAIN}`, false],
  ['a JSDoc typedef', `/** @typedef {{ a: number }} Q */\n${PLAIN}`, false],
  ['JSDoc params with no prose', '/**\n * @param {string} x\n * @param {number} [n=[]]\n * @returns {number}\n */\nexport const f = x => x\n', false],
  ['a JSDoc template', '/** @template {Q} K @param {K} k */\nexport const c = k => k\n', false],
  ['a Vitest directive', `// @vitest-environment happy-dom\n${PLAIN}`, false],
]

/** @type {[name: string, path: string, code: string, flagged: boolean][]} */
const GLOBAL_CASES = [
  ...['__dirname', '__filename', 'require'].map(name => /** @type {[string, string, string, boolean]} */ ([`a bare ${name} in a test`, UI_TEST, `export const d = ${name}\n`, true])),
  ['a bare __dirname in the test harness', HARNESS, 'export const d = __dirname\n', true],
  ['import.meta.dirname in a test', UI_TEST, 'export const d = import.meta.dirname\n', false],
]

const SOURCES = [
  ...PATTERN_CASES.map(([, path, code]) => ({ path, code })),
  ...REACT_CASES.map(([, code]) => ({ path: 'src/views/sample.tsx', code })),
  ...COMMENT_CASES.map(([, code, , path = LIB]) => ({ path, code })),
  ...GLOBAL_CASES.map(([, path, code]) => ({ path, code })),
]

/** @typedef {{ rule: string, message: string }} Hit */
/** @type {Map<string, Hit[]>} */
const found = new Map()
/** @type {string[]} */
const roots = []

/**
 * @param {string} cwd
 * @returns {Promise<{ filename: string, code: string, message: string }[]>}
 */
function run(cwd) {
  return new Promise((done, fail) => {
    execFile(process.execPath, [oxlint, '-c', CONFIG, '-f', 'json', 'src'], { cwd, encoding: 'utf8', maxBuffer: 16 * 1024 * 1024 }, (_error, stdout, stderr) => {
      try { done(JSON.parse(stdout).diagnostics) } catch { fail(new Error(stdout + stderr)) }
    })
  })
}

/** @param {{ path: string, code: string }} source */
const idOf = ({ path, code }) => `${path}\n${code}`

/** @returns {Promise<void>} */
async function lintAll() {
  /** @type {Map<string, string>[]} */
  const batches = []
  SOURCES.forEach((source, i) => {
    const file = source.path.replace('sample', `sample${i}`)
    let batch = batches.find(b => !b.has(file))
    if (!batch) batches.push(batch = new Map())
    batch.set(file, idOf(source))
  })
  await Promise.all(batches.map(async batch => {
    const root = mkdtempSync(join(tmpdir(), 'lint-patterns-'))
    roots.push(root)
    cpSync(join(frontend, CONFIG), join(root, CONFIG))
    cpSync(join(frontend, 'lint-rules'), join(root, 'lint-rules'), { recursive: true })
    for (const [file, id] of batch) {
      mkdirSync(dirname(join(root, file)), { recursive: true })
      writeFileSync(join(root, file), id.slice(id.indexOf('\n') + 1))
      found.set(id, [])
    }
    for (const d of await run(root)) {
      const hits = found.get(batch.get(d.filename) ?? '')
      if (!hits || !d.code) throw new Error(`unexpected oxlint report: ${d.filename}: ${d.message}`)
      hits.push({ rule: d.code, message: d.message })
    }
  }))
}

/**
 * @param {string} path
 * @param {string} code
 */
function hitsFor(path, code) {
  const hits = found.get(idOf({ path, code }))
  if (!hits) throw new Error(`${path} was not linted`)
  return hits
}

/**
 * @param {string} path
 * @param {string} code
 */
const messagesFor = (path, code) => hitsFor(path, code).filter(h => h.rule === 'sky(patterns)').map(h => h.message)

describe('the patterns config (ADR 0034)', () => {
  beforeAll(lintAll, 60000)
  afterAll(() => { for (const root of roots) rmSync(root, { recursive: true, force: true }) })

  describe('sky/patterns', () => {
    it.each(PATTERN_CASES.filter(c => c.length > 3))('fails %s', (_name, path, code, ...expected) => {
      const messages = messagesFor(path, code)
      expect(messages).toHaveLength(expected.length)
      for (const part of new Set(expected)) {
        expect(messages.filter(m => m.includes(part)), part).toHaveLength(expected.filter(e => e === part).length)
      }
    })

    it.each(PATTERN_CASES.filter(c => c.length === 3))('passes %s', (_name, path, code) => {
      expect(messagesFor(path, code)).toEqual([])
    })

    it('has a failing case for every message in the table', () => {
      const seen = new Set(PATTERN_CASES.flatMap(([, path, code]) => messagesFor(path, code)))
      expect(PATTERNS.flatMap(g => g.selectors).map(s => s.message).filter(m => !seen.has(m))).toEqual([])
    })
  })

  describe('React Compiler rules', () => {
    it.each(REACT_CASES)('fails %s', (rule, code, ...others) => {
      const rules = hitsFor('src/views/sample.tsx', code).map(h => h.rule)
      expect(rules.toSorted()).toEqual([rule, ...others].map(r => `react(${r})`).toSorted())
    })

    it('has a failing case for every React rule in the config', () => {
      const { rules } = JSON.parse(readFileSync(join(frontend, CONFIG), 'utf8'))
      const configured = Object.keys(rules).filter(r => r.startsWith('react/')).map(r => r.slice('react/'.length))
      expect(REACT_CASES.map(([rule]) => rule).toSorted()).toEqual(configured.toSorted())
    })
  })

  describe('sky/no-comments', () => {
    it.each(COMMENT_CASES)('%s', (_name, code, flagged, path = LIB) => {
      expect(hitsFor(path, code).filter(h => h.rule === 'sky(no-comments)')).toHaveLength(flagged ? 1 : 0)
    })
  })

  describe('CommonJS globals in tests', () => {
    it.each(GLOBAL_CASES)('%s', (_name, path, code, flagged) => {
      const hits = hitsFor(path, code).filter(h => h.rule === 'eslint(no-restricted-globals)')
      expect(hits).toHaveLength(flagged ? 1 : 0)
      expect(hits.every(h => h.message.includes('is CommonJS'))).toBe(true)
    })
  })
})
