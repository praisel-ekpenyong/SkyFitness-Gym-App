import globals from 'globals'
import reactHooks from 'eslint-plugin-react-hooks'
import tsParser from '@typescript-eslint/parser'
import { matchesGlob, relative, sep } from 'node:path'
import sky from './eslint-rules/no-comments.mjs'


const importMetaEnv = {
  selector: "MemberExpression[object.type='MetaProperty'][property.name='env']",
  message: 'Read import.meta.env only in lib/env.ts (validateEnv); use env.* instead.',
}
const importMetaEnvExcept = flag => ({
  selector: `${importMetaEnv.selector}:not(MemberExpression[property.name='${flag}'][computed=false] > MemberExpression.object)`,
  message: `Only import.meta.env.${flag} is allowed here. Read any other setting in lib/env.ts (validateEnv).`,
})
const processEnv = {
  selector: "MemberExpression[object.name='process'][property.name='env']",
  message: 'Read process.env only in lib/env.ts (validateEnv); use env.* instead.',
}

const noModulo60 = {
  selector: "BinaryExpression[operator='%'][right.value=60]",
  message: 'Format durations and times through lib/format.ts or lib/dates.ts, not `% 60`.',
}

const noCommonJsShim = {
  selector: 'VariableDeclarator[id.name=/^(__dirname|__filename|require)$/]',
  message: 'Do not shim CommonJS globals. Use import.meta.dirname, import.meta.filename or import.meta.url.',
}

const noKgFallback = {
  selector: "LogicalExpression[right.value='kg']",
  message: "No `|| 'kg'` fallback: read the Profile unit with profileUnit; other units go through lib/units.ts (sanitizeUnit, entryUnit).",
}

const kgLb = 'lib/units.ts (normalizeWeight)'
const LB_SYNTAX = [
  { selector: "Identifier[name='LB_TO_KG']", message: `Convert kg and lb with ${kgLb}, never the factor.` },
  { selector: "Literal[value=2.2046]", message: `Convert kg and lb with ${kgLb}, never the factor.` },
  { selector: "Literal[value=0.4535]", message: `Convert kg and lb with ${kgLb}, never the factor.` },
  {
    selector: "BinaryExpression[operator='/'][right.value=10][left.callee.object.name='Math'][left.callee.property.name='round'][left.arguments.0.operator='*'][left.arguments.0.right.value=10]",
    message: 'Round to one decimal with round1 from lib/units.ts, not Math.round(x * 10) / 10.',
  },
]
const WEEKDAY_SYNTAX = [
  {
    selector: "BinaryExpression[operator='%'][right.value=7][left.type='BinaryExpression'][left.operator='+'][left.right.value=6][left.left.callee.property.name='getDay']",
    message: 'Get the Monday-first weekday from lib/dates.ts (mondayIndexOf), not (getDay() + 6) % 7.',
  },
]

