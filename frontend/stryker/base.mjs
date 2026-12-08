import { globSync } from 'node:fs'

// Scanner tests read source text, and Stryker instruments the text they check,
// so they fail under mutation. `testFiles` does not support `!` patterns, so
// the list is filtered here.
const SCANNERS = new Set([
  'src/i18n-lint.test.js',
  'src/design-lint.test.js',
  'src/comments.test.js',
  'src/effect-types.test.js',
  'src/catalogue-reads.test.js',
  'src/import-cycles.test.js',
  'src/docs.test.js',
  'src/lib/purity.test.js',
  'src/lib/platform-no-store.test.js',
  'src/lib/profile/no-dom.test.js',
])

const testFiles = (pattern) =>
  globSync(pattern).map((f) => f.replaceAll('\\', '/')).filter((f) => !SCANNERS.has(f)).toSorted()

export const ALL_TESTS = () => testFiles('src/**/*.test.{js,jsx}')
export const LIB_TESTS = () => testFiles('src/lib/**/*.test.js')

// Never mutated, each with its reason.
export const NEVER_MUTATE = [
  '!src/**/*.test.{js,jsx}',
  '!src/lib/exercises-data.js', // generated catalogue data, not logic
  '!src/lib/body-paths.js', // SVG path data, not logic
  '!src/test/**', // test helpers
  '!src/main.jsx', // startup code, no test can observe it
  '!src/docs-paths.js', // only docs.test.js checks it, and that test can't run under Stryker
]

/** One config per layer: `layer('lib', ['src/lib/**\/*.js'], LIB_TESTS())`. */
export function layer(name, mutate, tests = ALL_TESTS()) {
  return {
    testRunner: 'vitest',
    plugins: ['@stryker-mutator/vitest-runner'],
    coverageAnalysis: 'perTest',
    ignoreStatic: true,
    timeoutMS: 30000,
    incremental: true,
    incrementalFile: `.stryker/${name}/incremental.json`,
    reporters: ['clear-text', 'progress', 'html', 'json'],
    htmlReporter: { fileName: `.stryker/${name}/report.html` },
    jsonReporter: { fileName: `.stryker/${name}/report.json` },
    tempDirName: `.stryker-tmp-${name}`,
    // Stryker 10.1.1 calls `ts.parseConfigFileTextToJson`, which TypeScript 7
    // removed. A file that doesn't exist skips that call. Safe because our
    // tsconfig has no `extends` or `references`.
    tsconfigFile: 'stryker/no-tsconfig.json',
    testFiles: tests,
    mutate: [...mutate, ...NEVER_MUTATE],
  }
}
