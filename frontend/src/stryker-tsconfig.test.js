import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const frontendDir = resolve(import.meta.dirname, '..')
const hardStop = '#468 hard stop: this violates the Stryker TypeScript 7 workaround from #468 and requires an explicit #468 revisit, not a routine test update'

describe('Stryker TypeScript 7 workaround guardrail', () => {
  it('keeps tsconfig.json free of top-level extends and references', () => {
    const tsconfig = JSON.parse(readFileSync(resolve(frontendDir, 'tsconfig.json'), 'utf-8'))
    expect('extends' in tsconfig, `frontend/tsconfig.json gained a top-level "extends" key: ${hardStop}`).toBe(false)
    expect('references' in tsconfig, `frontend/tsconfig.json gained a top-level "references" key: ${hardStop}`).toBe(false)
  })

  it('keeps stryker/no-tsconfig.json missing', () => {
    expect(existsSync(resolve(frontendDir, 'stryker', 'no-tsconfig.json')), `frontend/stryker/no-tsconfig.json now exists: ${hardStop}`).toBe(false)
  })

  it('keeps tsconfigFile pointed at the missing file in stryker/base.mjs', () => {
    expect(readFileSync(resolve(frontendDir, 'stryker', 'base.mjs'), 'utf-8'), `frontend/stryker/base.mjs no longer sets tsconfigFile to 'stryker/no-tsconfig.json': ${hardStop}`).toMatch(/tsconfigFile:\s*['"]stryker\/no-tsconfig\.json['"]/)
  })
})