const UTC_SYNTAX = [
  {
    selector: "CallExpression[callee.property.name='slice'][callee.object.callee.property.name='toISOString']",
    message: "toISOString() is UTC: build a day key with todayISO() or isoOf() from lib/dates.ts.",
  },
  {
    selector: "NewExpression[callee.name='Date'][arguments.length=1] > :matches(MemberExpression[property.name='d'], Identifier[name='d'])",
    message: "new Date('YYYY-MM-DD') parses as UTC midnight: use parseDay() from lib/dates.ts (local noon).",
  },
]
const DAY_KEY_SYNTAX = [{
  selector: "CallExpression[callee.property.name='padStart'][arguments.0.value=2][arguments.1.value='0']",
  message: 'Build a day key with todayISO() or isoOf(), and a month key with monthKey(), from lib/dates.ts; never pad by hand.',
}]
const STORE_SYNTAX = [
  {
    selector: 'CallExpression[callee.name=/^use(Store|UI)$/][arguments.length=0]',
    message: 'Subscribe to a slice: useStore(s => s.S.unit), useStore(s => s.actProfile).',
  },
  {
    selector: 'CallExpression[callee.name=/^use(Store|UI)$/] > ArrowFunctionExpression > :matches(ObjectExpression, ArrayExpression, LogicalExpression[right.type=/^(Array|Object)Expression$/])',
    message: 'A selector returns no fresh [] or {}: hoist a const EMPTY or use useShallow.',
  },
]
const CLOCK_SYNTAX = [{
  selector: "NewExpression[callee.name='Date'][arguments.length=0]",
  message: 'lib/ takes the clock as an argument; new Date() reads it. Read the clock at the edge.',
}]
const DIRECT_PROTECTED_WRITE = [
  {
    selector: "AssignmentExpression[left.type='MemberExpression'][left.property.name=/^(active|routines|workouts)$/]",
    message: 'Only lib/ and store/ assign .active, .routines or .workouts; call a named store entry point instead.',
  },
  {
    selector: "AssignmentExpression[left.type='MemberExpression'][left.computed=true][left.property.value=/^(active|routines|workouts)$/]",
    message: 'Only lib/ and store/ assign .active, .routines or .workouts; call a named store entry point instead.',
  },
  {
    selector: "CallExpression[callee.property.name=/^(push|pop|shift|unshift|splice)$/][callee.object.type='MemberExpression'][callee.object.property.name=/^(routines|workouts)$/]",
    message: 'Only lib/ and store/ change .routines or .workouts; call a named store entry point instead.',
  },
]
const LOG_WRITER_MESSAGE = 'Finish or import a Workout through lib/active-finish.ts or lib/import-csv.ts. A new writer must keep each custom exercise\'s muscleSnapshot; then list the file in LOG_WRITERS.'
const LOG_WRITERS = [
  'src/lib/active-finish.ts',
  'src/lib/import-csv.ts',
  'src/lib/profile/admit.ts',
  'src/lib/profile/normalize.ts',
  'src/lib/profile/upgrades.ts',
  'src/lib/profile/workouts.ts',
]
const LOG_WRITE = [
  { selector: "AssignmentExpression[left.type='MemberExpression'][left.property.name='workouts']", message: LOG_WRITER_MESSAGE },
  { selector: "AssignmentExpression[left.type='MemberExpression'][left.computed=true][left.property.value='workouts']", message: LOG_WRITER_MESSAGE },
  {
    selector: "CallExpression[callee.property.name=/^(push|pop|shift|unshift|splice)$/][callee.object.type='MemberExpression'][callee.object.property.name='workouts']",
    message: LOG_WRITER_MESSAGE,
  },
]
const LOCKED_SHEET_MESSAGE = 'A sheet closes by drag, backdrop and Escape: do not lock it. If it must hold the lifter, list its file in LOCKED_SHEETS.'
const LOCKED_SHEETS = ['src/sheets/bodyweight.tsx', 'src/sheets/import.tsx', 'src/sheets/session.tsx']
const LOCKED_SHEET = [
  {
    selector: "CallExpression:matches([callee.name='openSheet'], [callee.property.name='openSheet']) > ObjectExpression > Property[key.name='locked']:not([value.value=false])",
    message: LOCKED_SHEET_MESSAGE,
  },
  { selector: "CallExpression[callee.property.name='lock']", message: LOCKED_SHEET_MESSAGE },
]
const NUMBER_TEXT_SYNTAX = [{
  selector: "CallExpression:matches([callee.name=/^parse(Float|Int)$/], [callee.object.name='Number'][callee.property.name=/^parse(Float|Int)$/])",
  message: 'parseFloat and parseInt take whatever a value starts with ("8-10" is 8). Read typed or stored text with readDecimal or readAmount from lib/read-number.ts, and a rating with readEffort.',
}]
const COMMAND_CALL = '[callee.name=/^act(Profile|Routine)?$/]'
const COMMAND_METHOD = '[callee.property.name=/^act(Profile|Routine)?$/]'
const DROPPED_RESULT_SYNTAX = [{
  selector: `:matches(ExpressionStatement > CallExpression, ArrowFunctionExpression > CallExpression.body):matches(${COMMAND_CALL}, ${COMMAND_METHOD})`,
  message: 'A command can be refused. Wrap it in reportRefusal (components/refusal.ts) or read its ok and tell the lifter.',
}]
const EPLEY_SYNTAX = [{
  selector: "BinaryExpression[operator='/'][right.value=30]",
  message: 'Estimate a 1RM with estimate1RM or cappedEpley1RM from lib/onerm.ts; do not rewrite Epley.',
}]
const COPY_SYNTAX = [{
  selector: "CallExpression[callee.name='t'] > Literal.arguments:first-child[value=/&|\\.\\.\\./]",
  message: 'Lifter-facing copy says "and", never "&", and uses "…", never "...".',
}]
const GIT_CWD_SYNTAX = [{
  selector: "CallExpression[callee.name=/^(exec|execFile|spawn)(Sync)?$/][arguments.0.value=/^git\\b/]:not(:has(Property[key.name='cwd']))",
  message: 'Pass cwd: the pre-commit hook sets GIT_DIR, so git reads the working directory as the top and prints other paths.',
}]

