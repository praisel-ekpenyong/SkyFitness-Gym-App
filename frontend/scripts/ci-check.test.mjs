import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { expect, it } from 'vitest'

const root = resolve(import.meta.dirname, '..', '..')

it('npm run check runs every step CI runs; add a new step to both', () => {
  const workflow = readFileSync(resolve(root, '.github/workflows/test.yml'), 'utf8')
  const steps = [...workflow.matchAll(/^\s*(?:- )?run: (.+)$/gm)].map(m => m[1].trim()).filter(run => run !== 'npm ci')
  const { scripts } = JSON.parse(readFileSync(resolve(root, 'frontend/package.json'), 'utf8'))
  expect(scripts.check.split(' && ')).toEqual(steps)
})
