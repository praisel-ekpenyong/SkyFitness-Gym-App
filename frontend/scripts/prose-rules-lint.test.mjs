import { ESLint } from 'eslint'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const eslint = new ESLint({ cwd: root })
const VIEW = 'src/views/sample.jsx'
const LIB = 'src/lib/sample.js'
const TEST = 'src/sample.test.js'

async function hits(code, file) {
  const [r] = await eslint.lintText(code, { filePath: join(root, file) })
  return r.messages.filter(m => m.ruleId === 'no-restricted-syntax').length
}

describe('rules that used to be prose', { timeout: 30000 }, () => {
  it.each([
    ['a view replacing the Training log', 's.workouts = []\n', VIEW],
    ['a view pushing a Workout', 's.workouts.push(w)\n', VIEW],
    ['a new lib/ module replacing the Training log', 's.workouts = [...s.workouts, w]\n', LIB],
    ['a new lib/ module pushing a Workout', 's.workouts.push(w)\n', LIB],
    ['the store writing the Training log by computed key', "s['workouts'] = []\n", 'src/store/sample.js'],
    ['a new locked sheet', "openSheet(render, { kind: 'full', locked: true })\n", VIEW],
    ['a sheet locked by a condition', 'useUI.getState().openSheet(render, { locked: !!required })\n', 'src/sheets/sample.jsx'],
    ['a sheet locked after it opens', 'const sheet = openSheet(render)\nsheet.lock(true)\n', VIEW],
    ['a second Epley', 'export const e = (w, r) => w * (1 + r / 30)\n', LIB],
    ['an ampersand in copy', "t('Sets & reps')\n", VIEW],
    ['three dots in copy', "t('Loading...')\n", VIEW],
    ['git without cwd in a test', "execFileSync('git', ['ls-files'])\n", TEST],
  ])('fails %s', async (_name, code, file) => {
    expect(await hits(code, file)).toBe(1)
  })

  it.each([
    ['finishing a workout appending to the Training log', 's.workouts.push(w)\n', 'src/lib/active-finish.js'],
    ['lib/ reading the Training log', 'const days = s.workouts.map(w => w.date)\n', LIB],
    ['the finish summary locking its sheet', "openSheet(render, { kind: 'full', locked: true })\n", 'src/sheets/session.jsx'],
    ['a sheet that says it is not locked', 'openSheet(render, { locked: false })\n', VIEW],
    ['a sheet with no locked option', "openSheet(render, { label: t('Edit set') })\n", VIEW],
    ['a view reading the Training log', 'const n = s.workouts.length\n', VIEW],
    ['an ellipsis and "and" in copy', "t('Search sets and reps…')\n", VIEW],
    ['an ampersand in a t() argument', "t('{0} sets', a && b)\n", VIEW],
    ['git with cwd in a test', "execFileSync('git', ['ls-files'], { cwd: root })\n", TEST],
  ])('passes %s', async (_name, code, file) => {
    expect(await hits(code, file)).toBe(0)
  })
})