const noOwnModuleMock = {
  selector: "CallExpression[callee.object.name='vi'][callee.property.name=/^(mock|doMock)$/][arguments.0.value=/^\\.(?!.*platform\\x2F)/]",
  message: 'Do not vi.mock our own modules; mock only the boundary (platform/, localStorage, Capacitor).',
}
const noTestSnapshots = {
  selector: 'CallExpression[callee.property.name=/^(toMatch(Inline|File)?|toThrowErrorMatching(Inline)?)Snapshot$/]',
  message: 'Do not use snapshot tests; assert observable behaviour instead.',
}
const noActiveInternalImports = {
  selector: ':matches(ImportDeclaration, ImportExpression)[source.value=/^\\..*active-(act|finish|session|sets|toggle)(\\.[jt]s)?$/]',
  message: 'Import act and activeWorkoutView from lib/active-workout.ts, not lib/active-* internals.',
}

const NO_TEST_HELPERS = [{
  selector: ':matches(ImportDeclaration, ImportExpression, ExportNamedDeclaration, ExportAllDeclaration)[source.value=/^\\.(.*\\x2F)?test\\x2F/]',
  message: 'src/test/ is for tests only. App code changes the Profile through act, actRoutine or actProfile.',
}]

const UI_TEST_QUERY_MESSAGE = 'Find elements by role, label or text, not by CSS class or id. Give the control an aria-label or role in the component first.'
const UI_TEST_CLASS_MESSAGE = 'Do not assert on a CSS class. Assert what the lifter sees; a state shown only by a class gets the reason in the assertion message.'
const DOM_QUERY = 'CallExpression[callee.property.name=/^(querySelector(All)?|closest|matches)$/]'
const CLASS_OR_ID = '/^(?:[^\\[]|\\[[^\\]]*\\])*?(?:[.#][\\w-]|\\[(?:class|id)\\b)/'
const PLACEHOLDER_CLASS_OR_ID = '/^(?:[^\\[]|\\[[^\\]]*\\])*?[.#]$/'
const OPEN_ATTRIBUTE = '/\\[[^\\]]*$/'
const TEMPLATE_QUERY = `${DOM_QUERY} > TemplateLiteral.arguments:first-child`
const noCssQueryInUiTests = [
  { selector: `${DOM_QUERY}[arguments.0.value=${CLASS_OR_ID}]`, message: UI_TEST_QUERY_MESSAGE },
  { selector: `${TEMPLATE_QUERY} > TemplateElement[value.raw=${CLASS_OR_ID}]`, message: UI_TEST_QUERY_MESSAGE },
  {
    selector: `${TEMPLATE_QUERY}:not(:has(> TemplateElement[value.raw=${OPEN_ATTRIBUTE}])) > TemplateElement[value.raw=${PLACEHOLDER_CLASS_OR_ID}]:not([value.raw=${CLASS_OR_ID}])`,
    message: UI_TEST_QUERY_MESSAGE,
  },
  { selector: "CallExpression[callee.property.name='getAttribute'][arguments.0.value='class']", message: UI_TEST_CLASS_MESSAGE },
  { selector: "CallExpression[callee.property.name='toHaveClass']", message: UI_TEST_CLASS_MESSAGE },
  { selector: 'MemberExpression[property.name=/^(classList|className)$/]', message: UI_TEST_CLASS_MESSAGE },
]

const TESTS = ['**/*.test.*', '**/*.spec.*', 'src/test/**']
const SOURCE = '**/*.{js,jsx,mjs,ts,tsx}'
const SRC = 'src/**/*.{js,jsx,mjs,ts,tsx}'

const restrictedSyntax = [
  { selectors: [noCommonJsShim] },
  { selectors: UTC_SYNTAX, exempt: ['src/lib/plans/scenarios.js'] },
  { selectors: STORE_SYNTAX },
  { selectors: DIRECT_PROTECTED_WRITE, files: [SRC], exempt: ['src/lib/**', 'src/store/**', ...TESTS] },
  { selectors: LOG_WRITE, files: ['src/lib/**', 'src/store/**'], exempt: [...LOG_WRITERS, ...TESTS] },
  { selectors: LOCKED_SHEET, files: [SRC], exempt: [...LOCKED_SHEETS, ...TESTS] },
  { selectors: DAY_KEY_SYNTAX, files: [SRC], exempt: ['src/lib/dates.ts', 'src/lib/format.ts', ...TESTS] },
  { selectors: EPLEY_SYNTAX, files: [SRC], exempt: ['src/lib/onerm.ts', ...TESTS] },
  { selectors: NUMBER_TEXT_SYNTAX, files: [SRC], exempt: TESTS },
  { selectors: DROPPED_RESULT_SYNTAX, files: [SRC], exempt: ['src/lib/**', 'src/store/**', ...TESTS] },
  { selectors: COPY_SYNTAX, files: [SRC], exempt: TESTS },
  { selectors: GIT_CWD_SYNTAX, files: TESTS },
  { selectors: NO_TEST_HELPERS, files: [SRC], exempt: TESTS },
  { selectors: LB_SYNTAX, exempt: ['src/lib/units.ts', 'src/lib/units.test.js'] },
  { selectors: WEEKDAY_SYNTAX, exempt: ['src/lib/dates.ts', 'src/lib/dates.test.js'] },
  { selectors: CLOCK_SYNTAX, files: ['src/lib/**/*.{js,ts}'], exempt: ['src/lib/format.ts', 'src/lib/dates.ts', ...TESTS] },
  { selectors: [noModulo60], files: [SRC], exempt: ['src/lib/format.ts', 'src/lib/dates.ts'] },
  { selectors: [noKgFallback], files: [SRC], exempt: ['src/lib/units.ts'] },
  { selectors: [importMetaEnv], files: [SRC], exempt: ['src/lib/env.ts', ...TESTS, 'src/store/useStore.ts', 'src/components/Modals.tsx'] },
  { selectors: [importMetaEnvExcept('MODE')], files: ['src/store/useStore.ts'] },
  { selectors: [importMetaEnvExcept('DEV')], files: ['src/components/Modals.tsx'] },
  { selectors: [processEnv], files: [SRC], exempt: ['src/lib/env.ts', ...TESTS] },
  { selectors: [noOwnModuleMock, noTestSnapshots, noActiveInternalImports], files: TESTS },
  { selectors: noCssQueryInUiTests, files: ['src/**/*.test.{jsx,tsx}'] },
]

