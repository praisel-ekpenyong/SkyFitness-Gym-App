import { describe, expect, it } from 'vitest'
import { Linter } from 'eslint'
import sky from '../eslint-rules/no-comments.mjs'

const linter = new Linter({ configType: 'flat' })
const config = [{
  files: ['**/*.js'],
  languageOptions: { ecmaVersion: 'latest', sourceType: 'module' },
  plugins: { sky },
  rules: { 'sky/no-comments': 'error' },
}]

const flagged = code => linter.verify(code, config).filter(m => m.ruleId === 'sky/no-comments').map(m => m.line)

describe('sky/no-comments', () => {
  it('flags a line comment and a block comment', () => {
    expect(flagged('// plain prose\nexport const a = 1\n')).toEqual([1])
    expect(flagged('/* plain prose */\nexport const a = 1\n')).toEqual([1])
  })

  it('flags a JSDoc block that carries prose', () => {
    expect(flagged('/**\n * Doubles x.\n * @param {number} x\n */\nexport const f = x => x * 2\n')).toEqual([1])
    expect(flagged('/** @param {number} x - the input */\nexport const f = x => x\n')).toEqual([1])
  })

  it('exempts type-only JSDoc and tool directives', () => {
    expect(flagged('/** @type {number} */\nexport const a = 1\n')).toEqual([])
    expect(flagged('/** @typedef {{ a: number }} Q */\nexport const a = 1\n')).toEqual([])
    expect(flagged('/**\n * @param {string} x\n * @param {number} [n=[]]\n * @returns {number}\n */\nexport const f = x => x\n')).toEqual([])
    expect(flagged('/** @template {Q} K @param {K} k */\nexport const c = k => k\n')).toEqual([])
    expect(flagged('// @vitest-environment happy-dom\nexport const a = 1\n')).toEqual([])
    expect(flagged('// eslint-disable-next-line no-console\nexport const a = 1\n')).toEqual([])
  })
})
