import { ESLint } from 'eslint'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const eslint = new ESLint({ cwd: root })

async function messages(code) {
  const [r] = await eslint.lintText(code, { filePath: join(root, 'src/fixture.jsx') })
  return r.messages.filter(m => m.ruleId === 'no-restricted-syntax')
}

describe('store selector and write rules', { timeout: 30000 }, () => {
  it.each([
    ['useStore()', 'const { S } = useStore()'],
    ['useUI()', 'const { closeSheet } = useUI()'],
    ['an object returned from a selector', 'const a = useStore(s => ({ x: s.S.x }))'],
    ['an array returned from a selector', 'const a = useStore(s => [s.S.x])'],
    ['a fallback [] in a selector', 'const a = useStore(s => s.S.active || [])'],
    ['a fallback {} in a selector', 'const a = useUI(s => s.map ?? {})'],
    ['a direct write to s.active', 'edit(s => { s.active = null })'],
    ['a direct write to s.routines', 'edit(s => { s.routines = [] })'],
    ['a write through another draft name', 'edit(S => { S.active = null })'],
    ['a computed write', "edit(s => { s['active'] = null })"],
    ['a write through the state slice', 'edit(s => { s.S.active = null })'],
  ])('fails %s', async (_name, code) => {
    expect(await messages(code)).toHaveLength(1)
  })

  it.each([
    ['a slice', 'const u = useStore(s => s.S.unit)'],
    ['an action', 'const { } = 0; const f = useStore(s => s.actProfile)'],
    ['a hoisted fallback', 'const E = []; const a = useStore(s => s.S.list || E)'],
  ])('passes %s', async (_name, code) => {
    expect(await messages(code)).toHaveLength(0)
  })
})

describe('the test helpers stay in tests', { timeout: 30000 }, () => {
  async function hits(code, path) {
    const [r] = await eslint.lintText(code, { filePath: join(root, path) })
    return r.messages.filter(m => m.ruleId === 'no-restricted-syntax' && /src\/test\//.test(m.message))
  }

  it.each([
    ['src/fixture.jsx', "import { seedProfile } from './test/seed-profile.js'"],
    ['src/views/Fixture.jsx', "import { seedProfile } from '../test/seed-profile.js'"],
    ['src/lib/fixture.ts', "export { seedProfile } from '../test/seed-profile.js'"],
    ['src/store/fixture.js', "export * from '../test/seed-profile.js'"],
    ['src/sheets/fixture.jsx', "export const load = () => import('../test/seed-profile.js')"],
  ])('fails %s with %s', async (path, code) => {
    expect(await hits(code, path)).toHaveLength(1)
  })

  it('lets a test import them', async () => {
    expect(await hits("import { seedProfile } from '../test/seed-profile.js'", 'src/views/Fixture.test.jsx')).toEqual([])
  })
})