function selectorsWhere(matches) {
  return restrictedSyntax
    .filter(({ files, exempt = [] }) => (!files || files.some(matches)) && !exempt.some(matches))
    .flatMap(r => r.selectors)
}
function restrictedSyntaxBlocks() {
  const all = restrictedSyntax.flatMap(r => r.selectors)
  const keyOf = list => list.map(s => all.indexOf(s)).join()
  const listOf = rel => selectorsWhere(p => matchesGlob(rel, p))
  const patterns = [...new Set(restrictedSyntax.flatMap(({ files = [], exempt = [] }) => [...files, ...exempt]))]
  const globs = patterns.filter(p => /[*?[{]/.test(p))
  const lists = patterns.filter(p => !globs.includes(p)).map(listOf)
  for (let bits = 0; bits < 2 ** globs.length; bits++) {
    lists.push(selectorsWhere(p => globs.includes(p) && (bits >> globs.indexOf(p)) & 1))
  }
  const blocks = new Map(lists.map(list => [keyOf(list), list]))
  const fileKeys = new Map()
  const fileKey = filePath => {
    if (!fileKeys.has(filePath)) {
      const rel = relative(import.meta.dirname, filePath).split(sep).join('/')
      const key = matchesGlob(rel, SOURCE) ? keyOf(listOf(rel)) : null
      if (key !== null && !blocks.has(key)) throw new Error(`eslint.config.js: no no-restricted-syntax block for ${rel}`)
      fileKeys.set(filePath, key)
    }
    return fileKeys.get(filePath)
  }
  return [...blocks].map(([key, list]) => ({
    files: [filePath => fileKey(filePath) === key],
    rules: { 'no-restricted-syntax': ['error', ...list] },
  }))
}

export default [
  { ignores: ['dist/', 'android/', 'ios/', 'public/', 'coverage/', 'scripts/fixtures/eslint-selectors/**', 'scripts/fixtures/ts-comments/**'] },
  { linterOptions: { noInlineConfig: true } },
  {
    files: [SOURCE],
    languageOptions: {
      ecmaVersion: 'latest',
      sourceType: 'module',
      parserOptions: { ecmaFeatures: { jsx: true } },
      globals: { ...globals.browser, ...globals.node, __APP_VERSION__: 'readonly' },
    },
    plugins: { 'react-hooks': reactHooks },
    rules: {
      'react-hooks/set-state-in-effect': 'error',
      'react-hooks/no-deriving-state-in-effects': 'error',
      'react-hooks/set-state-in-render': 'error',
      'react-hooks/immutability': 'error',
      'react-hooks/preserve-manual-memoization': 'error',
      'react-hooks/globals': 'error',
      'react-hooks/static-components': 'error',
      'react-hooks/purity': 'error',
      'react-hooks/refs': 'error',
      'react-hooks/memo-dependencies': 'error',
    },
  },
  { files: ['**/*.{ts,tsx}'], languageOptions: { parser: tsParser } },
  {
    files: TESTS,
    rules: {
      'no-restricted-globals': ['error', ...['__dirname', '__filename', 'require'].map(name => ({
        name,
        message: `${name} is CommonJS. Sky is ESM: use import.meta.dirname, import.meta.filename or import.meta.url.`,
      }))],
    },
  },
  {
    files: [SOURCE],
    plugins: { sky },
    rules: { 'sky/no-comments': 'error' },
  },
  ...restrictedSyntaxBlocks(),
]
