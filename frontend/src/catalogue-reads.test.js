import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = dirname(fileURLToPath(import.meta.url))
const HOMES = new Set(['lib/catalogue.js', 'store/useCatalogue.js'])
const DERIVES = /catalogueOf\(.*customEx/

function appFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return appFiles(path)
    return /\.jsx?$/.test(name) && !/\.(test|spec)\./.test(name) && !path.includes(`${join(SRC, 'test')}/`) ? [path] : []
  })
}

describe('reading the Catalogue', () => {
  it('goes through useCatalogue or catalogueOfProfile, never catalogueOf on a customEx field', () => {
    const offenders = appFiles(SRC)
      .map(file => relative(SRC, file))
      .filter(rel => !HOMES.has(rel))
      .flatMap(rel => readFileSync(join(SRC, rel), 'utf8').split('\n')
        .flatMap((line, i) => (DERIVES.test(line) ? [`${rel}:${i + 1}`] : [])))
    expect(offenders).toEqual([])
  })
})
