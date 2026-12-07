import { describe, expect, it } from 'vitest'
import { readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, relative } from 'node:path'
import { fileURLToPath } from 'node:url'

const SRC = dirname(fileURLToPath(import.meta.url))
const HOMES = new Set(['lib/catalogue.js', 'store/useCatalogue.js'])
const PRIMITIVE = /\bcatalogueOf\b/

function appFiles(dir) {
  return readdirSync(dir).flatMap(name => {
    const path = join(dir, name)
    if (statSync(path).isDirectory()) return appFiles(path)
    return /\.jsx?$/.test(name) && !/\.(test|spec)\./.test(name) && !path.includes(`${join(SRC, 'test')}/`) ? [path] : []
  })
}

describe('reading the Catalogue', () => {
  it('goes through useCatalogue or catalogueOfProfile; only the catalogue module and the hook name catalogueOf', () => {
    const offenders = appFiles(SRC)
      .map(file => relative(SRC, file))
      .filter(rel => !HOMES.has(rel))
      .filter(rel => PRIMITIVE.test(readFileSync(join(SRC, rel), 'utf8')))
    expect(offenders).toEqual([])
  })
})
