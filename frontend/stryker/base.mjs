import { globSync } from 'node:fs'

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
  'src/stryker-tsconfig.test.js',
])

const testFiles = (pattern) =>
  globSync(pattern).map((f) => f.replaceAll('\\', '/')).filter((f) => !SCANNERS.has(f)).toSorted()

export const ALL_TESTS = () => testFiles('src/**/*.test.{js,jsx,ts,tsx}')
export const LIB_TESTS = () => testFiles('src/lib/**/*.test.{js,ts}')

export const NEVER_MUTATE = [
  '!src/**/*.test.{js,jsx,ts,tsx}',
  '!src/lib/exercises-data.js',
  '!src/lib/body-paths.js',
  '!src/test/**',
  '!src/main.tsx',
  '!src/docs-paths.js',
]

export function layer(name, mutate, tests = ALL_TESTS()) {
  return {
    testRunner: 'vitest',
    plugins: ['@stryker-mutator/vitest-runner'],
    coverageAnalysis: 'perTest',
    ignoreStatic: true,
    timeoutMS: 30000,
    concurrency: 2,
    incremental: true,
    incrementalFile: `.stryker/${name}/incremental.json`,
    reporters: ['clear-text', 'progress', 'html', 'json'],
    htmlReporter: { fileName: `.stryker/${name}/report.html` },
    jsonReporter: { fileName: `.stryker/${name}/report.json` },
    tempDirName: `.stryker-tmp-${name}`,
    tsconfigFile: 'stryker/no-tsconfig.json',
    testFiles: tests,
    mutate: [...mutate, ...NEVER_MUTATE],
  }
}
