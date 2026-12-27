import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..', '..')

const workflow = readFileSync(resolve(root, '.github/workflows/test.yml'), 'utf8')
const stepsOf = job => {
  const body = workflow.split(/^ {2}(?=[\w-]+:$)/m).find(part => part.startsWith(`${job}:\n`))
  return [...body.matchAll(/^\s*(?:- )?run: (.+)$/gm)].map(m => m[1].trim()).filter(run => run !== 'npm ci')
}

it('npm run check runs every step the CI job `test` runs; add a new step to both', () => {
  const { scripts } = JSON.parse(readFileSync(resolve(root, 'frontend/package.json'), 'utf8'))
  expect(scripts.check.split(' && ')).toEqual(stepsOf('test'))
})

it('the CI job `journeys` runs every browser journey with the command a developer runs', () => {
  expect(stepsOf('journeys')).toEqual(['npm run verify -- all'])
})
