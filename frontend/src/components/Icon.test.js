import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve, relative } from 'node:path'
import { sourceFiles } from '../test/source-files.js'
import { ICON_NAMES } from './Icon.tsx'

const SRC = resolve(import.meta.dirname, '..')
/** @type {readonly string[]} */
const names = ICON_NAMES

function namedIcons() {
  return sourceFiles(SRC).flatMap(p => readFileSync(p, 'utf8').split('\n').flatMap((line, i) =>
    [...line.matchAll(/<Icon\s+name="([^"]+)"|\bicon="([^"]+)"/g)].map(m => ({ name: m[1] || m[2], where: `${relative(SRC, p)}:${i + 1}` }))))
}

describe('Icon', () => {
  it('names every icon used by the app', () => {
    const missing = namedIcons().filter(u => !names.includes(u.name)).map(u => `${u.name} at ${u.where}`)
    expect(missing, 'Add the glyph to components/Icon.tsx or use an existing name').toEqual([])
  })
})
